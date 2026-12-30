import AVFoundation
import SwiftUI

/// What the camera of a call sees. It is empty while the camera is off.
public struct LiveVideoPreview: View {
  private let call: LiveCallController
  private let options: LiveVideoOptions
  @State private var frame = CGSize.zero
  @State private var turns = 0

  public init(_ call: LiveCallController, options: LiveVideoOptions = LiveVideoOptions()) {
    self.call = call
    self.options = options
  }

  private var facing: Client.LiveFacingMode { call.state.videoFacingMode }
  private var isMirrored: Bool { options.mirrorsUserCamera && facing == .user }

  public var body: some View {
    CameraLayer(preview: call.connection.camera, isWhole: options.fit == .fit)
      // The layer mirrors the front camera by itself.
      .scaleEffect(x: facing == .user && !isMirrored ? -1 : 1)
      .accessibilityElement()
      .accessibilityLabel(words(.liveCameraPreview))
      .accessibilityAddTraits(.isImage)
      .overlay { if let overlay = options.overlay { overlay(shown) } }
      .aspectRatio(options.aspectRatio, contentMode: .fit)
      .clipped()
      .task(id: Measured(isOn: call.state.isVideoOn, facing: facing, turns: turns)) {
        await measure()
      }
      #if os(iOS)
        .onReceive(
          NotificationCenter.default.publisher(for: UIDevice.orientationDidChangeNotification)
        ) { _ in turns += 1 }
      #endif
  }

  private struct Measured: Hashable {
    let isOn: Bool
    let facing: Client.LiveFacingMode
    let turns: Int
  }

  private var shown: LiveVideoFrame {
    LiveVideoFrame(
      facingMode: facing,
      shown: Client.LiveFramePointInPreviewView(
        frameWidth: frame.width, frameHeight: frame.height, aspectRatio: options.aspectRatio,
        fit: options.fit == .fit ? .contain : .cover, mirrored: isMirrored))
  }

  /// Only an overlay needs the size of the sent frame, and a picture taken now has it.
  private func measure() async {
    guard options.overlay != nil, call.state.isVideoOn else { return }
    while !Task.isCancelled {
      if let picture = try? await call.grabFrame() {
        frame = CGSize(width: picture.width, height: picture.height)
        return
      }
      try? await Task.sleep(for: .milliseconds(200))
    }
  }
}

#if os(iOS)
  private struct CameraLayer: UIViewRepresentable {
    let preview: CameraPreview
    let isWhole: Bool

    final class Box: UIView {
      let camera: AVCaptureVideoPreviewLayer

      init(_ camera: AVCaptureVideoPreviewLayer) {
        self.camera = camera
        super.init(frame: .zero)
        layer.addSublayer(camera)
      }

      @available(*, unavailable) required init?(coder: NSCoder) { nil }

      override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        camera.frame = bounds
        CATransaction.commit()
      }
    }

    func makeUIView(context: Context) -> Box { Box(preview.makeLayer()) }
    func updateUIView(_ box: Box, context: Context) {
      box.camera.videoGravity = isWhole ? .resizeAspect : .resizeAspectFill
    }
  }
#else
  private struct CameraLayer: NSViewRepresentable {
    let preview: CameraPreview
    let isWhole: Bool

    final class Box: NSView {
      let camera: AVCaptureVideoPreviewLayer

      init(_ camera: AVCaptureVideoPreviewLayer) {
        self.camera = camera
        super.init(frame: .zero)
        wantsLayer = true
        layer?.addSublayer(camera)
      }

      @available(*, unavailable) required init?(coder: NSCoder) { nil }

      override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        camera.frame = bounds
        CATransaction.commit()
      }
    }

    func makeNSView(context: Context) -> Box { Box(preview.makeLayer()) }
    func updateNSView(_ box: Box, context: Context) {
      box.camera.videoGravity = isWhole ? .resizeAspect : .resizeAspectFill
    }
  }
#endif
