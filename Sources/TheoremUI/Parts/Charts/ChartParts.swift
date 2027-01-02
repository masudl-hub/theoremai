import SwiftUI

/// One bar, ring or legend row: what it is called, how much, and how it is filled.
public struct ChartRow: Identifiable, Sendable, Hashable {
  public let id: String
  public var name: String
  public var value: Double
  /// Nil takes the chart's own order of fills.
  public var fill: ChartFill?
  /// A colour of its own, in place of the fill.
  public var color: ThemeColor?
  /// More about the row, shown when it is touched or pointed at.
  public var detail: String?
  /// False for a part too thin to see in a bar that parts share: only the key has it.
  public var isDrawn: Bool

  public init(
    id: String, name: String, value: Double, fill: ChartFill? = nil, color: ThemeColor? = nil,
    detail: String? = nil, isDrawn: Bool = true
  ) {
    self.id = id
    self.name = name
    self.value = value
    self.fill = fill
    self.color = color
    self.detail = detail
    self.isDrawn = isDrawn
  }

  /// The value as a length: never negative, and never without an end.
  var length: Double { value.isFinite ? max(0, value) : 0 }
}

extension ChartColors {
  func style(_ row: ChartRow, or fill: ChartFill, in scheme: ColorScheme) -> AnyShapeStyle {
    if let color = row.color { return AnyShapeStyle(color.color(in: scheme)) }
    return style(row.fill ?? fill, in: scheme)
  }
}

/// The frame of a chart: its title and headline number, over the chart.
public struct ChartCard<Aside: View, Content: View>: View {
  private let title: String
  private let detail: String?
  private let value: String?
  private let note: String?
  private let aside: Aside
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  /// `value` is the number the chart is about, and `note` says what it is. `aside` stands beside
  /// the title, such as a button that changes the chart.
  public init(
    title: String, detail: String? = nil, value: String? = nil, note: String? = nil,
    @ViewBuilder aside: () -> Aside, @ViewBuilder content: () -> Content
  ) {
    self.title = title
    self.detail = detail
    self.value = value
    self.note = note
    self.aside = aside()
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) {
      VStack(alignment: .leading, spacing: theme.space(1)) {
        HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
          Text(verbatim: title)
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
            .accessibilityAddTraits(.isHeader)
            .frame(maxWidth: .infinity, alignment: .leading)
          aside
        }
        if let detail {
          Text(verbatim: detail)
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
            .lineLimit(2)
        }
        if let value {
          ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
              figure(value).lineLimit(1)
              noteText?.lineLimit(1)
            }
            VStack(alignment: .leading, spacing: 0) {
              figure(value).fixedSize(horizontal: false, vertical: true)
              noteText
            }
          }
          .accessibilityElement(children: .combine)
        }
      }
      .fixedSize(horizontal: false, vertical: true)
      content
    }
    .padding(theme.space(4))
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.colors.card, in: shape)
    .overlay(shape.strokeBorder(theme.colors.border))
  }

  private func figure(_ value: String) -> some View {
    Text(verbatim: value)
      .typeStyle(theme.type.figure, tabular: true)
      .foregroundStyle(theme.charts.clear)
  }

  private var noteText: (some View)? {
    note.map {
      Text(verbatim: $0)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
    }
  }

  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.page, style: .circular)
  }
}

extension ChartCard where Aside == EmptyView {
  public init(
    title: String, detail: String? = nil, value: String? = nil, note: String? = nil,
    @ViewBuilder content: () -> Content
  ) {
    self.init(
      title: title, detail: detail, value: value, note: note, aside: { EmptyView() },
      content: content)
  }
}

/// Charts beside one another where they fit, and under one another where they do not.
public struct ChartGrid<Content: View>: View {
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  public init(@ViewBuilder content: () -> Content) {
    self.content = content()
  }

  public var body: some View {
    LazyVGrid(
      columns: [GridItem(.adaptive(minimum: 260), spacing: theme.space(3), alignment: .top)],
      spacing: theme.space(3)
    ) { content }
  }
}

/// The square that names a fill.
struct ChartSwatch: View {
  let style: AnyShapeStyle
  @TypeGrowth(relativeTo: .footnote) private var growth: CGFloat

  var body: some View {
    RoundedRectangle(cornerRadius: 2, style: .circular).fill(style).frame(width: 10, height: 10)
      // Keeps to the middle of the capitals as they grow.
      .alignmentGuide(.firstTextBaseline) { [growth] in $0[.bottom] + 4.5 * (growth - 1) }
      .accessibilityHidden(true)
  }
}

/// Which fill is what: each with its name and, where there is one, its number.
struct ChartKey: View {
  struct Entry: Identifiable {
    let id: String
    let name: String
    var value: String?
    let style: AnyShapeStyle
    var isQuiet = false
  }

  let entries: [Entry]
  var isColumn = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if isColumn {
      VStack(alignment: .leading, spacing: theme.space(1)) {
        ForEach(entries) { row($0, isWide: true) }
      }
    } else {
      FlowLayout(gap: theme.space(3), lineGap: theme.space(1)) {
        ForEach(entries) { row($0, isWide: false) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private func row(_ entry: Entry, isWide: Bool) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: theme.space(1.5)) {
      ChartSwatch(style: entry.style)
      if isWide {
        ViewThatFits(in: .horizontal) {
          HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
            name(entry).lineLimit(1)
            Spacer(minLength: 0)
            value(entry)
          }
          VStack(alignment: .leading, spacing: 0) {
            name(entry)
            value(entry)
          }
        }
      } else {
        name(entry).lineLimit(1)
        value(entry).layoutPriority(1)
      }
    }
    .opacity(entry.isQuiet ? 0.4 : 1)
    .accessibilityElement(children: .combine)
  }

  private func name(_ entry: Entry) -> some View {
    Text(verbatim: entry.name)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
  }

  @ViewBuilder private func value(_ entry: Entry) -> some View {
    if let value = entry.value {
      Text(verbatim: value)
        .typeStyle(theme.type.supporting, tabular: true)
        .foregroundStyle(theme.colors.text)
        .lineLimit(1)
    }
  }
}

/// More about one mark, on the platform's own popover.
struct ChartTip: View {
  let title: String
  let lines: [String]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: title).typeStyle(theme.type.label).foregroundStyle(theme.colors.text)
      ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
        Text(verbatim: line)
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
    .padding(.horizontal, theme.space(3))
    .padding(.vertical, theme.space(2))
    .frame(maxWidth: 280)
    .presentationCompactAdaptation(.popover)
  }
}

/// A row that a finger can press: as tall as a fingertip on a phone, and close-set on a Mac.
enum ChartMetrics {
  static func rowHeight(isPressed: Bool) -> CGFloat {
    #if os(iOS)
      isPressed ? 44 : 26
    #else
      22
    #endif
  }
}
