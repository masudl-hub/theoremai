import SwiftUI

/// Where the time of a turn went: one bar cut into shares, and what each share is.
public struct ShareChart: View {
  private let title: String
  private let value: String?
  private let note: String?
  private let rows: [ChartRow]
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  /// A row's `detail` is the words beside its name, such as its time and its percentage.
  public init(title: String, value: String? = nil, note: String? = nil, rows: [ChartRow]) {
    self.title = title
    self.value = value
    self.note = note
    self.rows = rows
  }

  public var body: some View {
    ChartCard(title: title, value: value, note: note) {
      VStack(alignment: .leading, spacing: theme.space(3)) {
        WeightedRow(gap: 2) {
          ForEach(rows.filter { $0.isDrawn && $0.length > 0 }) { row in
            Rectangle()
              .fill(theme.charts.style(row, or: .clear, in: scheme))
              .layoutValue(key: WeightKey.self, value: row.length)
          }
        }
        .frame(height: 12)
        .clipShape(RoundedRectangle(cornerRadius: 4, style: .circular))
        .accessibilityHidden(true)
        ChartKey(
          entries: rows.filter { $0.length > 0 }.map { row in
            ChartKey.Entry(
              id: row.id, name: row.name, value: row.detail,
              style: theme.charts.style(row, or: .clear, in: scheme))
          }, isColumn: true)
      }
    }
  }
}

private struct WeightKey: LayoutValueKey {
  static let defaultValue = 1.0
}

private struct WeightedRow: Layout {
  let gap: CGFloat

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    proposal.replacingUnspecifiedDimensions(by: CGSize(width: 200, height: 12))
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    let total = subviews.reduce(0) { $0 + $1[WeightKey.self] }
    guard total > 0 else { return }
    let room = bounds.width - gap * CGFloat(max(0, subviews.count - 1))
    var x = bounds.minX
    for view in subviews {
      let width = max(0, room * CGFloat(view[WeightKey.self] / total))
      view.place(
        at: CGPoint(x: x, y: bounds.minY),
        proposal: ProposedViewSize(width: width, height: bounds.height))
      x += width + gap
    }
  }
}

/// One column of a chart: the parts it is stacked from, lowest first.
public struct ChartColumn: Identifiable, Sendable, Hashable {
  public let id: String
  public var name: String
  /// One value for each of the chart's parts, in the same order.
  public var values: [Double]
  /// The tip's first line. Nil takes the name under the column.
  public var title: String?
  public var detail: String?
  /// What the tip says in place of a line for each part.
  public var summary: String?

  public init(
    id: String, name: String, values: [Double], title: String? = nil, detail: String? = nil,
    summary: String? = nil
  ) {
    self.id = id
    self.name = name
    self.values = values
    self.title = title
    self.detail = detail
    self.summary = summary
  }

  /// What the tip and VoiceOver say under the title.
  func lines(_ parts: [ChartPart], _ format: (Double) -> String) -> [String] {
    let each = zip(parts, lengths).filter { $0.1 > 0 }.map { "\($0.name)  \(format($1))" }
    return [detail].compactMap { $0 } + (summary.map { [$0] } ?? each)
  }

  var lengths: [Double] { values.map { $0.isFinite ? max(0, $0) : 0 } }
  var total: Double { lengths.reduce(0, +) }
}

/// What one layer of the columns is.
public struct ChartPart: Identifiable, Sendable, Hashable {
  public let id: String
  public var name: String
  public var fill: ChartFill
  /// The layer's number in the key, such as its sum.
  public var value: String?

  public init(id: String, name: String, fill: ChartFill, value: String? = nil) {
    self.id = id
    self.name = name
    self.fill = fill
    self.value = value
  }
}

