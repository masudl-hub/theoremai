import SwiftUI

/// What stands in a picture's place while it is read.
public enum PicturePlaceholder: Sendable, Hashable {
  /// The item's own words.
  case words
  /// A soft block of the picture's shape, for one that is being made. VoiceOver says `label`.
  case shape(ratio: CGFloat, label: String)
}

/// One picture at its own shape, or a video's first frame. A tap opens it.
public struct PictureCard: View {
  private let item: MediaItem
  private let maxWidth: CGFloat?
  private let placeholder: PicturePlaceholder
  private let onOpen: () -> Void

  public init(
    _ item: MediaItem, maxWidth: CGFloat? = nil, placeholder: PicturePlaceholder = .words,
    onOpen: @escaping () -> Void
  ) {
    self.item = item
    self.maxWidth = maxWidth
    self.placeholder = placeholder
    self.onOpen = onOpen
  }

  public var body: some View {
    MediaReader(item: item) { state in
      switch state {
      case .loaded(let picture):
        PictureTile(item: item, picture: picture, onOpen: onOpen)
      case .failed where item.url != nil:
        FileToken(item.fallback, icon: item.icon)
      case .loading, .failed:
        switch placeholder {
        case .words: FileToken(item.fallback, icon: item.icon)
        case .shape(let ratio, let label): PicturePulse(ratio: ratio, label: label)
        }
      }
    }
    .frame(maxWidth: maxWidth, alignment: .leading)
  }
}

/// Pictures in up to two columns, each at its own shape. Until every shape is known, their names.
public struct PictureGroup: View {
  private let items: [MediaItem]
  private let alignment: HorizontalAlignment
  private let onOpen: (Int) -> Void
  @State private var read: [URL: PictureShape] = [:]
  @Environment(\.theoremTheme) private var theme
  @Environment(\.theoremPictureFetch) private var fetch

  /// `alignment` is `.trailing` for what the person sent. `onOpen` gets the item's index.
  public init(
    _ items: [MediaItem], alignment: HorizontalAlignment = .leading,
    onOpen: @escaping (Int) -> Void
  ) {
    self.items = items
    self.alignment = alignment
    self.onOpen = onOpen
  }

  public var body: some View {
    let shapes = items.map(shape)
    let shown = items.indices.filter { shapes[$0].picture != nil }
    let named = items.indices.filter { shapes[$0].picture == nil }
    VStack(alignment: alignment, spacing: theme.space(2)) {
      if shapes.contains(where: \.isReading) {
        names(Array(items.indices))
      } else {
        if !shown.isEmpty { wall(shown, shapes) }
        if !named.isEmpty { names(named) }
      }
    }
    .frame(maxWidth: .infinity, alignment: Alignment(horizontal: alignment, vertical: .center))
    .task(id: items.map(\.url)) { await readAll() }
  }

  private func names(_ indices: [Int]) -> some View {
    FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
      ForEach(indices, id: \.self) { FileToken(items[$0].fallback, icon: items[$0].icon) }
    }
  }

  private func wall(_ indices: [Int], _ shapes: [PictureShape]) -> some View {
    let ratios = indices.map { shapes[$0].picture?.ratio ?? 1 }
    let columns = Self.columns(ratios: ratios)
    return HStack(alignment: .top, spacing: theme.space(2)) {
      ForEach(Array(columns.enumerated()), id: \.offset) { _, column in
        VStack(alignment: alignment, spacing: theme.space(2)) {
          ForEach(column, id: \.self) { place in
            let index = indices[place]
            if let picture = shapes[index].picture {
              PictureTile(item: items[index], picture: picture) { onOpen(index) }
            }
          }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(
          maxWidth: columns.count > 1 ? .infinity : nil,
          alignment: Alignment(horizontal: alignment, vertical: .top))
      }
    }
  }

  private func shape(of item: MediaItem) -> PictureShape {
    guard let url = item.url else { return .none }
    if let known = read[url] { return known }
    return PictureCache.shared.picture(at: url).map(PictureShape.read) ?? .reading
  }

  private func readAll() async {
    for item in items {
      guard let url = item.url, read[url] == nil else { continue }
      do {
        read[url] = .read(try await PictureCache.shared.load(item, fetch: fetch))
      } catch {
        if Task.isCancelled { return }
        read[url] = PictureShape.none
      }
    }
  }

  /// Which pictures go in which column: each under the shorter one, the first where they are even.
  static func columns(ratios: [CGFloat]) -> [[Int]] {
    guard ratios.count > 1 else { return ratios.isEmpty ? [] : [[0]] }
    var columns: [[Int]] = [[], []]
    var heights: [CGFloat] = [0, 0]
    for (index, ratio) in ratios.enumerated() {
      let column = heights[1] < heights[0] ? 1 : 0
      columns[column].append(index)
      heights[column] += 1 / max(ratio, 0.01)
    }
    return columns
  }
}

