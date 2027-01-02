import SwiftUI

#if os(macOS)
  import AppKit
#endif

/// The words of a side panel.
public struct SidePanelLabels: Sendable, Hashable {
  public var name: String
  public var show: String
  public var hide: String
  public var resize: String

  public init(name: String, show: String, hide: String, resize: String) {
    self.name = name
    self.show = show
    self.hide = hide
    self.resize = resize
  }
}

/// Two views side by side, with an edge between them that can be dragged.
struct SplitPair<Main: View, Side: View>: View {
  let edge: HorizontalEdge
  let room: CGFloat
  let isOpen: Bool
  let label: String
  /// The side's share of the room, before and after it is dragged.
  let share: CGFloat
  let least: CGFloat
  let most: CGFloat
  @Binding var width: CGFloat?
  @ViewBuilder let main: Main
  @ViewBuilder let side: Side
  @State private var start: CGFloat?
  @Environment(\.layoutDirection) private var direction
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    HStack(spacing: 0) {
      if edge == .leading { panel }
      main.frame(maxWidth: .infinity, maxHeight: .infinity)
      if edge == .trailing { panel }
    }
    .animation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion), value: isOpen)
  }

  static func held(_ width: CGFloat, room: CGFloat, least: CGFloat, most: CGFloat) -> CGFloat {
    min(max(width, least), max(least, room * most))
  }

  private var shown: CGFloat {
    Self.held(width ?? room * share, room: room, least: least, most: most)
  }

  @ViewBuilder private var panel: some View {
    if isOpen {
      side
        .frame(width: shown)
        .overlay(alignment: edge == .trailing ? .leading : .trailing) { handle }
        .transition(.move(edge: edge == .leading ? .leading : .trailing).combined(with: .opacity))
    }
  }

  private var handle: some View {
    ZStack {
      Color.clear.frame(width: 12).contentShape(Rectangle())
      Capsule(style: .circular)
        .fill(theme.colors.borderStrong)
        .frame(width: 4, height: 32)
        .opacity(start == nil ? 0.5 : 1)
        .touchTarget(12)
    }
    .gesture(
      DragGesture(minimumDistance: 1, coordinateSpace: .global)
        .onChanged { drag in
          let from = start ?? shown
          start = from
          let isMirrored = direction == .rightToLeft
          let out =
            (edge == .trailing) != isMirrored ? -drag.translation.width : drag.translation.width
          width = Self.held(from + out, room: room, least: least, most: most)
        }
        .onEnded { _ in start = nil }
    )
    .offset(x: edge == .trailing ? -6 : 6)
    #if os(macOS)
      .onHover { if $0 { NSCursor.resizeLeftRight.push() } else { NSCursor.pop() } }
    #endif
    .accessibilityElement()
    .accessibilityLabel(label)
    .accessibilityValue(
      Formats.percent(Double(shown / max(room, 1)))
    )
    .accessibilityAdjustableAction { way in
      let by: CGFloat = way == .increment ? 40 : -40
      width = Self.held(shown + by, room: room, least: least, most: most)
    }
  }
}

/// Content with a panel beside it. In a narrow place, such as a phone, the panel is a sheet.
public struct SidePanel<Content: View, Panel: View>: View {
  /// From this width on, the panel stands beside the content.
  public static var wideWidth: CGFloat { 560 }

  @Binding private var isOpen: Bool
  @Binding private var width: CGFloat?
  private let edge: HorizontalEdge
  private let labels: SidePanelLabels
  private let content: Content
  private let panel: () -> Panel
  @Environment(\.theoremTheme) private var theme

  /// `width` is what the person dragged the panel to, or nil for a third of the room.
  public init(
    isOpen: Binding<Bool>, width: Binding<CGFloat?>, edge: HorizontalEdge = .trailing,
    labels: SidePanelLabels, @ViewBuilder content: () -> Content,
    @ViewBuilder panel: @escaping () -> Panel
  ) {
    _isOpen = isOpen
    _width = width
    self.edge = edge
    self.labels = labels
    self.content = content()
    self.panel = panel
  }

  public var body: some View {
    GeometryReader { room in
      let isWide = room.size.width >= Self.wideWidth
      SplitPair(
        edge: edge, room: room.size.width, isOpen: isOpen && isWide, label: labels.resize,
        share: 0.33, least: 280, most: 0.5, width: $width
      ) {
        content
      } side: {
        PanelCard(
          edges: edge == .trailing ? [.top, .bottom, .trailing] : [.top, .bottom, .leading]
        ) {
          panel()
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(labels.name)
      }
      .sheet(isPresented: sheet(isWide)) {
        panel()
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
          .background(theme.colors.card)
          .theoremTheme(theme)
          .presentationDetents([.medium, .large])
          .presentationDragIndicator(.visible)
          .accessibilityLabel(labels.name)
      }
    }
  }

  private func sheet(_ isWide: Bool) -> Binding<Bool> {
    Binding {
      isOpen && !isWide
    } set: {
      if !$0, !isWide { isOpen = false }
    }
  }
}

/// Shows or hides a side panel.
public struct SidePanelToggle: View {
  @Binding private var isOpen: Bool
  private let labels: SidePanelLabels

