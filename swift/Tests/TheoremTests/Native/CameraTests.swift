import AVFoundation
import CoreVideo
import Foundation
import ImageIO
import Testing
import os

@testable import Theorem

/// A picture whose top left quarter is red, and the rest blue.
private func picture(_ width: Int, _ height: Int) -> CVPixelBuffer {
  var made: CVPixelBuffer?
  CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, nil, &made)
  guard let made else { fatalError("no memory") }
  CVPixelBufferLockBaseAddress(made, [])
  defer { CVPixelBufferUnlockBaseAddress(made, []) }
  let row = CVPixelBufferGetBytesPerRow(made)
  guard let base = CVPixelBufferGetBaseAddress(made) else { fatalError("no memory") }
  for y in 0..<height {
    for x in 0..<width {
      let isRed = x < width / 2 && y < height / 2
      let pixel: [UInt8] = isRed ? [0, 0, 255, 255] : [255, 0, 0, 255]
      base.advanced(by: y * row + x * 4).copyMemory(from: pixel, byteCount: 4)
    }
  }
  return made
}

/// The red and blue of one pixel of an encoded image.
private func pixel(_ data: Data, _ x: Int, _ y: Int) throws -> (red: Int, blue: Int) {
  let source = try #require(CGImageSourceCreateWithData(data as CFData, nil))
  let image = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
  let space = try #require(CGColorSpace(name: CGColorSpace.sRGB))
  let context = try #require(
    CGContext(
      data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
      space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
  context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
  let bytes = try #require(context.data).assumingMemoryBound(to: UInt8.self)
  let at = y * context.bytesPerRow + x * 4
  return (Int(bytes[at]), Int(bytes[at + 2]))
}

struct PictureEncoderTests {
  @Test(arguments: [
    ("image/jpeg", "image/jpeg"), ("IMAGE/JPEG", "image/jpeg"), ("image/png", "image/png"),
    ("image/heic", "image/heic"), ("image/nonsense", "image/jpeg"), ("text/plain", "image/jpeg"),
    ("", "image/jpeg"), ("video/mp4", "image/jpeg"),
  ])
  func eachTypeIsWrittenOrAJpeg(asked: String, given: String) throws {
    let made = try #require(PictureEncoder.encode(picture(64, 48), .init(mimeType: asked)))
    #expect(made.mimeType == given)
    #expect((made.width, made.height) == (64, 48))
    let topLeft = try pixel(made.data, 8, 8)
    let topRight = try pixel(made.data, 56, 8)
    let bottomLeft = try pixel(made.data, 8, 40)
    #expect(topLeft.red > 200 && topLeft.blue < 60)
    #expect(topRight.red < 60 && topRight.blue > 200)
    #expect(bottomLeft.red < 60 && bottomLeft.blue > 200)
  }

  @Test func qualityCounts() throws {
    let low = try #require(PictureEncoder.encode(picture(640, 480), .init(quality: 0)))
    let high = try #require(PictureEncoder.encode(picture(640, 480), .init(quality: 1)))
    #expect(low.data.count < high.data.count)
  }

  @Test func aLargePictureIsMadeSmallerAndKeepsItsShape() throws {
    let asked = CameraSettings()
    #expect(PictureEncoder.size(of: (640, 480), asked: asked) == (640, 480))
    #expect(PictureEncoder.size(of: (480, 640), asked: asked) == (480, 640))
    #expect(PictureEncoder.size(of: (320, 240), asked: asked) == (320, 240))
    #expect(PictureEncoder.size(of: (1280, 720), asked: asked) == (853, 480))
    #expect(PictureEncoder.size(of: (3024, 4032), asked: asked) == (480, 640))
    let made = try #require(PictureEncoder.encode(picture(1280, 960), asked))
    #expect((made.width, made.height) == (640, 480))
  }

  @Test func theNearestFormatIsTaken() {
    func best(_ sizes: [(Double, Double, Double)], _ width: Double, _ height: Double) -> Int? {
      CameraFormat.best(
        of: sizes.map { CameraFormat(width: $0.0, height: $0.1, rate: $0.2) },
        for: .init(width: width, height: height))
    }
    let sizes: [(Double, Double, Double)] = [
      (192, 144, 30), (640, 480, 15), (640, 480, 60), (1280, 720, 30), (4032, 3024, 30),
    ]
    #expect(best(sizes, 640, 480) == 2)
    #expect(best(sizes, 480, 640) == 2)
    #expect(best(sizes, 1920, 1080) == 3)
    #expect(best(sizes, 9999, 9999) == 4)
    #expect(best(sizes, 1, 1) == 0)
    #expect(best([], 640, 480) == nil)
  }
}

/// A camera that does what a test says.
private final class FakeCamera: CameraHardware {
  struct State {
    var log: [String] = []
    var failures: [any Error] = []
    var picture: CVPixelBuffer?
    var changed: (@Sendable (CameraChange) -> Void)?
  }
  private let state = OSAllocatedUnfairLock(uncheckedState: State())
  var log: [String] { state.withLockUnchecked { $0.log } }
  func set(_ change: (inout State) -> Void) { state.withLockUnchecked { change(&$0) } }
  func tell(_ change: CameraChange) { state.withLockUnchecked { $0.changed }?(change) }

  private func act(_ name: String) throws {
    let failure = state.withLockUnchecked { state -> (any Error)? in
      state.log.append(name)
      return state.failures.isEmpty ? nil : state.failures.removeFirst()
    }
    if let failure { throw failure }
  }

  func start(
    _ settings: CameraSettings, changed: @escaping @Sendable (CameraChange) -> Void
  ) throws {
    set { $0.changed = changed }
    try act("start \(settings.facing.rawValue)")
  }
  func turn(to facing: CameraFacing) throws { try act("turn \(facing.rawValue)") }
  func restart() throws { try act("restart") }
  func stop() { set { $0.log.append("stop") } }
  func newest() -> CVPixelBuffer? { state.withLockUnchecked { $0.picture } }

  func wait(_ enough: @escaping ([String]) -> Bool) async throws {
    let end = ContinuousClock.now + .seconds(5)
    while !enough(log) {
      guard ContinuousClock.now < end else { throw Late(what: "\(log)") }
      try await Task.sleep(for: .milliseconds(2))
    }
  }
}

struct DeviceCameraTests {
  private struct Broken: Error {}
  private let fake = FakeCamera()
  /// Keeps each for the length of the test, as an engine does.
  private let kept = Heard<DeviceCameras>()

  private func cameras(_ refusal: MediaRefusal? = nil) -> DeviceCameras {
    let cameras = DeviceCameras(permission: { refusal }, pace: 0.02) { [fake] _, _ in fake }
    kept.add(cameras)
    return cameras
  }

  @Sendable private static func name(_ event: CameraEvent) -> String {
    switch event {
    case .opened(let facing): "opened \(facing.rawValue)"
    case .refused(let why): "refused \(why.name)"
    case .ended(let why): "ended \(why.name)"
    }
  }

  private func open(_ cameras: DeviceCameras) async throws -> (any HostCamera, Heard<String>) {
    let heard = Heard<String>()
    let camera = cameras.openCamera(.init()) { heard.add(Self.name($0)) }
    _ = try await heard.wait(for: { !$0.isEmpty })
    return (camera, heard)
  }

  private func flip(_ camera: any HostCamera) async throws -> [String] {
    let heard = Heard<String>()
    camera.flip { heard.add(Self.name($0)) }
    return try await heard.wait(for: { !$0.isEmpty })
  }

  @Test func aCameraOpensTurnsAndStops() async throws {
    let (camera, heard) = try await open(cameras())
    #expect(camera.grab() == nil)
    fake.set { $0.picture = picture(64, 48) }
    #expect(camera.grab()?.width == 64)
    #expect(try await flip(camera) == ["opened environment"])
    #expect(try await flip(camera) == ["opened user"])
    camera.stop()
    camera.stop()
    #expect(try await flip(camera) == ["refused InvalidStateError"])
    #expect(fake.log == ["start user", "turn environment", "turn user", "stop"])
    #expect(heard.all == ["opened user"])
  }

  @Test func aRefusedTurnLeavesTheCamera() async throws {
    let (camera, _) = try await open(cameras())
    fake.set { $0.failures = [Broken()] }
    #expect(try await flip(camera) == ["refused NotReadableError"])
    #expect(try await flip(camera) == ["opened environment"])
    #expect(fake.log == ["start user", "turn environment", "turn environment"])
  }

  @Test func aRefusalIsToldOnce() async throws {
    let (_, heard) = try await open(cameras(.notAllowed("no")))
    #expect(heard.all == ["refused NotAllowedError"])
    #expect(fake.log == ["stop"])
    fake.set { $0.failures = [MediaRefusal.notFound("none")] }
    let (_, again) = try await open(cameras())
    #expect(again.all == ["refused NotFoundError"])
  }

  @Test func aCameraThatIsStoppedWhileItIsAskedForNeverStarts() async throws {
    let gate = Heard<Bool>()
    let cameras = DeviceCameras(permission: {
      _ = try? await gate.wait(for: { !$0.isEmpty })
      return nil
    }) { [fake] _, _ in fake }
    let heard = Heard<String>()
    cameras.openCamera(.init()) { heard.add(Self.name($0)) }.stop()
    gate.add(true)
    try await Task.sleep(for: .milliseconds(50))
    #expect(heard.all.isEmpty)
    #expect(fake.log == ["stop"])
  }

  @Test func aFailureStartsItAgainUntilItIsTooMuch() async throws {
    let (_, heard) = try await open(cameras())
    fake.tell(.failed(.notReadable(Broken())))
    try await fake.wait { $0.last == "restart" }
    #expect(heard.all == ["opened user"])
    fake.set { $0.failures = [Broken(), Broken(), Broken(), Broken()] }
    fake.tell(.failed(.notReadable(Broken())))
    #expect(
      try await heard.wait(for: { $0.count == 2 }) == ["opened user", "ended NotReadableError"])
    try await fake.wait { $0.last == "stop" }
    fake.tell(.gone(.notReadable(Broken())))
    try await Task.sleep(for: .milliseconds(20))
    #expect(heard.all.count == 2)
  }

  @Test func aCameraThatIsGoneEnds() async throws {
    let (_, heard) = try await open(cameras())
    fake.tell(.gone(.notReadable(Broken())))
    #expect(try await heard.wait(for: { $0.count == 2 }).last == "ended NotReadableError")
  }

  @Test func theShutdownStopsEachCamera() async throws {
    let cameras = cameras()
    let (_, heard) = try await open(cameras)
    cameras.shutDown()
    try await fake.wait { $0.last == "stop" }
    #expect(heard.all == ["opened user"])
  }

  /// Opens no camera: a session with no input asks for nothing.
  @MainActor @Test func eachLayerShowsTheNewestCamera() {
    let preview = CameraPreview()
    let early = preview.makeLayer()
    #expect(early.session == nil)
    let (first, second) = (AVCaptureSession(), AVCaptureSession())
    let (one, two) = (UUID(), UUID())
    preview.show(.init(id: one, session: first, device: nil, facing: .user))
    preview.show(.init(id: two, session: second, device: nil, facing: .environment))
    let late = preview.makeLayer()
    #expect(early.session === second && late.session === second)
    preview.show(.init(id: one, session: first, device: nil, facing: .environment))
    #expect(early.session === second)
    preview.hide(two)
    #expect(early.session === first && late.session === first)
    preview.hide(one)
    #expect(early.session == nil)
  }

  @Test func theCoreHearsWhatTheContractSays() async throws {
    let cameras = cameras()
    let engine = try engine(
      """
      const got = [];
      const wait = (ms = 30) => new Promise((go) => setTimeout(go, ms));
      const on = (name) => ({
        opened: (facing) => got.push([name, 'opened', facing]),
        refused: (error) => got.push([name, 'refused', error]),
        ended: (error) => got.push([name, 'ended', error]),
      });
      let camera;
      globalThis.theorem = {
        async open() {
          const asked = { facing: 'environment', width: 32, height: 24, mimeType: 'image/png', quality: 2 };
          camera = theoremHost.openCamera(asked, on('open'));
          got.push('returned');
          await wait();
          got.push(camera.grab());
          return got.splice(0);
        },
        async use() {
          const { data, ...rest } = camera.grab();
          got.push(rest, atob(data).slice(1, 4));
          camera.flip(on('flip'));
          got.push('returned');
          await wait();
          camera.flip(on('late'));
          camera.stop();
          await wait();
          got.push(camera.grab());
          try { camera.flip(on('later')); } catch (error) { got.push(error.name); }
          camera.stop();
          return got.splice(0);
        },
      };
      """, cameras: cameras)
    #expect(
      try await engine.call("open")
        == .json(Data(#"["returned",["open","opened","environment"],null]"#.utf8)))
    fake.set { $0.picture = picture(64, 48) }
    #expect(
      try await engine.call("use")
        == .json(
          Data(
            #"[{"mimeType":"image/png","width":32,"height":24},"PNG","returned",["flip","opened","user"],null,"InvalidStateError"]"#
              .utf8)))
    try await fake.wait { $0.last == "stop" }
    await engine.shutDown()
  }
}
