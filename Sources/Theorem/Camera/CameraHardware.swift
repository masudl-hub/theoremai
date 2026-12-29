import CoreVideo
import Foundation

enum CameraChange: Sendable {
  /// It stopped, and may start again.
  case failed(MediaRefusal)
  /// It is no longer there.
  case gone(MediaRefusal)
}

/// One capture of this device's cameras. Used on the queue of its `DeviceCamera`, but for `newest`.
protocol CameraHardware: AnyObject, Sendable {
  /// Throws a `MediaRefusal`, or what the system throws. `changed` is told on any thread.
  func start(
    _ settings: CameraSettings, changed: @escaping @Sendable (CameraChange) -> Void) throws
  /// The camera before goes on when this throws.
  func turn(to facing: CameraFacing) throws
  func restart() throws
  func stop()
  /// The newest picture, upright. Used on any thread.
  func newest() -> CVPixelBuffer?
}

/// The size of one format that a camera has.
struct CameraFormat {
  var width: Double
  var height: Double
  var rate: Double

  /// The format nearest to what was asked, as a browser measures it. Of equals, the first that gives
  /// thirty pictures a second.
  static func best(of formats: [CameraFormat], for asked: CameraSettings) -> Int? {
    func away(_ have: Double, _ want: Double) -> Double { abs(have - want) / max(have, want, 1) }
    func distance(_ format: CameraFormat) -> Double {
      // why: A camera's formats lie on their side, also where the picture that comes out stands.
      away(max(format.width, format.height), max(asked.width, asked.height))
        + away(min(format.width, format.height), min(asked.width, asked.height))
        + (format.rate < 30 ? 0.001 : 0)
    }
    return formats.indices.min { distance(formats[$0]) < distance(formats[$1]) }
  }
}
