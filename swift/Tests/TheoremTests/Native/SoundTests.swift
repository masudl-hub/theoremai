import AVFoundation
import Foundation
import Testing
import os

@testable import Theorem

extension Mixer {
  fileprivate func pull(_ count: Int) -> [Float] { pull(0, count) }
  fileprivate func pull(_ line: Int, _ count: Int) -> [Float] {
    var out = [Float](repeating: 9, count: count)
    _ = out.withUnsafeMutableBufferPointer { render(line, into: $0) }
    return out
  }
}

struct MixerTests {
  let queue = DispatchQueue(label: "test.mixer")

  private func mixer(_ ended: Heard<Int> = Heard()) -> Mixer {
    Mixer(on: queue) { ended.add($0) }
  }

  @Test func piecesStartAtTheirExactSample() async throws {
    let ended = Heard<Int>()
    let mixer = mixer(ended)
    #expect(mixer.play(1, [1, 2, 3], rate: 48000, at: 5 / 48000) == nil)
    #expect(mixer.play(2, [10, 20], rate: 48000, at: 7 / 48000) == nil)
    #expect(mixer.pull(4) == [0, 0, 0, 0])
    #expect(mixer.pull(4) == [0, 1, 2, 13])
    #expect(mixer.pull(4) == [20, 0, 0, 0])
    #expect(mixer.time == 12.0 / 48000)
    #expect(try await ended.wait(for: { $0.count == 2 }) == [1, 2])
  }

  @Test func aPastTimeIsNow() {
    let mixer = mixer()
    _ = mixer.pull(100)
    _ = mixer.play(1, [1, 2, 3, 4], rate: 48000, at: 0)
    _ = mixer.play(2, [5], rate: 48000, at: -3)
    #expect(mixer.pull(2) == [6, 2])
    #expect(mixer.pull(3) == [3, 4, 0])
  }

  @Test func aStoppedPieceIsSilentAndSaysNothing() async throws {
    let ended = Heard<Int>()
    let mixer = mixer(ended)
    _ = mixer.play(1, [1, 1, 1, 1], rate: 48000, at: 0)
    _ = mixer.play(2, [2, 2, 2, 2], rate: 48000, at: 0)
    #expect(mixer.pull(2) == [3, 3])
    mixer.stop(1)
    mixer.stop(7)
    #expect(mixer.pull(2) == [2, 2])
    #expect(try await ended.wait(for: { !$0.isEmpty }) == [2])
  }

  @Test func anEmptyPieceEndsAtItsTime() async throws {
    let ended = Heard<Int>()
    let mixer = mixer(ended)
    _ = mixer.play(1, [], rate: 48000, at: 10 / 48000)
    _ = mixer.pull(5)
    queue.sync {}
    #expect(ended.all.isEmpty)
    _ = mixer.pull(5)
    #expect(try await ended.wait(for: { !$0.isEmpty }) == [1])
  }

  @Test func eachRateHasItsLineOnOneClock() {
    let mixer = mixer()
    #expect(mixer.play(1, [1, 2], rate: 24000, at: 100 / 24000) == nil)
    #expect(mixer.play(2, [3], rate: 16000, at: 0) == 2)
    #expect(mixer.play(3, [4], rate: 16000, at: 0) == nil)
    #expect(mixer.lineRates == [48000, 24000, 16000])
    _ = mixer.pull(480)
    // The late line joins at the clock: 0.01 s is frame 240 of its own, so the piece is past.
    #expect(mixer.pull(1, 3) == [1, 2, 0])
    #expect(mixer.pull(2, 2) == [7, 0])
  }

  @Test func aNewEngineGoesOnWhereTheClockStands() {
    let mixer = mixer()
    _ = mixer.play(1, [1, 2, 3, 4, 5, 6], rate: 24000, at: 0)
    #expect(mixer.pull(1, 2) == [1, 2])
    _ = mixer.pull(4)
    mixer.restart()
    #expect(mixer.pull(1, 2) == [3, 4])
    #expect(mixer.time == 4.0 / 48000)
  }

