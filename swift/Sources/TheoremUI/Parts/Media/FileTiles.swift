import SwiftUI

/// A file by its name, in a small pill.
public struct FileToken: View {
  private let name: String
  private let detail: String?
  private let icon: TheoremIcon?
  private let removeLabel: String
  private let onRemove: (() -> Void)?
  @Environment(\.theoremTheme) private var theme

  /// `detail` is more about the file, such as its type, for VoiceOver and a pointer.
  public init(
    _ name: String, detail: String? = nil, icon: TheoremIcon? = nil, removeLabel: String = "",
    onRemove: (() -> Void)? = nil
  ) {
    self.name = name
    self.detail = detail
    self.icon = icon
    self.removeLabel = removeLabel
    self.onRemove = onRemove
  }

  public var body: some View {
    HStack(spacing: theme.space(1.5)) {
      if let icon {
        IconView(icon, size: 14)
          .foregroundStyle(theme.colors.iconSecondary)
          .accessibilityHidden(true)
      }
      Text(verbatim: name)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.text)
        .lineLimit(1)
        .truncationMode(.middle)
        .accessibilityHint(detail ?? "")
      if let onRemove {
        IconButton(.close, label: removeLabel, size: 10, action: onRemove)
      }
    }
    .padding(.leading, theme.space(2.5))
    .padding(.trailing, onRemove == nil ? theme.space(2.5) : theme.space(1))
    .padding(.vertical, onRemove == nil ? theme.space(1) : 2)
    .background(theme.colors.neutral, in: Capsule(style: .circular))
    .help(detail ?? name)
  }
}

/// A file as a square with its picture or its icon, and its name under it.
public struct FileTile: View {
  private let name: String
  private let label: String
  private let mimeType: String?
  private let url: URL?
  private let removeLabel: String
  private let onRemove: (() -> Void)?
  private let onOpen: (() -> Void)?
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  /// `url` is the picture to show, for a file that is one. `label` is the type and size of the file.
  public init(
    name: String, label: String, mimeType: String? = nil, url: URL? = nil,
    removeLabel: String = "", onRemove: (() -> Void)? = nil, onOpen: (() -> Void)? = nil
  ) {
    self.name = name
    self.label = label
    self.mimeType = mimeType
    self.url = url
    self.removeLabel = removeLabel
    self.onRemove = onRemove
    self.onOpen = onOpen
  }

  public var body: some View {
    VStack(spacing: theme.space(1)) {
      face
        .overlay(alignment: .topTrailing) {
          if let onRemove {
            Button(action: onRemove) {
              IconView(.close, size: 9)
                .foregroundStyle(.white)
                .frame(width: 20, height: 20)
                .background(.black.opacity(0.6), in: Circle())
                .touchTarget(20)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(removeLabel)
            .padding(theme.space(1))
          }
        }
      Text(verbatim: name)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .lineLimit(1)
        .truncationMode(.middle)
        .accessibilityHidden(true)
    }
    .frame(width: 72 * min(max(growth, 1), 1.6))
  }

  @ViewBuilder private var face: some View {
    if let onOpen {
      Button(action: onOpen) { square }
        .buttonStyle(PressableRowStyle())
        .accessibilityLabel(name)
        .accessibilityValue(label)
    } else {
      square
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
        .accessibilityValue(label)
        .help(label)
    }
  }

  private var square: some View {
    let item = MediaItem(
      id: name, kind: isVideo ? .video : .image, url: url, mimeType: mimeType, name: name,
      label: label, fallback: name)
    return MediaReader(item: item) { state in
      Rectangle().fill(theme.colors.neutral)
        .overlay {
          if case .loaded(let picture) = state {
            PictureFace(picture: picture).aspectRatio(picture.ratio, contentMode: .fill)
              .overlay { if isVideo { PlayDisc(size: 28) } }
          } else {
            IconView(.file(ofType: mimeType), size: 24).foregroundStyle(theme.colors.iconSecondary)
          }
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(shape)
        .overlay(shape.strokeBorder(theme.colors.border))
    }
  }

  private var isVideo: Bool { mimeType?.lowercased().hasPrefix("video/") ?? false }
  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
  }
}