/// How far a group has come with one picture.
private enum PictureShape {
  case reading, none
  case read(Picture)

  var isReading: Bool { if case .reading = self { true } else { false } }
  var picture: Picture? { if case .read(let picture) = self { picture } else { nil } }
}

extension Picture {
  /// Width over height, never so thin or flat that it cannot be drawn.
  var ratio: CGFloat {
    guard size.width > 0, size.height > 0 else { return 1 }
    return min(max(size.width / size.height, 0.05), 20)
  }
}

extension PictureCache {
  /// The item's picture, or the first frame of its video.
  func load(_ item: MediaItem, fetch: PictureFetch) async throws -> Picture {
    guard let url = item.url else { throw URLError(.badURL) }
    switch item.kind {
    case .image: return try await load(url, fetch: fetch)
    case .audio: throw URLError(.cannotDecodeContentData)
    case .video:
      if let poster = picture(at: url) { return poster }
      let poster = try await Picture.poster(of: url, mimeType: item.mimeType)
      keep(poster, at: url)
      return poster
    }
  }
}

/// Loads what an item shows, and draws what `content` makes of it.
struct MediaReader<Content: View>: View {
  let item: MediaItem
  @ViewBuilder let content: (PictureState) -> Content
  @State private var loaded: (url: URL, picture: Picture)?
  @State private var failed: URL?
  @Environment(\.theoremPictureFetch) private var fetch

  var body: some View {
    content(state).task(id: item.url) {
      guard let url = item.url, loaded?.url != url else { return }
      do {
        loaded = (url, try await PictureCache.shared.load(item, fetch: fetch))
        failed = nil
      } catch {
        if !Task.isCancelled { failed = url }
      }
    }
  }

  private var state: PictureState {
    guard let url = item.url else { return .failed }
    if let loaded, loaded.url == url { return .loaded(loaded.picture) }
    if let picture = PictureCache.shared.picture(at: url) { return .loaded(picture) }
    return failed == url ? .failed : .loading
  }
}

extension MediaReader {
  /// Loads the picture at `url`.
  init(url: URL?, @ViewBuilder content: @escaping (PictureState) -> Content) {
    self.init(
      item: MediaItem(id: "", url: url, name: "", label: "", fallback: ""), content: content)
  }
}

/// A picture that has been read, in its frame, no wider than its own pixels.
struct PictureTile: View {
  let item: MediaItem
  let picture: Picture
  let onOpen: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Button(action: onOpen) {
      PictureFace(picture: picture)
        .aspectRatio(picture.ratio, contentMode: .fit)
        .overlay { if item.kind == .video { PlayDisc() } }
        .clipShape(shape)
        .overlay(shape.strokeBorder(theme.colors.border))
        .frame(maxWidth: max(picture.size.width, 44) + 2)
        .frame(minWidth: 44, minHeight: 44)
    }
    .buttonStyle(PressableRowStyle())
    .accessibilityLabel(item.name.isEmpty ? item.label : item.name)
    .accessibilityHint(item.name.isEmpty || item.name == item.label ? "" : item.label)
    .accessibilityAddTraits(.isImage)
  }

  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
  }
}

/// The mark on a video that is not playing.
struct PlayDisc: View {
  var size: CGFloat = 44

  var body: some View {
    IconView(.play, size: size * 0.4)
      .foregroundStyle(.white)
      .frame(width: size, height: size)
      .background(.black.opacity(0.55), in: Circle())
      .accessibilityHidden(true)
  }
}

/// A soft block that breathes where a picture is being made.
struct PicturePulse: View {
  let ratio: CGFloat
  let label: String
  @State private var isFaint = false
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
      .fill(theme.colors.skeleton)
      .aspectRatio(ratio.isFinite ? min(max(ratio, 0.05), 20) : 1, contentMode: .fit)
      .opacity(isFaint ? 0.4 : 1)
      .onAppear {
        guard !reducesMotion else { return }
        withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) {
          isFaint = true
        }
      }
      .accessibilityElement()
      .accessibilityLabel(label)
      .accessibilityAddTraits(.updatesFrequently)
  }
}
