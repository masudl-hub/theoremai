import SwiftUI

/// Bars in the order given, each with its name before it and its value after it.
public struct RankedBars: View {
  private let rows: [ChartRow]
  private let limit: Double?
  private let format: (Double) -> String
  private let onSelect: ((ChartRow) -> Void)?
  @Environment(\.theoremTheme) private var theme

  /// `max` is what a full bar stands for. Without it, that is the largest value.
  public init(
    _ rows: [ChartRow], max: Double? = nil, format: @escaping (Double) -> String,
    onSelect: ((ChartRow) -> Void)? = nil
  ) {
    self.rows = rows
    self.limit = max
    self.format = format
    self.onSelect = onSelect
  }

  public var body: some View {
    // Every bar starts at zero. One below it runs the other way, as on the web.
    let values = rows.map(\.value).filter(\.isFinite)
    let low = min(0, values.min() ?? 0)
    let top = max(limit ?? values.max() ?? 0, 0)
    let width = max(top - low, .leastNonzeroMagnitude)
    let valueSize = rows.map { format($0.value).count }.max() ?? 0
    LazyVStack(spacing: 0) {
      ForEach(rows) { row in
        RankedBar(
          row: row, span: span(of: row.value, from: low, to: top, over: width),
          value: format(row.value),
          valueLetters: min(valueSize, 12), onSelect: onSelect)
      }
    }
  }

  /// Where a bar starts and ends, as parts of the width.
  func span(
    of value: Double, from low: Double, to top: Double, over width: Double
  ) -> ClosedRange<Double> {
    let end = value.isFinite ? min(value, top) : 0
    return (min(0, end) - low) / width...(max(0, end) - low) / width
  }
}

private struct RankedBar: View {
  let row: ChartRow
  let span: ClosedRange<Double>
  let value: String
  let valueLetters: Int
  let onSelect: ((ChartRow) -> Void)?
  @State private var isOpen = false
  @TypeGrowth(relativeTo: .caption2) private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    if let onSelect {
      Button {
        onSelect(row)
      } label: {
        face
      }.buttonStyle(PressableRowStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.name)
        .accessibilityValue(spoken)
        .accessibilityAddTraits(.isButton)
    } else if row.detail != nil {
      Button {
        isOpen = true
      } label: {
        face
      }.buttonStyle(PressableRowStyle())
        .popover(isPresented: $isOpen) {
          ChartTip(title: row.name, lines: [value] + (row.detail.map { [$0] } ?? []))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.name)
        .accessibilityValue(spoken)
    } else {
      face
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.name)
        .accessibilityValue(spoken)
    }
  }

  private var spoken: Text {
    Text(verbatim: [value, row.detail].compactMap { $0 }.joined(separator: ", "))
  }

  private var face: some View {
    HStack(spacing: theme.space(2)) {
      Text(verbatim: row.name)
        .typeStyle(theme.type.tick)
        .foregroundStyle(theme.colors.textSecondary)
        .lineLimit(1)
        .frame(width: 104 * min(growth, 1.6), alignment: .leading)
      BarTrack(span: span) {
        RoundedRectangle(cornerRadius: 4, style: .circular)
          .fill(theme.charts.style(row, or: .clear, in: scheme))
          .frame(height: 14)
      }
      Text(verbatim: value)
        .typeStyle(theme.type.tick, tabular: true)
        .foregroundStyle(theme.colors.textSecondary)
        .lineLimit(1)
        .frame(
          width: CGFloat(max(valueLetters, 1)) * theme.type.tick.size * growth * 0.64,
          alignment: .leading)
    }
    .frame(minHeight: ChartMetrics.rowHeight(isPressed: onSelect != nil || row.detail != nil))
    .help(row.detail.map { "\(row.name)\n\($0)" } ?? row.name)
  }
}

/// Gives a bar its part of the width, and never less than two points.
private struct BarTrack<Bar: View>: View {
  let span: ClosedRange<Double>
  @ViewBuilder let bar: Bar

  var body: some View {
    SpanLayout(span: span) { bar }
  }
}

private struct SpanLayout: Layout {
  let span: ClosedRange<Double>

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let height = subviews.first?.sizeThatFits(.unspecified).height ?? 0
    return CGSize(width: proposal.width ?? 80, height: height)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    let width = max(2, bounds.width * (span.upperBound - span.lowerBound))
    let start = min(bounds.width * span.lowerBound, bounds.width - width)
    subviews.first?.place(
      at: CGPoint(x: bounds.minX + max(0, start), y: bounds.minY),
      proposal: ProposedViewSize(width: width, height: bounds.height))
  }
}
