import SwiftUI
import Theorem
import TheoremWire

/// One figure in a card: its name, the figure, and lines that say more.
public struct ChartStat: View {
  struct Line: Hashable {
    let text: String
    var isFailed = false
  }

  private let label: String
  private let value: String
  private let lines: [Line]
  @Environment(\.theoremTheme) private var theme

  public init(label: String, value: String, details: [String] = []) {
    self.init(label: label, value: value, lines: details.map { Line(text: $0) })
  }

  init(label: String, value: String, lines: [Line]) {
    self.label = label
    self.value = value
    self.lines = lines
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: label)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
      Text(verbatim: value)
        .typeStyle(theme.type.large.with(weight: .semibold), tabular: true)
        .foregroundStyle(theme.colors.text)
      ForEach(lines, id: \.self) { line in
        Text(verbatim: line.text)
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(line.isFailed ? theme.charts.failed : theme.colors.textSecondary)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
    .padding(theme.space(3))
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(theme.colors.surface, in: shape)
    .overlay(shape.strokeBorder(theme.colors.border))
    .accessibilityElement(children: .combine)
  }

  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.card, style: .circular)
  }
}

/// Figures beside one another, as many in a row as fit.
struct StatGrid<Content: View>: View {
  @ViewBuilder let content: Content
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    LazyVGrid(
      columns: [
        GridItem(.adaptive(minimum: 120 * growth), spacing: theme.space(2), alignment: .top)
      ],
      spacing: theme.space(2)
    ) { content }
  }
}

/// The time, the cost, the tokens and the steps of a turn or of the whole conversation.
struct TraceStats: View {
  let totals: Client.TraceTotals
  let tools: Double
  var latency: Client.TraceLatency?

  var body: some View {
    let stats = shared([]) { try Client.turnStats(totals, tools: tools, latency: latency) }
    StatGrid {
      ForEach(stats, id: \.key) { ChartStat($0) }
    }
  }
}

/// How long the guardrails took, how many checks ran, and how many acted.
struct GuardrailStat: View {
  let cost: Client.TraceGuardrailCost

  var body: some View {
    if let stat = shared(nil, { try Client.guardrailStat(cost) }) { ChartStat(stat) }
  }
}

extension ChartStat {
  fileprivate init(_ stat: Client.TraceStat) {
    self.init(
      label: stat.label, value: stat.value,
      lines: stat.lines.map { Line(text: $0, isFailed: stat.isFailed) })
  }
}
