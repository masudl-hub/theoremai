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

  public init(
    id: String, name: String, value: Double, fill: ChartFill? = nil, color: ThemeColor? = nil,
    detail: String? = nil
  ) {
    self.id = id
    self.name = name
    self.value = value
    self.fill = fill
    self.color = color
    self.detail = detail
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
public struct ChartCard<Content: View>: View {
  private let title: String
  private let detail: String?
  private let value: String?
  private let note: String?
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  /// `value` is the number the chart is about, and `note` says what it is.
  public init(
    title: String, detail: String? = nil, value: String? = nil, note: String? = nil,
    @ViewBuilder content: () -> Content
  ) {
    self.title = title
    self.detail = detail
    self.value = value
    self.note = note
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) {
      VStack(alignment: .leading, spacing: theme.space(1)) {
        Text(verbatim: title)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .accessibilityAddTraits(.isHeader)
        if let detail {
          Text(verbatim: detail)
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
            .lineLimit(2)
        }
        if let value {
          HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
            Text(verbatim: value)
              .typeStyle(theme.type.figure, tabular: true)
              .foregroundStyle(theme.charts.clear)
              .lineLimit(1)
              .minimumScaleFactor(0.5)
              .layoutPriority(1)
            if let note {
              Text(verbatim: note)
                .typeStyle(theme.type.supporting)
                .foregroundStyle(theme.colors.textSecondary)
                .lineLimit(2)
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

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: theme.radius.page) }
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

  var body: some View {
    RoundedRectangle(cornerRadius: 2).fill(style).frame(width: 10, height: 10)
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
    HStack(spacing: theme.space(1.5)) {
      ChartSwatch(style: entry.style)
      Text(verbatim: entry.name)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .lineLimit(1)
      if let value = entry.value {
        if isWide { Spacer(minLength: theme.space(2)) }
        Text(verbatim: value)
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.text)
          .lineLimit(1)
          .layoutPriority(1)
      }
    }
    .opacity(entry.isQuiet ? 0.4 : 1)
    .accessibilityElement(children: .combine)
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
