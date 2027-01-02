import AVFoundation
import os

/// The device's camera through `AVCaptureSession`.
///
/// why unchecked: Its variables are used on `queue` only, and the newest picture behind a lock.
final class SessionCamera: NSObject, CameraHardware, AVCaptureVideoDataOutputSampleBufferDelegate,
  @unchecked Sendable
{
  private let id = UUID()
  private let queue: DispatchQueue
  private let pictures = DispatchQueue(label: "theorem.camera.pictures", qos: .userInitiated)
  private let preview: CameraPreview
  private let session = AVCaptureSession()
  private let output = AVCaptureVideoDataOutput()
  private let picture = OSAllocatedUnfairLock<CVPixelBuffer?>(uncheckedState: nil)
  private var settings = CameraSettings()
  private var input: AVCaptureDeviceInput?
  private var coordinator: AVCaptureDevice.RotationCoordinator?
  private var watching: NSKeyValueObservation?
  private var observers: [any NSObjectProtocol] = []

  init(on queue: DispatchQueue, preview: CameraPreview) {
    (self.queue, self.preview) = (queue, preview)
  }

  deinit {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
  }

  func newest() -> CVPixelBuffer? { picture.withLockUnchecked { $0 } }

  func captureOutput(
    _ output: AVCaptureOutput, didOutput sample: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    guard let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
    picture.withLockUnchecked { $0 = buffer }
  }

  func start(
    _ settings: CameraSettings, changed: @escaping @Sendable (CameraChange) -> Void
  ) throws {
    self.settings = settings
    watch(changed)
    output.alwaysDiscardsLateVideoFrames = true
    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    output.setSampleBufferDelegate(self, queue: pictures)
    #if os(iOS)
      // why: The sound of the call has the app's audio session.
      session.automaticallyConfiguresApplicationAudioSession = false
      session.automaticallyConfiguresCaptureDeviceForWideColor = false
      #if !targetEnvironment(macCatalyst)
        if session.isMultitaskingCameraAccessSupported {
          session.isMultitaskingCameraAccessEnabled = true
        }
      #endif
    #endif
    try change(to: settings.facing) {
      guard session.canAddOutput(output) else { throw Self.busy }
      session.addOutput(output)
    }
  }

  func turn(to facing: CameraFacing) throws { try change(to: facing) {} }

  func restart() throws {
    if !session.isRunning { session.startRunning() }
    guard session.isRunning else { throw Self.busy }
  }

  func stop() {
    let id = id
    DispatchQueue.main.async { [preview] in preview.hide(id) }
    (watching, coordinator) = (nil, nil)
    output.setSampleBufferDelegate(nil, queue: nil)
    if session.isRunning { session.stopRunning() }
    if let input { session.removeInput(input) }
    input = nil
    pictures.sync {}
    picture.withLockUnchecked { $0 = nil }
  }

  private static let busy = MediaRefusal(
    name: "NotReadableError", message: "The camera could not be started")

  /// Takes the camera on this side, and goes back to the one before when it cannot.
  private func change(to facing: CameraFacing, _ add: () throws -> Void) throws {
    guard let device = Self.device(facing) else {
      throw MediaRefusal.notFound("This device has no camera")
    }
    if input?.device.uniqueID != device.uniqueID {
      let new = try AVCaptureDeviceInput(device: device)
      let old = input
      session.beginConfiguration()
      if let old { session.removeInput(old) }
      do {
        guard session.canAddInput(new) else { throw Self.busy }
        session.addInput(new)
        try add()
      } catch {
        session.removeInput(new)
        if let old { session.addInput(old) }
        aim(old?.device)
        session.commitConfiguration()
        throw error
      }
      input = new
      // invariant: On a Mac the session sets its own format when it starts, unless the device is
      // locked until then.
      let isLocked = (try? device.lockForConfiguration()) != nil
      if isLocked { choose(device) }
      aim(device)
      session.commitConfiguration()
      if !session.isRunning { session.startRunning() }
      if isLocked { device.unlockForConfiguration() }
      if old == nil {
        guard session.isRunning else { throw Self.busy }
      } else {
        // why: Pictures of the camera before may still be on their way. A session that something else
        // interrupted does not run now, and goes on with the new camera.
        pictures.sync {}
        picture.withLockUnchecked { $0 = nil }
      }
    }
    let shown = CameraPreview.Shown(id: id, session: session, device: device, facing: facing)
    DispatchQueue.main.async { [preview] in preview.show(shown) }
  }

  private static func device(_ facing: CameraFacing) -> AVCaptureDevice? {
    #if os(iOS)
      let side = AVCaptureDevice.DiscoverySession(
        deviceTypes: [.builtInWideAngleCamera, .builtInUltraWideCamera], mediaType: .video,
        position: facing == .user ? .front : .back
      ).devices.first
      if let side { return side }
    #endif
    // why: As in a browser, a device with one camera gives that one for either side. On a Mac this is
    // the camera that the user chose.
    return AVCaptureDevice.default(for: .video)
  }

  private func choose(_ device: AVCaptureDevice) {
    let formats = device.formats.map { format in
      let size = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
      return CameraFormat(
        width: Double(size.width), height: Double(size.height),
        rate: format.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0)
    }
    if let best = CameraFormat.best(of: formats, for: settings) {
      device.activeFormat = device.formats[best]
    }
  }

  /// Keeps the pictures upright as the device turns, and never mirrored.
  private func aim(_ device: AVCaptureDevice?) {
    (watching, coordinator) = (nil, nil)
    guard let device, let connection = output.connection(with: .video) else { return }
    if connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false
      connection.isVideoMirrored = false
    }
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: nil)
    self.coordinator = coordinator
    turn(to: coordinator.videoRotationAngleForHorizonLevelCapture)
    watching = coordinator.observe(\.videoRotationAngleForHorizonLevelCapture, options: .new) {
      [weak self] _, change in
      guard let self, let angle = change.newValue else { return }
      queue.async { [self] in turn(to: angle) }
    }
  }

  private func turn(to angle: CGFloat) {
    guard coordinator != nil, let connection = output.connection(with: .video),
      connection.isVideoRotationAngleSupported(angle)
    else { return }
    connection.videoRotationAngle = angle
  }

  private func watch(_ changed: @escaping @Sendable (CameraChange) -> Void) {
    func on(
      _ name: Notification.Name, _ object: Any?, _ hear: @escaping @Sendable (Notification) -> Void
    ) {
      observers.append(
        NotificationCenter.default.addObserver(
          forName: name, object: object, queue: nil, using: hear))
    }
    on(AVCaptureSession.runtimeErrorNotification, session) { note in
      let error = note.userInfo?[AVCaptureSessionErrorKey] as? NSError
      changed(.failed(error.map { .notReadable($0) } ?? Self.busy))
    }
    on(AVCaptureDevice.wasDisconnectedNotification, nil) { [weak self] note in
      guard let self, let lost = (note.object as? AVCaptureDevice)?.uniqueID else { return }
      queue.async { [self] in
        guard input?.device.uniqueID == lost else { return }
        changed(.gone(.init(name: "NotReadableError", message: "The camera was disconnected")))
      }
    }
    #if os(iOS)
      // why: The system goes on by itself afterwards. Until then there is no picture of now.
      on(AVCaptureSession.wasInterruptedNotification, session) { [weak self] _ in
        guard let self else { return }
        pictures.async { [self] in picture.withLockUnchecked { $0 = nil } }
      }
    #endif
  }

  static let askForCamera: DeviceCameras.Permission = {
    // invariant: The system ends an app that asks for the camera and does not say why.
    guard MediaPermission.isExplained("NSCameraUsageDescription") else {
      return .notAllowed("The app's Info.plist has no NSCameraUsageDescription")
    }
    return await AVCaptureDevice.requestAccess(for: .video)
      ? nil : .notAllowed("The camera is not allowed for this app")
  }
}
