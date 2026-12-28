import Foundation

/// The sound outputs and microphones of one engine, on the device's own.
///
/// All of them share one audio engine. It is made anew when a microphone opens or closes, and when
/// the system stopped it; each output's clock stands still in between and then goes on.
///
/// why unchecked: Its variables are used on `queue` only.
final class DeviceAudio: HostAudio, @unchecked Sendable {
  /// Asks for the microphone when that was not done yet, and gives the refusal.
  typealias Permission = @Sendable () async -> MediaRefusal?

  private struct Output {
    let mixer: Mixer
    let tell: @Sendable (SoundEvent) -> Void
    var isOpen = false
  }

  private struct Input {
    let settings: MicrophoneSettings
    let tell: @Sendable (MicrophoneEvent) -> Void
    var isAllowed = false
    var isOpen = false
  }

  private let queue = DispatchQueue(
    label: "theorem.sound", qos: .userInteractive, autoreleaseFrequency: .workItem)
  private let hardware: any AudioHardware
  private let permission: Permission
  /// Shortens every wait, for tests.
  private let pace: Double
  /// Seconds between two looks at whether the engine still renders.
  private let look: Double
  private var outputs: [UUID: Output] = [:]
  private var inputs: [UUID: Input] = [:]
  /// What the engine was started with. Nil when it was not.
  private var microphone: MicrophoneSettings??
  private var isInterrupted = false
  private var isWatching = false
  private var failures = 0
  private var started = DispatchTime.now()
  /// Counts the plans for later, of which only the last holds.
  private var plan = 0
  private var stall = (time: 0.0, checks: 0, limit: 4)
  private var isChecking = false

  init(
    _ hardware: any AudioHardware = EngineHardware(),
    permission: @escaping Permission = EngineHardware.askForMicrophone, pace: Double = 1,
    look: Double = 1
  ) {
    self.hardware = hardware
    self.permission = permission
    self.pace = pace
    self.look = look
  }

  // MARK: What the core asks for

  func openSound(tell: @escaping @Sendable (SoundEvent) -> Void) -> any HostSound {
    let id = UUID()
    let mixer = Mixer(on: queue) { tell(.ended(id: $0)) }
    queue.async { [self] in
      outputs[id] = Output(mixer: mixer, tell: tell)
      apply()
    }
    return OpenSound(
      mixer: mixer,
      add: { [weak self] line in
        guard let self else { return }
        queue.async { [self] in
          if outputs[id] != nil, hardware.isRunning { hardware.add(line, of: mixer) }
        }
      },
      end: { [weak self] played in
        guard let self else { return }
        queue.async { [self] in
          if let played { tell(.ended(id: played)) } else { close { $0.outputs[id] = nil } }
        }
      })
  }

  func openMicrophone(
    _ settings: MicrophoneSettings, tell: @escaping @Sendable (MicrophoneEvent) -> Void
  ) -> any Running {
    let id = UUID()
    queue.async { [self] in inputs[id] = Input(settings: settings, tell: tell) }
    Task { [permission, weak self] in
      let refusal = await permission()
      guard let self else { return }
      queue.async { [self] in
        guard inputs[id] != nil else { return }
        if let refusal {
          inputs[id] = nil
          return tell(.refused(refusal))
        }
        inputs[id]?.isAllowed = true
        apply()
      }
    }
    return OpenMicrophone { [weak self] in
      guard let self else { return }
      queue.async { [self] in close { $0.inputs[id] = nil } }
    }
  }

  func shutDown() {
    queue.async { [self] in
      outputs = [:]
      inputs = [:]
      apply()
    }
  }

  /// why: A call closes its microphone and its output one after the other, and the engine must not
  /// start anew in between.
  private func close(_ remove: (DeviceAudio) -> Void) {
    remove(self)
    later(0.05) { $0.apply() }
  }

  private func later(_ seconds: Double, _ run: @escaping @Sendable (DeviceAudio) -> Void) {
    plan += 1
    let mine = plan
    queue.asyncAfter(deadline: .now() + seconds * pace) { [weak self] in
      if let self, plan == mine { run(self) }
    }
  }

  // MARK: The engine