  @Test func hugeTimesDoNotOverflow() {
    let mixer = mixer()
    _ = mixer.play(1, [1], rate: 768_000, at: 1e300)
    #expect(mixer.pull(2, 2) == [0, 0])
  }

  @Test func piecesMayComeFromEveryThread() async throws {
    let ended = Heard<Int>()
    let mixer = mixer(ended)
    await withTaskGroup(of: Void.self) { group in
      for n in 0..<8 {
        group.addTask {
          for m in 0..<200 {
            _ = mixer.play(n * 1000 + m, [0.1], rate: m % 2 == 0 ? 48000 : 24000, at: 0)
            if m % 5 == 0 { mixer.stop(n * 1000 + m) }
          }
        }
      }
      group.addTask { for _ in 0..<500 { _ = (mixer.pull(0, 64), mixer.pull(1, 32)) } }
    }
    _ = (mixer.pull(0, 64), mixer.pull(1, 32))
    try await Task.sleep(for: .milliseconds(50))
    #expect(Set(ended.all).count == ended.all.count)
    #expect(ended.all.count >= 1280 && ended.all.count <= 1600)
  }
}

struct ResamplerTests {
  @Test(arguments: [16000.0, 24000, 44100, 48000, 96000])
  func aToneKeepsItsPitchAndLength(rate: Double) {
    let resampler = Resampler(from: rate)
    let tone = (0..<Int(rate)).map { Float(sin(2 * .pi * 440 * Double($0) / rate)) }
    var out: [Float] = []
    for start in stride(from: 0, to: tone.count, by: 1000) {
      tone[start..<min(start + 1000, tone.count)].withUnsafeBufferPointer {
        out += resampler.turn($0)
      }
    }
    #expect(abs(out.count - 48000) < 200)
    let crossings = zip(out, out.dropFirst()).count { $0 < 0 && $1 >= 0 }
    #expect(abs(crossings - 440) <= 4)
    #expect(out.allSatisfy { abs($0) < 1.05 })
  }
}

/// A device that does what a test says.
///
/// why unchecked: `DeviceAudio` uses it on its queue, and a test only through the lock.
private final class FakeHardware: AudioHardware, @unchecked Sendable {
  struct State {
    var starts: [MicrophoneSettings?] = []
    var isRunning = false
    var failures: [any Error] = []
    var resumes = 0
    var canResume = true
    var changed: (@Sendable (AudioChange) -> Void)?
    var heard: (@Sendable ([Float]) -> Void)?
    var mixers: [Mixer] = []
    var added: [Int] = []
    var releases = 0
    var stopsItself = false
  }
  let state = OSAllocatedUnfairLock(uncheckedState: State())
  var now: State { state.withLockUnchecked { $0 } }
  func set(_ change: (inout State) -> Void) { state.withLockUnchecked { change(&$0) } }

  func watch(_ changed: @escaping @Sendable (AudioChange) -> Void) { set { $0.changed = changed } }
  var isRunning: Bool { now.isRunning }
  func start(
    _ mixers: [Mixer], microphone: MicrophoneSettings?,
    heard: @escaping @Sendable ([Float]) -> Void
  ) throws {
    let failure = state.withLockUnchecked { state -> (any Error)? in
      state.starts.append(microphone)
      state.mixers = mixers
      state.heard = heard
      if !state.failures.isEmpty { return state.failures.removeFirst() }
      state.isRunning = true
      return nil
    }
    if let failure { throw failure }
  }
  func resume() throws {
    let canResume = state.withLockUnchecked { state in
      state.resumes += 1
      if state.canResume { state.isRunning = true }
      return state.canResume
    }
    if !canResume { throw MediaRefusal.notAllowed("no") }
  }
  func add(_ line: Int, of mixer: Mixer) { set { $0.added.append(line) } }
  func stop() { set { $0.isRunning = false } }
  func release() { set { $0.releases += 1 } }

  func tell(_ change: AudioChange) { now.changed?(change) }
  func pull(_ count: Int = 480) {
    if now.isRunning { for mixer in now.mixers { _ = mixer.pull(count) } }
  }
  func wait(_ enough: @escaping (State) -> Bool) async throws {
    var patience = Patience(.seconds(5))
    while !enough(now) {
      guard await patience.lasts() else { throw Late(what: "\(now)") }
      try await Task.sleep(for: .milliseconds(2))
    }
  }
}