  public init(isOpen: Binding<Bool>, labels: SidePanelLabels) {
    _isOpen = isOpen
    self.labels = labels
  }

  public var body: some View {
    IconButton(.sidePanel, label: isOpen ? labels.hide : labels.show) { isOpen.toggle() }
  }
}

/// The raised card that a panel, a pane and a console stand in.
public struct PanelCard<Content: View>: View {
  private let edges: Edge.Set
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  /// `edges` are the ones the card stands in from.
  public init(edges: Edge.Set = .all, @ViewBuilder content: () -> Content) {
    self.edges = edges
    self.content = content()
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius.page, style: .circular)
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      .background(theme.colors.card, in: shape)
      .clipShape(shape)
      .overlay(shape.strokeBorder(theme.colors.border))
      .padding(edges, theme.space(3))
  }
}

/// A raised card that fills its place, and tells its content whether two columns fit.
public struct RaisedPane<Content: View>: View {
  private let content: (Bool) -> Content

  public init(@ViewBuilder content: @escaping (_ isWide: Bool) -> Content) {
    self.content = content
  }

  public var body: some View {
    PanelCard {
      GeometryReader { room in
        content(room.size.width >= SidePanel<EmptyView, EmptyView>.wideWidth)
          .frame(width: room.size.width, height: room.size.height, alignment: .top)
      }
    }
  }
}

/// An overview, and the detail of what is picked in it: beside it where both fit, else in its place.
public struct PaneLayout<Lead: View, Overview: View, Detail: View>: View {
  private let isWide: Bool
  private let label: String
  private let detailLabel: String
  private let hasDetail: Bool
  private let lead: Lead
  private let overview: Overview
  private let detail: Detail
  @Environment(\.theoremTheme) private var theme

  public init(
    isWide: Bool, label: String, detailLabel: String, hasDetail: Bool,
    @ViewBuilder lead: () -> Lead = { EmptyView() }, @ViewBuilder overview: () -> Overview,
    @ViewBuilder detail: () -> Detail
  ) {
    self.isWide = isWide
    self.label = label
    self.detailLabel = detailLabel
    self.hasDetail = hasDetail
    self.lead = lead()
    self.overview = overview()
    self.detail = detail()
  }

  public var body: some View {
    if isWide {
      PairLayout(share: hasDetail ? 0.48 : 0) {
        scroller(label) {
          lead
          overview
        }
        if hasDetail {
          scroller(detailLabel) { detail }
            .frame(maxHeight: .infinity, alignment: .top)
            .overlay(alignment: .leading) { Rectangle().fill(theme.colors.border).frame(width: 1) }
        }
      }
    } else {
      scroller(hasDetail ? detailLabel : label) {
        lead
        if hasDetail { detail } else { overview }
      }
    }
  }

  private func scroller(_ label: String, @ViewBuilder content: () -> some View) -> some View {
    Scroller {
      VStack(alignment: .leading, spacing: 0, content: content)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label)
  }
}

/// Two views in a row, the second with a share of the width.
struct PairLayout: Layout {
  let share: CGFloat

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let width = proposal.width ?? 600
    let heights = subviews.enumerated().map { index, view in
      view.sizeThatFits(ProposedViewSize(width: part(index, of: width), height: proposal.height))
        .height
    }
    return CGSize(width: width, height: proposal.height ?? heights.max() ?? 0)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    var x = bounds.minX
    for (index, view) in subviews.enumerated() {
      let width = part(index, of: bounds.width)
      view.place(
        at: CGPoint(x: x, y: bounds.minY),
        proposal: ProposedViewSize(width: width, height: bounds.height))
      x += width
    }
  }

  private func part(_ index: Int, of width: CGFloat) -> CGFloat {
    index == 0 ? width * (1 - share) : width * share
  }
}

/// One titled block of a pane's detail. `help` says what the title means.
public struct PanePanel<Content: View>: View {
  private let title: String
  private let help: String?
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  public init(title: String, help: String? = nil, @ViewBuilder content: () -> Content) {
    self.title = title
    self.help = help
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      Text(verbatim: title)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .accessibilityAddTraits(.isHeader)
        .accessibilityHint(help ?? "")
        .help(help ?? title)
      content
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(theme.space(3))
    .background(
      theme.colors.surface, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .circular))
  }
}
