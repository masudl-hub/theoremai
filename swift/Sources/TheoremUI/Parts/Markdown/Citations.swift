import SwiftUI

/// A page or a file that a reply names as its source.
public struct CitationItem: Identifiable, Sendable, Hashable {
  public let id: String
  public var title: String
  public var url: URL?
  /// The site's host name, from which `TheoremIcons.citation` finds its small picture.
  public var site: String?

  public init(id: String, title: String, url: URL? = nil, site: String? = nil) {
    self.id = id
    self.title = title
    self.url = url
    self.site = site
  }
}

/// One source as a chip: its icon and title. It opens the source where it has an address.
public struct CitationChip: View {
  private let item: CitationItem
  private let label: String
  @Environment(\.linkSchemes) private var linkSchemes

  /// `label` is what VoiceOver says, such as the source's number and title.
  public init(_ item: CitationItem, label: String) {
    self.item = item
    self.label = label
  }

  public var body: some View {
    if let url = item.url, linkSchemes.opens(url) {
      Link(destination: url) { CitationFace(item: item) }
        .buttonStyle(PressableRowStyle())
        .accessibilityLabel(label)
    } else {
      CitationFace(item: item)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
    }
  }
}

private struct CitationFace: View {
  let item: CitationItem
  @TypeGrowth(relativeTo: .footnote) private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.theoremIcons) private var icons

  var body: some View {
    AtMost(width: theme.type.supporting.size * growth * 15) {
      HStack(spacing: theme.space(1)) {
        if let icon { CitationIcon(url: icon) }
        Text(verbatim: item.title)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(1)
      }
      .padding(.leading, theme.space(icon == nil ? 2 : 1))
      .padding(.trailing, theme.space(2))
      .padding(.vertical, theme.space(0.5))
      .frame(minHeight: 24)
      .background(theme.colors.surface, in: shape)
      .overlay(shape.strokeBorder(theme.colors.border))
    }
    .touchTarget(24)
  }

  private var icon: URL? { item.site.flatMap { icons.citation?($0) } }

  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
  }
}

/// A site's small picture, in the room it takes whether or not it loads.
struct CitationIcon: View {
  let url: URL

  var body: some View {
    MediaReader(url: url) { state in
      if case .loaded(let picture) = state {
        PictureFace(picture: picture).scaledToFit().clipShape(
          RoundedRectangle(cornerRadius: 3, style: .circular))
      } else {
        Color.clear
      }
    }
    .frame(width: 16, height: 16)
    .accessibilityHidden(true)
  }
}

/// The sources of a reply on one line. Those that do not fit are in a menu at its end.
public struct CitationRow: View {
  private let items: [CitationItem]
  private let label: String
  private let itemLabel: (_ number: Int, _ title: String) -> String
  private let moreLabel: (_ count: Int) -> String
  @Environment(\.theoremTheme) private var theme
  @Environment(\.openURL) private var openURL
  @Environment(\.linkSchemes) private var linkSchemes
  @Environment(\.drawsStill) private var isStill

  public init(
    _ items: [CitationItem], label: String,
    itemLabel: @escaping (_ number: Int, _ title: String) -> String,
    moreLabel: @escaping (_ count: Int) -> String
  ) {
    self.items = items
    self.label = label
    self.itemLabel = itemLabel
    self.moreLabel = moreLabel
  }

  /// No reading column has room for more on one line, and each more is a line to measure.
  private static let most = 12

  public var body: some View {
    if !items.isEmpty {
      ViewThatFits(in: .horizontal) {
        ForEach((1...min(items.count, Self.most)).reversed(), id: \.self) { row(showing: $0) }
        row(showing: 0)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .contain)
      .accessibilityLabel(label)
    }
  }

  private func row(showing count: Int) -> some View {
    HStack(spacing: theme.space(1)) {
      ForEach(Array(items.prefix(count).enumerated()), id: \.element.id) { index, item in
        CitationChip(item, label: itemLabel(index + 1, item.title))
      }
      if count < items.count { more(Array(items.dropFirst(count))) }
    }
  }

  @ViewBuilder private func more(_ hidden: [CitationItem]) -> some View {
    let title = moreLabel(hidden.count)
    let face = CitationFace(
      item: CitationItem(id: "more", title: title, site: hidden.compactMap(\.site).first))
    if isStill {
      face
    } else {
      Menu {
        ForEach(hidden) { item in
          Button(item.title) {
            if let url = item.url, linkSchemes.opens(url) { openURL(url) }
          }
          .disabled(item.url.map(linkSchemes.opens) != true)
        }
      } label: {
        face
      }
      .menuStyle(.button)
      .buttonStyle(PressableRowStyle())
      .menuIndicator(.hidden)
      .accessibilityLabel(title)
    }
  }
}