struct DeviceAudioTests {
  private struct Broken: Error {}
  private let hardware = FakeHardware()

  private func audio(
    pace: Double = 0.02, look: Double = 60, _ refusal: MediaRefusal? = nil
  ) -> DeviceAudio {
    DeviceAudio(hardware, permission: { refusal }, pace: pace, look: look)
  }

  private func name(_ event: SoundEvent) -> String {
    switch event {
    case .opened(let rate): "opened \(Int(rate))"
    case .refused(let why): "refused \(why.name)"
    case .ended(let id): "ended \(id)"
    }
  }

  private func name(_ event: MicrophoneEvent) -> String {
    switch event {
    case .opened: "opened"
    case .refused(let why): "refused \(why.name)"
    case .heard(let samples): "heard \(samples.count)"
    }
  }

  private func open(_ audio: DeviceAudio) async throws -> (any HostSound, Heard<String>) {
    let heard = Heard<String>()
    let sound = audio.openSound { [name = name as @Sendable (SoundEvent) -> String] in
      heard.add(name($0))
    }
    _ = try await heard.wait(for: { !$0.isEmpty })
    return (sound, heard)
  }

  private func listen(_ audio: DeviceAudio, _ settings: MicrophoneSettings = .init()) async throws
    -> (any Running, Heard<String>)
  {
    let heard = Heard<String>()
    let microphone = audio.openMicrophone(settings) {
      [name = name as @Sendable (MicrophoneEvent) -> String] in heard.add(name($0))
    }
    _ = try await heard.wait(for: { !$0.isEmpty })
    return (microphone, heard)
  }

  @Test func aCallOpensPlaysHearsAndLetsGo() async throws {
    let audio = audio()
    let (sound, played) = try await open(audio)
    #expect(played.all == ["opened 48000"])
    let settings = MicrophoneSettings(autoGainControl: false)
    let (microphone, heard) = try await listen(audio, settings)
    #expect(hardware.now.starts == [nil, settings])
    sound.play(id: 1, samples: [1, 1], sampleRate: 48000, at: 0)
    sound.play(id: 2, samples: [1], sampleRate: 8000, at: 0)
    sound.play(id: 3, samples: [1], sampleRate: 1, at: 0)
    try await hardware.wait { $0.added == [2] }
    hardware.pull()
    _ = try await played.wait(for: { $0.count == 3 })
    #expect(Set(played.all) == ["opened 48000", "ended 1", "ended 3"])
    hardware.now.heard?([0, 0])
    #expect(try await heard.wait(for: { $0.count == 2 }) == ["opened", "heard 2"])
    microphone.stop()
    sound.close()
    try await hardware.wait { $0.releases == 1 }
    #expect(!hardware.isRunning)
    #expect(hardware.now.starts.count == 2)
    hardware.now.heard?([0])
    hardware.tell(.back)
    try await Task.sleep(for: .milliseconds(30))
    #expect(heard.all.count == 2)
    #expect(hardware.now.starts.count == 2)
  }

  @Test func aRefusedMicrophoneLeavesTheSound() async throws {
    let audio = audio(.notAllowed("no"))
    let (_, played) = try await open(audio)
    let (_, heard) = try await listen(audio)
    #expect(heard.all == ["refused NotAllowedError"])
    #expect(hardware.now.starts.count == 1)
    #expect(hardware.isRunning && played.all.count == 1)
  }

  @Test func aMicrophoneThatFailsLeavesTheSound() async throws {
    let audio = audio()
    let (sound, _) = try await open(audio)
    hardware.set { $0.failures = [Broken()] }
    let (_, heard) = try await listen(audio)
    #expect(heard.all == ["refused NotReadableError"])
    try await hardware.wait { $0.isRunning }
    #expect(hardware.now.starts.count == 3)
    #expect(hardware.now.starts.last == .some(nil))
    hardware.pull()
    #expect(sound.time() == 0.01)
  }

