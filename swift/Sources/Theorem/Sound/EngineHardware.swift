import AVFoundation
import CoreAudio
import os

#if canImport(UIKit)
  import UIKit
#endif

/// The device's sound through `AVAudioEngine`, with the system's voice processing when there is a
/// microphone: it takes what the speaker plays out of what the microphone hears.
final class EngineHardware: AudioHardware {
  private var engine: AVAudioEngine?
  private var observers: [any NSObjectProtocol] = []
  #if os(iOS)
    /// The app has one session for all its engines: the last of them to go gives it back.
    private struct Session {
      /// Each that has it, and whether it has a microphone.
      var holders: [ObjectIdentifier: Bool] = [:]
      var category = AVAudioSession.Category.soloAmbient
      var mode = AVAudioSession.Mode.default
      var options: AVAudioSession.CategoryOptions = []
    }
    private static let session = OSAllocatedUnfairLock(uncheckedState: Session())
    /// A headset's microphone over Bluetooth.
    private static var handsFree: AVAudioSession.CategoryOptions {
      // why: The SDK of Xcode 16 has only the old name for it.
      #if compiler(>=6.2)
        .allowBluetoothHFP
      #else
        .allowBluetooth
      #endif
    }
  #endif

  deinit {
    stop()
    release()
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
  }

  var isRunning: Bool { engine?.isRunning ?? false }

