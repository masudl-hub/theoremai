import AVFoundation

/// What the open camera sees, to draw on the screen. It outlives each camera: a layer is empty
/// while none is open.
@MainActor
public final class CameraPreview {
  /// why unchecked: The main thread only gives these to a layer and to a rotation coordinator, which
  /// take them while the camera's queue uses them.
  struct Shown: @unchecked Sendable {
    let id: UUID
    let session: AVCaptureSession
    let device: AVCaptureDevice?
    let facing: CameraFacing
  }

  @MainActor private final class Drawn {
    weak var layer: AVCaptureVideoPreviewLayer?
    var coordinator: AVCaptureDevice.RotationCoordinator?
    var watching: NSKeyValueObservation?
    init(_ layer: AVCaptureVideoPreviewLayer) { self.layer = layer }
  }

  private var shown: [Shown] = []
  private var layers: [Drawn] = []

  nonisolated init() {}

  /// A new layer for one view, which gives it a size and keeps it. It fills that size, stays upright
  /// as the device turns, and is mirrored for the front camera; the picture that is sent is not.
  public func makeLayer() -> AVCaptureVideoPreviewLayer {
    let layer = AVCaptureVideoPreviewLayer()
    layer.videoGravity = .resizeAspectFill
    let drawn = Drawn(layer)
    layers = layers.filter { $0.layer != nil } + [drawn]
    draw(drawn)
    return layer
  }

  func show(_ camera: Shown) {
    if let at = shown.firstIndex(where: { $0.id == camera.id }) {
      shown[at] = camera
    } else {
      shown.append(camera)
    }
    layers.forEach(draw)
  }

  func hide(_ id: UUID) {
    shown.removeAll { $0.id == id }
    layers.forEach(draw)
  }

  private func draw(_ drawn: Drawn) {
    guard let layer = drawn.layer else { return }
    let camera = shown.last
    if layer.session !== camera?.session { layer.session = camera?.session }
    (drawn.coordinator, drawn.watching) = (nil, nil)
    guard let camera else { return }
    if let connection = layer.connection, connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false
      connection.isVideoMirrored = camera.facing == .user
    }
    guard let device = camera.device else { return }
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: layer)
    drawn.coordinator = coordinator
    turn(layer, to: coordinator.videoRotationAngleForHorizonLevelPreview)
    drawn.watching = coordinator.observe(\.videoRotationAngleForHorizonLevelPreview, options: .new)
    {
      [weak self, weak drawn] _, change in
      guard let angle = change.newValue else { return }
      Task { @MainActor [weak self, weak drawn] in
        if let layer = drawn?.layer { self?.turn(layer, to: angle) }
      }
    }
  }

  private func turn(_ layer: AVCaptureVideoPreviewLayer, to angle: CGFloat) {
    guard let connection = layer.connection, connection.isVideoRotationAngleSupported(angle) else {
      return
    }
    connection.videoRotationAngle = angle
  }
}
