import AVKit
import SwiftUI

/// The words of the full-screen viewer.
public struct MediaViewerLabels: Sendable {
  public var viewer: String
  public var close: String
  public var previous: String
  public var next: String
  public var zoom: String
  public var zoomedIn: String
  public var zoomedOut: String
  /// Which one of how many is shown: the place, from 1, then the count.
  public var position: @Sendable (Int, Int) -> String

  public init(
    viewer: String, close: String, previous: String, next: String, zoom: String, zoomedIn: String,
    zoomedOut: String, position: @escaping @Sendable (Int, Int) -> String
  ) {
    self.viewer = viewer
    self.close = close
    self.previous = previous
    self.next = next
    self.zoom = zoom
    self.zoomedIn = zoomedIn
    self.zoomedOut = zoomedOut
    self.position = position
  }
}

/// What a viewer gets: the items, which one is shown, and how to close.
@MainActor public struct MediaViewerContext {
  public let items: [MediaItem]
  public let index: Binding<Int>
  public let labels: MediaViewerLabels
  public let close: () -> Void
}

private struct MediaViewerKey: EnvironmentKey {
  static let defaultValue: (@MainActor @Sendable (MediaViewerContext) -> AnyView)? = nil
}

extension EnvironmentValues {
  var mediaViewer: (@MainActor @Sendable (MediaViewerContext) -> AnyView)? {
    get { self[MediaViewerKey.self] }
    set { self[MediaViewerKey.self] = newValue }
  }
}

extension View {
  /// Draws `content` in place of Theorem's own full-screen viewer, everywhere inside this view.
  public func theoremMediaViewer(
    @ViewBuilder _ content: @escaping @MainActor @Sendable (MediaViewerContext) -> some View
  ) -> some View {
    environment(\.mediaViewer, { AnyView(content($0)) })
  }

  /// Shows `items` over the whole screen while `index` is set, starting at that one.
  public func mediaViewer(
    _ items: [MediaItem], index: Binding<Int?>, labels: MediaViewerLabels
  ) -> some View {
    modifier(MediaViewerPresenter(items: items, index: index, labels: labels))
  }
}

private struct MediaViewerPresenter: ViewModifier {
  let items: [MediaItem]
  @Binding var index: Int?
  let labels: MediaViewerLabels
  @Environment(\.mediaViewer) private var replacement
  @Environment(\.theoremTheme) private var theme
  @Environment(\.theoremPictureFetch) private var fetch

  func body(content: Content) -> some View {
    #if os(iOS)
      content.fullScreenCover(isPresented: isOpen) { viewer }
    #else
      content.sheet(isPresented: isOpen) {
        viewer.frame(minWidth: 640, idealWidth: 960, minHeight: 480, idealHeight: 720)
      }
    #endif
  }

  private var isOpen: Binding<Bool> {
    Binding {
      index.map(items.indices.contains) ?? false
    } set: {
      if !$0 { index = nil }
    }
  }

  @ViewBuilder private var viewer: some View {
    let shown = Binding {
      min(max(index ?? 0, 0), max(items.count - 1, 0))
    } set: {
      if index != nil { index = $0 }
    }
    let context = MediaViewerContext(items: items, index: shown, labels: labels) { index = nil }
    Group {
      if let replacement {
        replacement(context)
      } else {
        MediaViewer(items: items, index: shown, labels: labels) { index = nil }
      }
    }
    .environment(\.theoremTheme, theme)
    .environment(\.theoremPictureFetch, fetch)
  }
}

/// Pictures and videos over the whole screen, one at a time: swipe to the next, pinch to zoom.
public struct MediaViewer: View {
  private let items: [MediaItem]
  @Binding private var index: Int
  private let labels: MediaViewerLabels
  private let onClose: () -> Void
  @State private var isZoomed = false
  @State private var pull: CGFloat = 0
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill
  @Environment(\.layoutDirection) private var direction
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  public init(
    items: [MediaItem], index: Binding<Int>, labels: MediaViewerLabels,
    onClose: @escaping () -> Void
  ) {
    self.items = items
    _index = index
    self.labels = labels
    self.onClose = onClose
  }

  public var body: some View {
    ZStack {
      Color.black.opacity(1 - min(Double(abs(pull)) / 600, 0.5)).ignoresSafeArea()
      pages.offset(y: pull)
      chrome.opacity(pull == 0 ? 1 : 0)
    }
    .environment(\.colorScheme, .dark)
    .foregroundStyle(.white)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(labels.viewer)
    .accessibilityAddTraits(.isModal)
    .accessibilityAction(.escape, onClose)
  }