  func watch(_ changed: @escaping @Sendable (AudioChange) -> Void) {
    func on(_ name: Notification.Name, _ hear: @escaping @Sendable (Notification) -> Void) {
      observers.append(
        NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil, using: hear))
    }
    on(.AVAudioEngineConfigurationChange) { _ in changed(.stopped) }
    #if os(iOS)
      on(AVAudioSession.interruptionNotification) { note in
        let kind = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt)
          .flatMap(AVAudioSession.InterruptionType.init)
        changed(kind == .began ? .interrupted : .back)
      }
      on(AVAudioSession.routeChangeNotification) { _ in changed(.stopped) }
      on(AVAudioSession.mediaServicesWereResetNotification) { _ in changed(.reset) }
      // why: The system does not promise to say that an interruption is over.
      on(UIApplication.didBecomeActiveNotification) { _ in changed(.back) }
    #endif
  }

  func start(
    _ mixers: [Mixer], microphone: MicrophoneSettings?,
    heard: @escaping @Sendable ([Float]) -> Void
  ) throws {
    try takeSession(withMicrophone: microphone != nil)
    guard let microphone else { return try run(mixers, nil, heard) }
    guard Self.hasMicrophone else { throw MediaRefusal.notFound("This device has no microphone") }
    do {
      try run(mixers, microphone, heard)
    } catch {
      guard microphone.isProcessed else { throw error }
      // why: Some routes have no voice processing. A browser then gives the plain microphone too.
      stop()
      try run(mixers, .init(echoCancellation: false, noiseSuppression: false), heard)
    }
  }

  private func run(
    _ mixers: [Mixer], _ microphone: MicrophoneSettings?,
    _ heard: @escaping @Sendable ([Float]) -> Void
  ) throws {
    let engine = AVAudioEngine()
    self.engine = engine
    if let microphone {
      let input = engine.inputNode
      if microphone.isProcessed {
        try input.setVoiceProcessingEnabled(true)
        input.isVoiceProcessingAGCEnabled = microphone.autoGainControl
        input.voiceProcessingOtherAudioDuckingConfiguration = .init(
          enableAdvancedDucking: false, duckingLevel: .min)
      }
      // invariant: A tap on a format with no rate or no channel raises an exception.
      let format = input.outputFormat(forBus: 0)
      guard format.sampleRate > 0, format.channelCount > 0 else {
        throw MediaRefusal.notFound("The microphone gives no sound")
      }
      EngineHardware.tap(input, heard)
    }
    _ = engine.mainMixerNode
    for mixer in mixers {
      for line in mixer.lineRates.indices { add(line, of: mixer) }
    }
    engine.prepare()
    try engine.start()
  }

  /// probed December 28, 2026: On an iPhone a tap comes about ten times a second, not as often as its
  /// size asks for.
  private static func tap(_ input: AVAudioInputNode, _ heard: @escaping @Sendable ([Float]) -> Void)
  {
    var resampler: (rate: Double, turn: Resampler)?
    input.installTap(onBus: 0, bufferSize: 2048, format: nil) { buffer, _ in
      let rate = buffer.format.sampleRate
      guard let channel = buffer.floatChannelData?[0], rate > 0 else { return }
      if resampler?.rate != rate { resampler = (rate, Resampler(from: rate)) }
      // why: With voice processing the first channel is the voice, and others may hold the raw
      // microphones.
      let samples = resampler?.turn.turn(
        UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength)))
      if let samples, !samples.isEmpty { heard(samples) }
    }
  }

  func resume() throws {
    #if os(iOS)
      try AVAudioSession.sharedInstance().setActive(true)
    #endif
    try engine?.start()
  }

  func add(_ line: Int, of mixer: Mixer) {
    guard let engine,
      let format = AVAudioFormat(standardFormatWithSampleRate: mixer.lineRates[line], channels: 1)
    else { return }
    let node = AVAudioSourceNode(format: format) { isSilence, _, count, buffers in
      guard let data = UnsafeMutableAudioBufferListPointer(buffers).first?.mData else { return 0 }
      let out = UnsafeMutableBufferPointer(
        start: data.assumingMemoryBound(to: Float.self), count: Int(count))
      isSilence.pointee = ObjCBool(!mixer.render(line, into: out))
      return 0
    }
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: format)
  }

  func stop() {
    guard let engine else { return }
    self.engine = nil
    engine.stop()
  }

  // MARK: The app's session

  private static var hasMicrophone: Bool {
    #if os(iOS)
      AVAudioSession.sharedInstance().isInputAvailable
    #else
      AVCaptureDevice.default(for: .audio) != nil
    #endif
  }

  private func takeSession(withMicrophone: Bool) throws {
    #if os(iOS)
      let session = AVAudioSession.sharedInstance()
      let id = ObjectIdentifier(self)
      try Self.session.withLockUnchecked { state in
        if state.holders.isEmpty {
          (state.category, state.mode) = (session.category, session.mode)
          state.options = session.categoryOptions
        }
        state.holders[id] = withMicrophone
        if state.holders.values.contains(true) {
          try session.setCategory(
            .playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, Self.handsFree])
        } else {
          try session.setCategory(.playback, mode: .default)
        }
      }
      do {
        try session.setActive(true)
      } catch {
        throw MediaRefusal.notAllowed(error.localizedDescription)
      }
    #endif
  }

  func release() {
    #if os(iOS)
      let session = AVAudioSession.sharedInstance()
      let id = ObjectIdentifier(self)
      Self.session.withLockUnchecked { state in
        guard state.holders.removeValue(forKey: id) != nil, state.holders.isEmpty else { return }
        // why: The first fails when the app itself still plays something, and the call is over anyway.
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        try? session.setCategory(state.category, mode: state.mode, options: state.options)
      }
    #endif
  }

  static let askForMicrophone: DeviceAudio.Permission = {
    // invariant: The system ends an app that asks for the microphone and does not say why.
    guard MediaPermission.isExplained("NSMicrophoneUsageDescription") else {
      return .notAllowed("The app's Info.plist has no NSMicrophoneUsageDescription")
    }
    return await AVAudioApplication.requestRecordPermission()
      ? nil : .notAllowed("The microphone is not allowed for this app")
  }
}

enum MediaPermission {
  static func isExplained(_ key: String) -> Bool {
    #if os(macOS)
      // why: A program that is no app, such as a tool in a terminal, is asked for by the app it runs in.
      guard Bundle.main.bundlePath.hasSuffix(".app") else { return true }
    #endif
    return Bundle.main.object(forInfoDictionaryKey: key) != nil
  }
}

extension MicrophoneSettings {
  /// The system has echo cancellation and noise suppression as one.
  fileprivate var isProcessed: Bool { echoCancellation || noiseSuppression }
}
