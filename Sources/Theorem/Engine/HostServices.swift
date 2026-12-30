import Foundation

/// Something native that goes on until it ends by itself or is stopped. A second stop does nothing.
protocol Running: Sendable {
  func stop()
}

/// What `swift/core/host.ts` calls a `HostRequest`.
struct HostRequest: Sendable {
  enum Credentials: String, Sendable {
    case include, omit
    case sameOrigin = "same-origin"
  }

  var url: String
  var method: String
  var headers: [(name: String, value: String)]
  var body: Data?
  var credentials: Credentials
}

struct ResponseHead: Sendable {
  var status: Int
  var statusText: String
  var headers: [(name: String, value: String)]
  var url: String
}

/// `head` once, then each `chunk`, then `end`. `fail` in place of any of them is the last.
enum ResponseEvent: Sendable {
  case head(ResponseHead)
  case chunk(Data)
  case end
  case fail(String)
}

/// `opened` once, then messages. `closed` is the last, also when the socket never opened.
enum SocketEvent: Sendable {
  case opened(protocol: String)
  case text(String)
  case bytes(Data)
  case closed(code: Int, reason: String, clean: Bool)
}

protocol HostSocket: Sendable {
  func send(_ text: String)
  func send(_ bytes: Data)
  func close(code: Int?, reason: String)
  /// Lets the connection go at once and says nothing more.
  func drop()
}

/// A device or a permission that was refused. `name` is that of a `DOMException`.
struct MediaRefusal: Error, Equatable, Sendable {
  var name: String
  var message: String
}

enum SoundEvent: Sendable {
  case opened(sampleRate: Double)
  case refused(MediaRefusal)
  case ended(id: Int)
}

protocol HostSound: Sendable {
  func time() -> Double
  func play(id: Int, samples: [Float], sampleRate: Double, at: Double)
  func stopPlaying(id: Int)
  func close()
}

enum MicrophoneEvent: Sendable {
  case opened
  case refused(MediaRefusal)
  case heard([Float])
}

/// What a `getUserMedia` call asks of the microphone. Each is on unless it was turned off.
struct MicrophoneSettings: Equatable, Sendable {
  var echoCancellation = true
  var noiseSuppression = true
  var autoGainControl = true
}

enum CameraFacing: String, Sendable {
  case user, environment
  var other: CameraFacing { self == .user ? .environment : .user }
}

/// What the camera takes: the size asked for, and how each picture is encoded.
struct CameraSettings: Equatable, Sendable {
  var facing = CameraFacing.user
  var width = 640.0
  var height = 480.0
  var mimeType = "image/jpeg"
  /// 0 to 1.
  var quality = 0.62
}

/// `opened` or `refused` once. `ended` is the last: the camera stopped by itself.
enum CameraEvent: Sendable {
  case opened(CameraFacing)
  case refused(MediaRefusal)
  case ended(MediaRefusal)
}

/// One picture, upright and encoded.
struct CameraPicture: Sendable {
  var data: Data
  var mimeType: String
  var width: Int
  var height: Int
}

protocol HostCamera: Running {
  /// Changes to the other camera. `tell` hears `opened` or `refused`, once; then this one goes on.
  func flip(tell: @escaping @Sendable (CameraEvent) -> Void)
  /// The newest picture. Nil before the first.
  func grab() -> CameraPicture?
}

/// Each `tell` may be called on any thread, one event after another. `Core` takes them to its own
/// queue, and drops those that come after a stop.
protocol HostNetwork: Sendable {
  func fetch(
    _ request: HostRequest, tell: @escaping @Sendable (ResponseEvent) -> Void
  ) -> any Running
  func openSocket(
    url: String, protocols: [String], tell: @escaping @Sendable (SocketEvent) -> Void
  ) -> any HostSocket
  func shutDown()
}

protocol HostAudio: Sendable {
  func openSound(tell: @escaping @Sendable (SoundEvent) -> Void) -> any HostSound
  func openMicrophone(
    _ settings: MicrophoneSettings, tell: @escaping @Sendable (MicrophoneEvent) -> Void
  ) -> any Running
  func shutDown()
}

protocol HostCameras: Sendable {
  func openCamera(
    _ settings: CameraSettings, tell: @escaping @Sendable (CameraEvent) -> Void
  ) -> any HostCamera
  func shutDown()
}