  @ViewBuilder private var pages: some View {
    if isStill {
      if items.indices.contains(index) { page(index) }
    } else {
      ScrollView(.horizontal) {
        LazyHStack(spacing: 0) {
          ForEach(items.indices, id: \.self) { place in
            page(place).containerRelativeFrame([.horizontal, .vertical])
          }
        }
        .scrollTargetLayout()
      }
      .scrollTargetBehavior(.paging)
      .scrollPosition(id: shown)
      .scrollIndicators(.hidden)
      .scrollDisabled(isZoomed)
      .simultaneousGesture(pullDown, including: isZoomed ? .subviews : .all)
      .ignoresSafeArea()
    }
  }

  private func page(_ place: Int) -> some View {
    MediaPage(
      item: items[place], isShown: place == index, labels: labels,
      isZoomed: Binding {
        isZoomed && place == index
      } set: {
        if place == index { isZoomed = $0 }
      })
  }

  private var shown: Binding<Int?> {
    Binding {
      index
    } set: {
      if let place = $0, place != index {
        index = place
        isZoomed = false
      }
    }
  }

  /// A swipe down closes the viewer, as in Photos.
  private var pullDown: some Gesture {
    DragGesture(minimumDistance: 24)
      .onChanged { drag in
        let move = drag.translation
        if pull > 0 || move.height > abs(move.width) * 2 { pull = max(0, move.height) }
      }
      .onEnded { drag in
        if pull > 120 || (pull > 0 && drag.predictedEndTranslation.height > 400) {
          onClose()
        } else {
          withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) { pull = 0 }
        }
      }
  }

  private var chrome: some View {
    ZStack {
      edges
      if items.count > 1 {
        HStack {
          button(.previous, labels.previous, key: arrow(back: true)) { step(-1) }
            .disabled(index <= 0)
            .opacity(index <= 0 ? 0.4 : 1)
          Spacer()
          button(.next, labels.next, key: arrow(back: false)) { step(1) }
            .disabled(index >= items.count - 1)
            .opacity(index >= items.count - 1 ? 0.4 : 1)
        }
      }
    }
    .padding(theme.space(4))
  }

  private var edges: some View {
    VStack(spacing: 0) {
      HStack {
        if items.count > 1 {
          Text(verbatim: labels.position(index + 1, items.count))
            .typeStyle(theme.type.supporting, tabular: true)
            .padding(.horizontal, theme.space(3))
            .padding(.vertical, theme.space(1.5))
            .background(.black.opacity(0.5), in: Capsule(style: .circular))
        }
        Spacer()
        button(.close, labels.close, key: .cancelAction, action: onClose)
      }
      Spacer()
      if items.indices.contains(index), let caption = items[index].caption, !caption.isEmpty {
        ViewThatFits(in: .vertical) {
          words(caption)
          Scroller { words(caption) }
        }
        .frame(maxHeight: 140)
        .fixedSize(horizontal: false, vertical: true)
        .background(
          .black.opacity(0.5),
          in: RoundedRectangle(cornerRadius: theme.radius.container, style: .circular))
      }
    }
  }

  private func words(_ caption: String) -> some View {
    Text(verbatim: caption)
      .typeStyle(theme.type.body)
      .padding(theme.space(3))
      .frame(maxWidth: 640)
  }

  private func button(
    _ icon: TheoremIcon, _ label: String, key: KeyboardShortcut, action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      IconView(icon, size: 16)
        .frame(width: 44, height: 44)
        .background(.black.opacity(0.5), in: Circle())
        .contentShape(Circle())
    }
    .buttonStyle(PressableRowStyle())
    .keyboardShortcut(key)
    .accessibilityLabel(label)
    .help(label)
  }

  /// The arrow key that points the way the button does, which right-to-left turns round.
  private func arrow(back: Bool) -> KeyboardShortcut {
    let isLeft = back == (direction == .leftToRight)
    return KeyboardShortcut(isLeft ? .leftArrow : .rightArrow, modifiers: [])
  }

  private func step(_ by: Int) {
    let place = index + by
    guard items.indices.contains(place) else { return }
    isZoomed = false
    withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) { index = place }
  }
}

private struct MediaPage: View {
  let item: MediaItem
  let isShown: Bool
  let labels: MediaViewerLabels
  @Binding var isZoomed: Bool

