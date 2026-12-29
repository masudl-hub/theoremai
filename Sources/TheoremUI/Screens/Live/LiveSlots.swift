import SwiftUI

/// A part of a call view that the app can change.
public enum LiveSlot {
  /// Theorem's own part.
  case standard
  /// Nothing.
  case nothing
  /// The app's view. It gets the call and Theorem's part, to keep, wrap or leave out.
  case drawn(@MainActor (LiveCallController, AnyView) -> AnyView)

  /// A view of the app in the part's place.
  public static func view<Content: View>(
    @ViewBuilder _ content:
      @escaping @MainActor (_ call: LiveCallController, _ standard: AnyView)
      -> Content
  ) -> LiveSlot {
    .drawn { AnyView(content($0, $1)) }
  }

  @MainActor @ViewBuilder func fill(
    _ call: LiveCallController, @ViewBuilder _ standard: () -> some View
  ) -> some View {
    switch self {
    case .standard: standard()
    case .nothing: EmptyView()
    case .drawn(let draw): draw(call, AnyView(standard()))
    }
  }

  var isNothing: Bool { if case .nothing = self { true } else { false } }
}

/// The controls of a call, by name.
public enum LiveControlID: String, Sendable, Hashable, CaseIterable {
  case mic, video, snapshot, minimize, captions, call, expand
}

/// One of Theorem's call controls, for an app that orders, drops or adds to them.
public struct LiveControl: Identifiable {
  public let id: LiveControlID
  public let view: AnyView
}

/// The row of call controls, which the app can change.
public enum LiveControlsSlot {
  /// Theorem's controls, in their order.
  case standard
  /// No controls.
  case nothing
  /// The app's row. It gets the call and Theorem's controls.
  case drawn(@MainActor (LiveCallController, [LiveControl]) -> AnyView)

  /// A view of the app in the row's place.
  public static func view<Content: View>(
    @ViewBuilder _ content:
      @escaping @MainActor (
        _ call: LiveCallController, _ controls: [LiveControl]
      ) -> Content
  ) -> LiveControlsSlot {
    .drawn { AnyView(content($0, $1)) }
  }

  @MainActor @ViewBuilder func fill(
    _ call: LiveCallController, _ controls: [LiveControl]
  ) -> some View {
    switch self {
    case .standard: ForEach(controls) { $0.view }
    case .nothing: EmptyView()
    case .drawn(let draw): draw(call, controls)
    }
  }

  var isNothing: Bool { if case .nothing = self { true } else { false } }
}

/// Which controls a call view can show, beyond what the profile takes.
struct LiveControlsShown {
  var snapshot = false
  var minimize = false
  var captions = false
  var expand = false

  /// The controls in Theorem's order, as `liveControlIds` of the web's `live-slots.ts` has them.
  func ids(voice: Bool, video: Bool) -> [LiveControlID] {
    LiveControlID.allCases.filter { id in
      switch id {
      case .mic: voice
      case .video: video
      case .snapshot: video && snapshot
      case .minimize: minimize
      case .captions: captions
      case .call: true
      case .expand: expand
      }
    }
  }
}

/// How a call view draws the camera.
public struct LiveVideoOptions {
  /// The box's width over its height.
  public var aspectRatio: CGFloat
  /// Whether the picture fills the box, or shows whole in it.
  public var fit: ContentMode
  /// False never mirrors the camera that faces the person.
  public var mirrorsUserCamera: Bool
  /// Drawn over the picture, such as marks that the model placed on the frame.
  public var overlay: (@MainActor (LiveVideoFrame) -> AnyView)?

  public init(
    aspectRatio: CGFloat = 4 / 3, fit: ContentMode = .fill, mirrorsUserCamera: Bool = true
  ) {
    self.aspectRatio = aspectRatio
    self.fit = fit
    self.mirrorsUserCamera = mirrorsUserCamera
  }

  /// The same options with `content` over the picture.
  public func overlay<Content: View>(
    @ViewBuilder _ content: @escaping @MainActor (LiveVideoFrame) -> Content
  ) -> LiveVideoOptions {
    var copy = self
    copy.overlay = { AnyView(content($0)) }
    return copy
  }
}

/// What a camera overlay is drawn over.
public struct LiveVideoFrame: Sendable, Hashable {
  public let facingMode: Client.LiveFacingMode
  /// The sent frame and how the box shows it, as `Client.liveFramePointInPreview` takes them. The
  /// frame's size is 0 until the camera's first picture.
  public let shown: Client.LiveFramePointInPreviewView
}