  /// Makes the engine what the open outputs and microphones need.
  private func apply() {
    plan += 1
    let allowed = inputs.values.filter(\.isAllowed)
    guard !outputs.isEmpty || !allowed.isEmpty else {
      if microphone != nil {
        hardware.stop()
        hardware.release()
      }
      microphone = nil
      (isInterrupted, failures) = (false, 0)
      return
    }
    let isNew = outputs.values.contains { !$0.isOpen } || allowed.contains { !$0.isOpen }
    if isInterrupted && !isNew { return }
    // why: The first microphone's settings hold for all: the device has one of them.
    let wanted = (allowed.first(where: \.isOpen) ?? allowed.first)?.settings
    if !hardware.isRunning || microphone != .some(wanted)
      || outputs.values.contains(where: { !$0.isOpen })
    {
      start(with: wanted)
    } else {
      sayOpen()
    }
  }

  private func start(with wanted: MicrophoneSettings?) {
    if !isWatching {
      isWatching = true
      hardware.watch { [weak self] change in
        guard let self else { return }
        queue.async { [self] in changed(change) }
      }
    }
    hardware.stop()
    started = .now()
    microphone = .some(wanted)
    for output in outputs.values { output.mixer.restart() }
    do {
      try hardware.start(outputs.values.map(\.mixer), microphone: wanted) { [weak self] samples in
        guard let self else { return }
        queue.async { [self] in
          for input in inputs.values where input.isOpen { input.tell(.heard(samples)) }
        }
      }
      (isInterrupted, failures) = (false, 0)
      sayOpen()
      check()
    } catch {
      hardware.stop()
      failed(.notReadable(error))
    }
  }

  private func sayOpen() {
    for (id, output) in outputs where !output.isOpen {
      outputs[id]?.isOpen = true
      output.tell(.opened(sampleRate: Mixer.sampleRate))
    }
    for (id, input) in inputs where input.isAllowed && !input.isOpen {
      inputs[id]?.isOpen = true
      input.tell(.opened)
    }
  }

  /// Refuses what was not open yet, the microphone first, and tries again for the rest.
  private func failed(_ refusal: MediaRefusal) {
    let newInputs = inputs.filter { $0.value.isAllowed && !$0.value.isOpen }
    let newOutputs = outputs.filter { !$0.value.isOpen }
    if !newInputs.isEmpty {
      for (id, input) in newInputs {
        inputs[id] = nil
        input.tell(.refused(refusal))
      }
      return apply()
    }
    if !newOutputs.isEmpty {
      for (id, output) in newOutputs {
        outputs[id] = nil
        output.tell(.refused(refusal))
      }
      return apply()
    }
    if isInterrupted { return }
    failures += 1
    later(min(0.25 * pow(2, Double(min(failures, 6))), 5)) { $0.apply() }
  }

  private func changed(_ change: AudioChange) {
    guard microphone != nil else { return }
    switch change {
    case .stopped:
      guard !hardware.isRunning, !isInterrupted else { return }
      // probed December 28, 2026: On an iPhone a new engine with voice processing stops by itself a
      // tenth of a second after it starts. Another new one would do the same, without an end.
      if .now() < started + 2 * pace, (try? hardware.resume()) != nil, hardware.isRunning { return }
      apply()
    case .interrupted:
      isInterrupted = true
      hardware.stop()
    case .back:
      isInterrupted = false
      failures = 0
      if !hardware.isRunning { apply() }
    case .reset:
      hardware.stop()
      isInterrupted = false
      apply()
    }
  }

  /// why: After some changes of route the engine says that it runs, and renders nothing.
  private func check() {
    guard !isChecking else { return }
    isChecking = true
    queue.asyncAfter(deadline: .now() + look) { [weak self] in
      guard let self else { return }
      isChecking = false
      guard let time = outputs.values.first?.mixer.time else { return }
      if time != stall.time {
        stall = (time, 0, 4)
      } else if hardware.isRunning {
        stall.checks += 1
        if stall.checks >= stall.limit {
          stall = (time, 0, min(stall.limit * 2, 32))
          hardware.stop()
          apply()
        }
      }
      check()
    }
  }
}

private struct OpenSound: HostSound {
  let mixer: Mixer
  let add: @Sendable (Int) -> Void
  /// With a piece's id: that piece is over. With nil: the output is.
  let end: @Sendable (Int?) -> Void

  func time() -> Double { mixer.time }

  func play(id: Int, samples: [Float], sampleRate: Double, at: Double) {
    guard Mixer.rates.contains(sampleRate) else { return end(id) }
    if let line = mixer.play(id, samples, rate: sampleRate, at: at) { add(line) }
  }

  func stopPlaying(id: Int) { mixer.stop(id) }
  func close() { end(nil) }
}

private struct OpenMicrophone: Running {
  let end: @Sendable () -> Void
  func stop() { end() }
}