  @Test func aSoundThatFailsIsRefused() async throws {
    hardware.set { $0.failures = [MediaRefusal.notAllowed("a phone call")] }
    let audio = audio()
    let (_, played) = try await open(audio)
    #expect(played.all == ["refused NotAllowedError"])
    try await hardware.wait { $0.releases == 1 }
    let (_, again) = try await open(audio)
    #expect(again.all == ["opened 48000"])
  }

  @Test func timeStandsStillWhileInterrupted() async throws {
    let audio = audio()
    let (sound, played) = try await open(audio)
    let (_, heard) = try await listen(audio)
    sound.play(id: 1, samples: Array(repeating: 1, count: 960), sampleRate: 48000, at: 0)
    hardware.pull()
    hardware.tell(.interrupted)
    try await hardware.wait { !$0.isRunning }
    hardware.tell(.stopped)
    hardware.pull()
    try await Task.sleep(for: .milliseconds(60))
    #expect(sound.time() == 0.01)
    #expect(hardware.now.starts.count == 2)
    hardware.set { $0.failures = [Broken(), Broken()] }
    hardware.tell(.back)
    try await hardware.wait { $0.isRunning }
    #expect(hardware.now.starts.count == 5)
    #expect(hardware.now.starts.last == .some(.init()))
    #expect(sound.time() == 0.01)
    hardware.pull()
    _ = try await played.wait(for: { $0 == ["opened 48000", "ended 1"] })
    hardware.now.heard?([0])
    #expect(try await heard.wait(for: { $0.count == 2 }) == ["opened", "heard 1"])
  }

  @Test func aStoppedEngineStartsAnewAndARunningOneDoesNot() async throws {
    let audio = audio()
    let (sound, _) = try await open(audio)
    hardware.pull()
    hardware.tell(.stopped)
    try await Task.sleep(for: .milliseconds(20))
    #expect(hardware.now.starts.count == 1)
    // Past the time in which a new engine is started again as it is.
    for _ in 0..<20 {
      try await Task.sleep(for: .milliseconds(5))
      hardware.pull()
    }
    let before = sound.time()
    hardware.stop()
    hardware.tell(.stopped)
    hardware.tell(.stopped)
    try await hardware.wait { $0.isRunning }
    try await Task.sleep(for: .milliseconds(10))
    #expect(hardware.now.starts.count == 2 && hardware.now.resumes == 0)
    hardware.tell(.reset)
    try await hardware.wait { $0.starts.count == 3 && $0.isRunning }
    hardware.pull()
    #expect(abs(sound.time() - before - 0.01) < 1e-9)
  }

  @Test func aNewEngineThatStopsAtOnceIsStartedAgainAsItIs() async throws {
    // why: "At once" is within twice the pace, by the clock. A busy machine can take seconds
    // between two lines here.
    let audio = audio(pace: 60)
    _ = try await open(audio)
    hardware.stop()
    hardware.tell(.stopped)
    try await hardware.wait { $0.isRunning }
    #expect(hardware.now.starts.count == 1 && hardware.now.resumes == 1)
    hardware.set { $0.canResume = false }
    hardware.stop()
    hardware.tell(.stopped)
    try await hardware.wait { $0.isRunning }
    #expect(hardware.now.starts.count == 2 && hardware.now.resumes == 2)
  }

  @Test func anEngineThatRendersNothingStartsAnew() async throws {
    let audio = audio(look: 0.01)
    let (sound, _) = try await open(audio)
    try await hardware.wait { $0.starts.count >= 2 }
    sound.close()
  }

  @Test func aMicrophoneThatIsStoppedWhileItIsAskedForNeverOpens() async throws {
    let gate = Heard<Bool>()
    let audio = DeviceAudio(
      hardware,
      permission: {
        _ = try? await gate.wait(for: { !$0.isEmpty })
        return nil
      }, pace: 0.02)
    let heard = Heard<String>()
    audio.openMicrophone(.init()) { _ in heard.add("told") }.stop()
    gate.add(true)
    try await Task.sleep(for: .milliseconds(50))
    #expect(heard.all.isEmpty)
    #expect(hardware.now.starts.isEmpty)
  }

