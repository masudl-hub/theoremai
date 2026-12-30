import Foundation

/// What the system says of the sound of this app.
enum AudioChange: Sendable {
  /// The engine stopped, for a new route or format, or may have.
  case stopped
  /// Something else has the sound now, such as a phone call.
  case interrupted
  /// The sound is ours again.
  case back
  /// The system's own audio service started anew.
  case reset
}

/// The sound output and microphone of this device. Used on the queue of its `DeviceAudio` only.
protocol AudioHardware: AnyObject {
  /// Told on any thread.
  func watch(_ changed: @escaping @Sendable (AudioChange) -> Void)
  var isRunning: Bool { get }
  /// Starts anew with these. `heard` gets one channel at `Mixer.sampleRate`, on any thread. Throws a
  /// `MediaRefusal`, or what the system throws.
  func start(
    _ mixers: [Mixer], microphone: MicrophoneSettings?,
    heard: @escaping @Sendable ([Float]) -> Void) throws
  /// Starts the engine that stopped again, as it is.
  func resume() throws
  /// Adds a mixer's line to what runs.
  func add(_ line: Int, of mixer: Mixer)
  func stop()
  /// Lets other apps have the sound again.
  func release()
}

extension MediaRefusal {
  static func notAllowed(_ message: String) -> MediaRefusal {
    MediaRefusal(name: "NotAllowedError", message: message)
  }
  static func notFound(_ message: String) -> MediaRefusal {
    MediaRefusal(name: "NotFoundError", message: message)
  }
  static func notReadable(_ error: any Error) -> MediaRefusal {
    error as? MediaRefusal
      ?? MediaRefusal(name: "NotReadableError", message: error.localizedDescription)
  }
}
