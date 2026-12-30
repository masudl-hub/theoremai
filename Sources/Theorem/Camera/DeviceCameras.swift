import Foundation
import os

/// The device's cameras, for one engine.
final class DeviceCameras: HostCameras {
  /// Asks for the camera when that was not done yet, and gives the refusal.
  typealias Permission = @Sendable () async -> MediaRefusal?

  /// What a view draws.
  let preview: CameraPreview
  private let make: @Sendable (DispatchQueue, CameraPreview) -> any CameraHardware
  private let permission: Permission
  private let pace: Double
  private let open = OSAllocatedUnfairLock(initialState: [UUID: DeviceCamera]())

  init(
    preview: CameraPreview = CameraPreview(),
    permission: @escaping Permission = SessionCamera.askForCamera, pace: Double = 1,
    make: @escaping @Sendable (DispatchQueue, CameraPreview) -> any CameraHardware = {
      SessionCamera(on: $0, preview: $1)
    }
  ) {
    (self.preview, self.permission, self.pace, self.make) = (preview, permission, pace, make)
  }

  func openCamera(
    _ settings: CameraSettings, tell: @escaping @Sendable (CameraEvent) -> Void
  ) -> any HostCamera {
    let id = UUID()
    let queue = DispatchQueue(label: "theorem.camera", qos: .userInitiated)
    let camera = DeviceCamera(
      make(queue, preview), on: queue, settings, pace: pace, tell: tell,
      over: { [weak self] in self?.open.withLock { $0[id] = nil } })
    open.withLock { $0[id] = camera }
    camera.start(asking: permission)
    return camera
  }

  func shutDown() {
    for camera in open.withLock({ $0.values.map { $0 } }) { camera.stop() }
  }
}

/// One camera, from its opening to its stop.
///
/// why unchecked: Its variables are used on `queue` only.
private final class DeviceCamera: HostCamera, @unchecked Sendable {
  private enum State { case opening, open, over }

  private let hardware: any CameraHardware
  private let queue: DispatchQueue
  private let settings: CameraSettings
  private let pace: Double
  private let tell: @Sendable (CameraEvent) -> Void
  private let over: @Sendable () -> Void
  private var state = State.opening
  private var facing: CameraFacing
  private var failures: [DispatchTime] = []

  init(
    _ hardware: any CameraHardware, on queue: DispatchQueue, _ settings: CameraSettings,
    pace: Double, tell: @escaping @Sendable (CameraEvent) -> Void,
    over: @escaping @Sendable () -> Void
  ) {
    (self.hardware, self.queue, self.settings, self.pace) = (hardware, queue, settings, pace)
    (self.tell, self.over, facing) = (tell, over, settings.facing)
  }

  func start(asking permission: @escaping DeviceCameras.Permission) {
    Task { [self] in
      let refusal = await permission()
      queue.async { [self] in open(refusal) }
    }
  }

  private func open(_ refusal: MediaRefusal?) {
    guard state == .opening else { return }
    if let refusal { return end(.refused(refusal)) }
    do {
      try hardware.start(settings) { [weak self] change in
        guard let self else { return }
        queue.async { [self] in changed(change) }
      }
      state = .open
      tell(.opened(facing))
    } catch {
      end(.refused(.notReadable(error)))
    }
  }

  func flip(tell: @escaping @Sendable (CameraEvent) -> Void) {
    queue.async { [self] in
      guard state == .open else {
        return tell(.refused(.init(name: "InvalidStateError", message: "The camera is not open")))
      }
      do {
        try hardware.turn(to: facing.other)
        facing = facing.other
        tell(.opened(facing))
      } catch {
        tell(.refused(.notReadable(error)))
      }
    }
  }

  func grab() -> CameraPicture? {
    // why: A picture holds large temporary objects, and the caller may have no pool that drains soon.
    autoreleasepool { hardware.newest().flatMap { PictureEncoder.encode($0, settings) } }
  }

  func stop() {
    queue.async { [self] in end(nil) }
  }

  private func end(_ event: CameraEvent?) {
    guard state != .over else { return }
    state = .over
    hardware.stop()
    if let event { tell(event) }
    over()
  }

  private func changed(_ change: CameraChange) {
    guard state == .open else { return }
    switch change {
    case .gone(let why): end(.ended(why))
    case .failed(let why):
      let now = DispatchTime.now()
      failures = failures.filter { $0 + 10 * pace > now } + [now]
      if failures.count > 3 { return end(.ended(why)) }
      queue.asyncAfter(deadline: now + 0.5 * pace) { [weak self] in
        guard let self, state == .open else { return }
        do { try hardware.restart() } catch { changed(.failed(.notReadable(error))) }
      }
    }
  }
}