  @Test func theShutdownLetsTheDeviceGo() async throws {
    let audio = audio()
    let (sound, played) = try await open(audio)
    let (_, heard) = try await listen(audio)
    audio.shutDown()
    try await hardware.wait { $0.releases == 1 && !$0.isRunning }
    sound.play(id: 1, samples: [1], sampleRate: 48000, at: 0)
    sound.stopPlaying(id: 1)
    sound.close()
    hardware.tell(.interrupted)
    try await Task.sleep(for: .milliseconds(20))
    #expect(played.all.count == 1 && heard.all.count == 1)
  }

  private static var hasOutput: Bool {
    let engine = AVAudioEngine()
    // why: The node does not keep its engine, and reads it.
    return withExtendedLifetime(engine) {
      engine.outputNode.outputFormat(forBus: 0).channelCount > 0
    }
  }

  /// Plays silence, and leaves the microphone alone.
  @Test(.enabled(if: DeviceAudioTests.hasOutput)) func theRealOutputKeepsTime() async throws {
    let audio = DeviceAudio()
    let (sound, played) = try await open(audio)
    #expect(played.all == ["opened 48000"])
    let start = sound.time()
    sound.play(id: 1, samples: Array(repeating: 0, count: 2400), sampleRate: 24000, at: start + 0.2)
    sound.play(id: 2, samples: Array(repeating: 0, count: 1600), sampleRate: 16000, at: 0)
    let began = ContinuousClock.now
    #expect(
      try await played.wait(for: { $0.count == 3 }) == ["opened 48000", "ended 2", "ended 1"])
    let took = ContinuousClock.now - began
    #expect(took > .milliseconds(200) && took < .seconds(2))
    #expect(sound.time() - start > 0.2)
    audio.shutDown()
    let end = sound.time()
    try await Task.sleep(for: .milliseconds(200))
    #expect(sound.time() - end < 0.1)
  }
}

struct HostSoundTests {
  /// An output that ends each piece at once, also one that is stopped in the same turn.
  private struct HastySound: HostAudio, HostSound {
    let tell: @Sendable (SoundEvent) -> Void
    func time() -> Double { 1.5 }
    func play(id: Int, samples: [Float], sampleRate: Double, at: Double) { tell(.ended(id: id)) }
    func stopPlaying(id: Int) {}
    func close() { tell(.ended(id: 9)) }
    func openSound(tell: @escaping @Sendable (SoundEvent) -> Void) -> any HostSound {
      tell(.opened(sampleRate: 48000))
      return HastySound(tell: tell)
    }
    func openMicrophone(
      _ settings: MicrophoneSettings, tell: @escaping @Sendable (MicrophoneEvent) -> Void
    ) -> any Running {
      tell(.heard([Float(settings.echoCancellation ? 1 : 0), 0.5]))
      return HastyStop()
    }
    func shutDown() {}
  }
  private struct HastyStop: Running { func stop() {} }

  @Test func theCoreHearsWhatTheContractSays() async throws {
    let engine = try engine(
      """
      const got = [];
      const wait = () => new Promise((go) => setTimeout(go, 5));
      globalThis.theorem = { async run() {
        const sound = theoremHost.openSound({
          opened: (rate) => got.push(['opened', rate]), refused() {}, ended: (id) => got.push(['ended', id]),
        });
        got.push('returned');
        await wait();
        const samples = new Float32Array([0.5, 1]).buffer;
        sound.play(1, samples, 24000, 0);
        sound.play(2, samples, 24000, 0);
        sound.stopPlaying(2);
        got.push(sound.time());
        await wait();
        sound.close();
        await wait();
        const mic = theoremHost.openMicrophone({ echoCancellation: { ideal: false } }, {
          opened() {}, refused() {}, heard: (bytes) => got.push([...new Float32Array(bytes)]),
        });
        await wait();
        mic.stop();
        return got;
      } };
      """, audio: HastySound(tell: { _ in }))
    let got = try await engine.call("run")
    #expect(got == .json(Data(#"["returned",["opened",48000],1.5,["ended",1],[0,0.5]]"#.utf8)))
    await engine.shutDown()
  }
}
