import AVFoundation
import SwiftUI
import Theorem
import TheoremWire

/// Why a voice note could not be made.
enum VoiceFault: Error, Equatable {
  /// The profile takes no format that this device can write.
  case unsupported
  /// The person did not let the app use the microphone.
  case permission
  case unavailable, failed, empty

  var label: Client.ComposerLabel {
    switch self {
    case .unsupported: .voiceUnsupported
    case .permission: .voicePermission
    case .unavailable: .voiceUnavailable
    case .failed: .voiceFailed
    case .empty: .voiceEmpty
    }
  }
}

/// How a note is written, and the type that the profile knows it by.
struct VoiceFormat: Equatable {
  enum Coding { case aac, wave }
  let coding: Coding
  let mime: String

  /// The best that the profile takes: small AAC, else plain samples. Apple's systems write no WebM.
  init?(accept: [String]) {
    let kinds = accept.map {
      ($0, $0.lowercased().split(separator: ";").first.map(String.init) ?? "")
    }
    let aac = ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac"]
    let wave = ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"]
    if let hit = kinds.first(where: { aac.contains($0.1) }) {
      (coding, mime) = (.aac, hit.0)
    } else if kinds.contains(where: { $0.1 == "audio/*" || $0.1 == "*/*" }) {
      (coding, mime) = (.aac, "audio/mp4")
    } else if let hit = kinds.first(where: { wave.contains($0.1) }) {
      (coding, mime) = (.wave, hit.0)
    } else {
      return nil
    }
  }

  // AAC goes in its own stream file where the profile names that type, not in an MP4.
  var ending: String {
    switch coding {
    case .wave: "wav"
    case .aac: mime.lowercased().hasPrefix("audio/aac") ? "aac" : "m4a"
    }
  }

  var settings: [String: Any] {
    switch coding {
    case .aac:
      [
        AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44_100, AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 64_000,
      ]
    case .wave:
      [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 24_000, AVNumberOfChannelsKey: 1,
        AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
      ]
    }
  }
}

/// A microphone that writes one note.
@MainActor protocol VoiceRecording: AnyObject {
  /// Asks for the microphone if it must, then records. Throws a `VoiceFault`.
  func start(_ format: VoiceFormat) async throws
  /// How loud it is now, from 0 to 1.
  var level: Double { get }
  /// Ends the note and gives its bytes.
  func finish() async throws -> Data
  /// Turns the microphone off and forgets the note.
  func cancel()
  /// Told when the system ended the recording, as for a phone call.
  var onInterrupted: (() -> Void)? { get set }
}

private struct VoiceRecorderKey: EnvironmentKey {
  static let defaultValue: @MainActor @Sendable () -> any VoiceRecording = { DeviceVoiceRecorder() }
}

extension EnvironmentValues {
  /// Makes the microphone of a voice note. A test gives one that makes no sound.
  var voiceRecorder: @MainActor @Sendable () -> any VoiceRecording {
    get { self[VoiceRecorderKey.self] }
    set { self[VoiceRecorderKey.self] = newValue }
  }
}