  var body: some View {
    switch item.kind {
    case .image:
      MediaReader(item: item) { state in
        switch state {
        case .loaded(let picture):
          ZoomablePicture(
            item: item, picture: picture, isShown: isShown, labels: labels, isZoomed: $isZoomed)
        case .loading: ProgressView().accessibilityLabel(item.name)
        case .failed: FileToken(item.fallback, icon: item.icon)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    case .video, .audio:
      PlayerPage(item: item, isShown: isShown)
    }
  }
}

/// How far a picture is zoomed, and where it has been moved to.
struct Zoom: Equatable {
  static let most: CGFloat = 6

  var scale: CGFloat = 1
  var offset: CGSize = .zero

  var isZoomed: Bool { scale > 1.01 }

  /// Zooms to `scale`, keeping `point` (from the middle) where it is, and the picture in its room.
  func scaled(to scale: CGFloat, about point: CGPoint, picture: CGSize, room: CGSize) -> Zoom {
    let next = min(max(scale.isFinite ? scale : 1, 1), Self.most)
    let ratio = next / self.scale
    let moved = CGSize(
      width: point.x - (point.x - offset.width) * ratio,
      height: point.y - (point.y - offset.height) * ratio)
    return Zoom(scale: next, offset: moved).held(picture: picture, room: room)
  }

  func moved(by move: CGSize, picture: CGSize, room: CGSize) -> Zoom {
    let offset = CGSize(width: offset.width + move.width, height: offset.height + move.height)
    return Zoom(scale: scale, offset: offset).held(picture: picture, room: room)
  }

  /// Keeps an edge of the picture from coming further in than the edge of the room.
  private func held(picture: CGSize, room: CGSize) -> Zoom {
    let x = max(0, (picture.width * scale - room.width) / 2)
    let y = max(0, (picture.height * scale - room.height) / 2)
    return Zoom(
      scale: scale,
      offset: CGSize(
        width: min(max(offset.width, -x), x), height: min(max(offset.height, -y), y)))
  }

  /// The size a picture takes in the room it is shown in, never larger than its own.
  static func fit(_ picture: CGSize, in room: CGSize) -> CGSize {
    guard picture.width > 0, picture.height > 0 else { return .zero }
    let scale = min(room.width / picture.width, room.height / picture.height, 1)
    return CGSize(width: picture.width * scale, height: picture.height * scale)
  }
}

private struct ZoomablePicture: View {
  let item: MediaItem
  let picture: Picture
  let isShown: Bool
  let labels: MediaViewerLabels
  @Binding var isZoomed: Bool
  @State private var zoom = Zoom()
  @State private var start: Zoom?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    GeometryReader { room in
      let size = Zoom.fit(picture.size, in: room.size)
      PictureFace(picture: picture)
        .frame(width: size.width, height: size.height)
        .scaleEffect(zoom.scale)
        .offset(zoom.offset)
        .frame(width: room.size.width, height: room.size.height)
        .contentShape(Rectangle())
        .gesture(pinch(size, room.size))
        .gesture(drag(size, room.size), including: zoom.isZoomed ? .all : .subviews)
        .onTapGesture(count: 2) { point in
          let about = CGPoint(x: point.x - room.size.width / 2, y: point.y - room.size.height / 2)
          toggle(about: about, size, room.size)
        }
        .accessibilityElement()
        .accessibilityLabel(item.name)
        .accessibilityValue(zoom.isZoomed ? labels.zoomedIn : labels.zoomedOut)
        .accessibilityAddTraits(.isImage)
        .accessibilityAction(named: Text(verbatim: labels.zoom)) {
          toggle(about: .zero, size, room.size)
        }
        .accessibilityZoomAction { action in
          let by: CGFloat = action.direction == .zoomIn ? 1.5 : 1 / 1.5
          set(zoom.scaled(to: zoom.scale * by, about: .zero, picture: size, room: room.size))
        }
    }
    .clipped()
    .onChange(of: isShown) { if !isShown { zoom = Zoom() } }
  }

  private func toggle(about point: CGPoint, _ size: CGSize, _ room: CGSize) {
    withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) {
      set(
        zoom.isZoomed ? Zoom() : zoom.scaled(to: 2.5, about: point, picture: size, room: room))
    }
  }

  private func set(_ next: Zoom) {
    zoom = next
    if isZoomed != next.isZoomed { isZoomed = next.isZoomed }
  }

  private func pinch(_ size: CGSize, _ room: CGSize) -> some Gesture {
    MagnifyGesture()
      .onChanged { value in
        let from = start ?? zoom
        start = from
        let about = CGPoint(
          x: value.startLocation.x - room.width / 2, y: value.startLocation.y - room.height / 2)
        set(
          from.scaled(to: from.scale * value.magnification, about: about, picture: size, room: room)
        )
      }
      .onEnded { _ in start = nil }
  }

  private func drag(_ size: CGSize, _ room: CGSize) -> some Gesture {
    DragGesture()
      .onChanged { value in
        let from = start ?? zoom
        start = from
        set(from.moved(by: value.translation, picture: size, room: room))
      }
      .onEnded { _ in start = nil }
  }
}

private struct PlayerPage: View {
  let item: MediaItem
  let isShown: Bool
  @State private var playback = MediaPlayback()
  @Environment(\.drawsStill) private var isStill

  var body: some View {
    Group {
      if playback.hasFailed {
        FileToken(item.fallback, icon: item.icon)
      } else if let player = playback.player {
        VideoPlayer(player: player)
      } else if isStill {
        PlayDisc(size: 64)
      } else {
        ProgressView()
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(item.name)
    .task(id: isShown) {
      guard isShown else { return playback.pause() }
      await playback.open(item.url, mimeType: item.mimeType)
    }
    .onDisappear { playback.close() }
  }
}
