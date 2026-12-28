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

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: theme.radius.card) }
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
  let words: Client.TraceWords
  let totals: Client.TraceTotals
  let tools: Double
  var latency: Client.TraceLatency?

  var body: some View {
    StatGrid {
      ChartStat(label: words.duration, value: Formats.duration(totals.durationMs))
      if let latency {
        if let first = latency.firstTextMs {
          ChartStat(
            label: line(.panelTraceFirstText), value: Formats.duration(first),
            lines: [
              latency.tokensPerSecond.map {
                line(.panelTraceRate, ["rate": .string(Formats.number($0.rounded()))])
              },
              latency.heldMs.flatMap {
                $0 == 0
                  ? nil : line(.panelTraceHeld, ["duration": .string(Formats.duration($0))])
              },
            ].compactMap { $0 }.map { ChartStat.Line(text: $0) })
        }
      }
      if let cost = totals.cost {
        ChartStat(label: words.cost, value: TraceWording.sum(cost, Formats.usd))
      }
      if totals.input != nil || totals.output != nil {
        ChartStat(
          label: line(.panelTraceTokens),
          value: Formats.number((totals.input?.value ?? 0) + (totals.output?.value ?? 0)),
          details: [
            line(
              .panelTraceTokensDetail,
              ["input": .string(tokens(totals.input)), "output": .string(tokens(totals.output))])
          ])
      }
      if totals.calls > 0 || totals.errors > 0 { steps }
      if let checks = latency?.guardrails { GuardrailStat(cost: checks) }
    }
  }

  private var steps: some View {
    ChartStat(
      label: line(.panelTraceSteps), value: Formats.number(totals.calls + tools),
      lines: [
        totals.errors > 0
          ? ChartStat.Line(
            text: line(.panelTraceFailed, ["count": .double(totals.errors)]), isFailed: true)
          : ChartStat.Line(
            text: line(
              .panelTraceStepsDetail, ["calls": .double(totals.calls), "tools": .double(tools)]))
      ])
  }

  private func tokens(_ sum: Client.TraceTokenSum?) -> String {
    sum.map { TraceWording.sum($0, Formats.compact) } ?? "–"
  }

  // why: `words` is the reading's own words here.
  private func line(_ key: LabelKey, _ values: JSONObject = [:]) -> String {
    TheoremUI.words(key, values)
  }
}

/// How long the guardrails took, how many checks ran, and how many acted.
struct GuardrailStat: View {
  let cost: Client.TraceGuardrailCost

  var body: some View {
    ChartStat(
      label: words(.panelTraceGuardrails), value: Formats.duration(cost.ms),
      details: [
        words(
          .panelTraceGuardrailsDetail,
          ["checks": .double(cost.checks), "flagged": .double(cost.flagged)])
      ])
  }
}