/// The microphone of this device.
@MainActor final class DeviceVoiceRecorder: NSObject, VoiceRecording {
  var onInterrupted: (() -> Void)?
  private var recorder: AVAudioRecorder?
  private var isCancelled = false
  #if os(iOS)
    private var before:
      (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private var interruption: Task<Void, Never>?
  #endif

  func start(_ format: VoiceFormat) async throws {
    // The system ends an app that asks with no reason in its `Info.plist`.
    guard Bundle.main.object(forInfoDictionaryKey: "NSMicrophoneUsageDescription") != nil else {
      throw VoiceFault.unavailable
    }
    guard await AVAudioApplication.requestRecordPermission() else { throw VoiceFault.permission }
    if isCancelled { return }
    let url = FileManager.default.temporaryDirectory
      .appending(path: "theorem-voice-\(UUID().uuidString).\(format.ending)")
    do {
      try openSession()
      let recorder = try AVAudioRecorder(url: url, settings: format.settings)
      self.recorder = recorder
      recorder.isMeteringEnabled = true
      guard recorder.record() else { throw VoiceFault.unavailable }
    } catch {
      cancel()
      throw VoiceFault.unavailable
    }
  }

  var level: Double {
    guard let recorder, recorder.isRecording else { return 0 }
    recorder.updateMeters()
    // Speech is between -50 dB and 0.
    return min(1, max(0, (Double(recorder.averagePower(forChannel: 0)) + 50) / 50))
  }

  func finish() async throws -> Data {
    guard let recorder else { throw VoiceFault.failed }
    let (url, length) = (recorder.url, recorder.currentTime)
    recorder.stop()
    self.recorder = nil
    closeSession()
    defer { try? FileManager.default.removeItem(at: url) }
    guard let data = try? Data(contentsOf: url) else { throw VoiceFault.failed }
    guard !data.isEmpty, length > 0 || !isShort(data) else { throw VoiceFault.empty }
    return data
  }

  /// A file with a header and no sound. The time reads zero after the system ends a recording.
  private func isShort(_ data: Data) -> Bool { data.count < 1_024 }

  func cancel() {
    isCancelled = true
    guard let recorder else { return closeSession() }
    recorder.stop()
    recorder.deleteRecording()
    self.recorder = nil
    closeSession()
  }

  private func openSession() throws {
    #if os(iOS)
      let session = AVAudioSession.sharedInstance()
      before = (session.category, session.mode, session.categoryOptions)
      try session.setCategory(.record, mode: .default)
      try session.setActive(true)
      interruption = Task { [weak self] in
        let ends = NotificationCenter.default.notifications(
          named: AVAudioSession.interruptionNotification
        ).map { $0.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt }
        for await kind in ends where kind == AVAudioSession.InterruptionType.began.rawValue {
          self?.onInterrupted?()
        }
      }
    #endif
  }

  private func closeSession() {
    #if os(iOS)
      interruption?.cancel()
      interruption = nil
      guard let before else { return }
      self.before = nil
      let session = AVAudioSession.sharedInstance()
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      try? session.setCategory(before.0, mode: before.1, options: before.2)
    #endif
  }
}

/// The composer's voice note while it is made.
@MainActor @Observable final class VoiceNotes {
  private(set) var since: Date?
  var fault: VoiceFault?
  @ObservationIgnored private var recorder: (any VoiceRecording)?
  @ObservationIgnored private var format: VoiceFormat?

  var isRecording: Bool { since != nil }
  var level: Double { recorder?.level ?? 0 }

  func start(
    accept: [String], with make: () -> any VoiceRecording,
    onNote: @escaping (ClientFile) -> Void
  ) async {
    guard recorder == nil else { return }
    fault = nil
    guard let format = VoiceFormat(accept: accept) else {
      fault = .unsupported
      return
    }
    let recorder = make()
    (self.recorder, self.format) = (recorder, format)
    recorder.onInterrupted = { [weak self] in Task { await self?.finish(onNote) } }
    do {
      try await recorder.start(format)
      // The person left while the system asked about the microphone.
      guard self.recorder === recorder else { return recorder.cancel() }
      since = .now
    } catch {
      guard self.recorder === recorder else { return }
      self.recorder = nil
      fault = error as? VoiceFault ?? .unavailable
    }
  }

  func finish(_ onNote: (ClientFile) -> Void) async {
    guard since != nil, let recorder, let format else { return }
    since = nil
    self.recorder = nil
    do {
      let data = try await recorder.finish()
      let name = "voice-note.\(format.ending)"
      onNote(ClientFile(data: data, name: name, type: format.mime))
    } catch {
      fault = error as? VoiceFault ?? .failed
    }
  }

  func cancel() {
    recorder?.cancel()
    recorder = nil
    since = nil
  }
}