/// Stacked columns, such as the tokens of each call. Many columns scroll sideways.
public struct ColumnChart: View {
  private let title: String
  private let value: String?
  private let note: String?
  private let parts: [ChartPart]
  private let columns: [ChartColumn]
  private let format: (Double) -> String
  private let onSelect: ((ChartColumn) -> Void)?
  @Environment(\.theoremTheme) private var theme

  public init(
    title: String, value: String? = nil, note: String? = nil, parts: [ChartPart],
    columns: [ChartColumn], format: @escaping (Double) -> String,
    onSelect: ((ChartColumn) -> Void)? = nil
  ) {
    self.title = title
    self.value = value
    self.note = note
    self.parts = parts
    self.columns = columns
    self.format = format
    self.onSelect = onSelect
  }

  public var body: some View {
    let top = columns.map(\.total).max() ?? 0
    ChartCard(title: title, value: value, note: note) {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ViewThatFits(in: .horizontal) {
          row(top: top, spreads: true)
          Scroller(axes: .horizontal) { row(top: top, spreads: false) }
        }
        ChartKey(entries: entries)
      }
    }
  }

  @Environment(\.colorScheme) private var scheme

  private var entries: [ChartKey.Entry] {
    parts.map {
      ChartKey.Entry(
        id: $0.id, name: $0.name, value: $0.value,
        style: theme.charts.style($0.fill, in: scheme))
    }
  }

  private func row(top: Double, spreads: Bool) -> some View {
    LazyOrPlainRow(isLazy: !spreads) {
      ForEach(columns) { column in
        ColumnBar(
          column: column, parts: parts, top: top, format: format, spreads: spreads,
          onSelect: onSelect)
      }
    }
  }
}

private struct LazyOrPlainRow<Content: View>: View {
  let isLazy: Bool
  @ViewBuilder let content: Content

  var body: some View {
    if isLazy {
      LazyHStack(alignment: .bottom, spacing: 0) { content }.frame(height: 140)
    } else {
      HStack(alignment: .bottom, spacing: 0) { content }
    }
  }
}

private struct ColumnBar: View {
  let column: ChartColumn
  let parts: [ChartPart]
  let top: Double
  let format: (Double) -> String
  let spreads: Bool
  let onSelect: ((ChartColumn) -> Void)?
  @State private var isOpen = false
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  private static let height = 120.0

  var body: some View {
    Button {
      if let onSelect { onSelect(column) } else { isOpen = true }
    } label: {
      VStack(spacing: theme.space(1)) {
        stack.frame(maxWidth: 24, maxHeight: Self.height, alignment: .bottom)
          .frame(height: Self.height, alignment: .bottom)
        Text(verbatim: column.name)
          .typeStyle(theme.type.tick, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(1)
          .frame(maxWidth: 40)
      }
      .padding(.horizontal, 3)
      .frame(minWidth: Self.narrowest, maxWidth: spreads ? .infinity : nil)
    }
    .buttonStyle(PressableRowStyle())
    .popover(isPresented: $isOpen) { ChartTip(title: title, lines: lines) }
    .help(([title] + lines).joined(separator: "\n"))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(title)
    .accessibilityValue(lines.joined(separator: ", "))
    .accessibilityAddTraits(.isButton)
  }

  private static var narrowest: CGFloat {
    #if os(iOS)
      44
    #else
      22
    #endif
  }

  private var title: String { column.title ?? column.name }
  private var lines: [String] { column.lines(parts, format) }

  private var stack: some View {
    let shown = zip(parts, column.lengths).filter { $0.1 > 0 }
    let gaps = 2.0 * Double(max(0, shown.count - 1))
    let room = Self.height * column.total / max(top, .leastNonzeroMagnitude) - gaps
    return VStack(spacing: 2) {
      ForEach(shown.reversed(), id: \.0.id) { part, value in
        Rectangle()
          .fill(theme.charts.style(part.fill, in: scheme))
          .frame(height: CGFloat(max(1, room * value / max(column.total, .leastNonzeroMagnitude))))
      }
    }
    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4, style: .circular))
  }
}
