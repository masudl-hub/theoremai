import SwiftUI
import Theorem
import TheoremWire

extension Client.TraceTimeShareKey {
  fileprivate var fill: ChartFill {
    switch self {
    case .model: .clear
    case .tools: .hatch
    case .guardrails: .shade1
    case .hooks: .shade3
    case .other, .unknown: .shade2
    }
  }
}

extension Client.TraceTokenKey {
  fileprivate var fill: ChartFill {
    switch self {
    case .fresh, .unknown: .clear
    case .cached: .hatch
    case .output: .shade1
    }
  }
}

extension Client.TraceTokens {
  fileprivate func value(of key: Client.TraceTokenKey) -> Double {
    switch key {
    case .fresh: fresh
    case .cached: cached
    case .output: output
    case .unknown: 0
    }
  }
}

extension Client.TraceTimeSplit {
  fileprivate func value(of key: Client.TraceTimeShareKey) -> Double {
    switch key {
    case .model: model
    case .tools: tools
    case .guardrails: guardrails
    case .hooks: hooks
    case .other: other
    case .unknown: 0
    }
  }
}

/// What every chart of the time says of its shares.
@MainActor private func timeText(_ shares: [Client.TraceTimeShare]) -> Client.TraceTimeText {
  shared(Client.TraceTimeText(value: "", parts: [])) { try Client.traceTimeText(shares) }
}

/// Where a turn's time went, what each of its model calls read and wrote, and its slowest steps.
struct TraceTurnCharts: View {
  let turn: Client.TraceTurnReading
  let version: Int
  let onSelect: (String) -> Void
  @State private var kept = Kept<Int, Made>()

  private struct Made {
    let time: [ChartRow]
    let timeTotal: String
    let timeNote: String?
    let calls: [ChartColumn]
    let slowest: [ChartRow]
    let slowestNote: String
  }

  var body: some View {
    let made = kept(version, make)
    ChartGrid {
      if !turn.time.isEmpty {
        ShareChart(
          title: words(.panelTraceTime), value: made.timeTotal, note: made.timeNote,
          rows: made.time)
      }
      if turn.callSums.total > 0 {
        TokensChart(
          title: words(.panelTraceChartsCalls), sums: turn.callSums, columns: made.calls,
          onSelect: onSelect)
      }
      if let first = turn.slowest.first {
        ChartCard(
          title: words(.panelTraceChartsSlowest), value: Formats.duration(first.mark.durationMs),
          note: made.slowestNote
        ) {
          RankedBars(made.slowest, format: Formats.duration) { onSelect($0.id) }
        }
      }
    }
  }

  private func make() -> Made {
    let time = timeText(turn.time)
    return Made(
      time: zip(turn.time, time.parts).map { share, part in
        ChartRow(
          id: part.key.rawValue, name: part.label, value: share.ms, fill: part.key.fill,
          detail: part.value, isDrawn: share.isDrawn)
      },
      timeTotal: time.value, timeNote: time.note,
      calls: turn.calls.enumerated().map { index, call in
        TokensChart.column(
          id: call.spanId, index: index,
          title: words(.panelTraceChartsCall, ["index": .int(index + 1)]),
          durationMs: call.durationMs, tokens: call.tokens, sums: turn.callSums)
      },
      slowest: turn.slowest.map {
        ChartRow(
          id: $0.mark.id, name: name(of: $0), value: $0.mark.durationMs, fill: $0.mark.actor.fill,
          detail: TraceWording.joined([$0.mark.label, $0.mark.outcome?.label]))
      },
      slowestNote: turn.slowest.first.map(name) ?? "")
  }

  private func name(of step: Client.TraceSlowStep) -> String {
    shared(step.mark.name) { try Client.slowStepName(step.mark.name, call: step.call) }
  }
}

/// The time and the tokens of each turn, or of each call of a host.
struct TraceConversationCharts: View {
  let reading: Client.TraceReading
  let version: Int
  let onPick: (String) -> Void
  @State private var kept = Kept<Int, Made>()

  private struct Made {
    let timeTotal: String
    let timeNote: String?
    let parts: [ChartPart]
    let times: [ChartColumn]
    let tokens: [ChartColumn]
  }

  var body: some View {
    let made = kept(version, make)
    ChartGrid {
      if !reading.time.isEmpty {
        ColumnChart(
          title: words(reading.isCalls ? .panelTraceChartsCallTime : .panelTraceChartsTurnTime),
          value: made.timeTotal, note: made.timeNote, parts: made.parts, columns: made.times,
          format: Formats.duration
        ) { onPick($0.id) }
      }
      if reading.tokens.total > 0 {
        TokensChart(
          title: words(.panelTraceChartsTurnTokens), sums: reading.tokens, columns: made.tokens,
          onSelect: onPick)
      }
    }
  }

  private func make() -> Made {
    let time = timeText(reading.time)
    let titles = reading.turns.indices.map {
      words(
        reading.isCalls ? .panelTraceChartsHostCall : .panelTraceChartsTurn,
        ["index": .int($0 + 1)])
    }
    return Made(
      timeTotal: time.value, timeNote: time.note,
      parts: time.parts.map {
        ChartPart(id: $0.key.rawValue, name: $0.label, fill: $0.key.fill, value: $0.value)
      },
      times: reading.turns.enumerated().map { index, turn in
        ChartColumn(
          id: turn.id, name: String(index + 1),
          values: reading.time.map { turn.split.value(of: $0.key) }, title: titles[index])
      },
      tokens: reading.turns.enumerated().map { index, turn in
        TokensChart.column(
          id: turn.id, index: index, title: titles[index], durationMs: turn.totals.durationMs,
          tokens: turn.tokens, sums: reading.tokens)
      })
  }
}

/// New input, cached input and output, stacked for each call or turn.
private struct TokensChart: View {
  let title: String
  let sums: Client.TraceTokenSums
  let columns: [ChartColumn]
  let onSelect: (String) -> Void

  var body: some View {
    let text = shared(Client.TraceTokensText(value: "", parts: [])) {
      try Client.traceTokensText(sums)
    }
    ColumnChart(
      title: title, value: text.value, note: text.note,
      parts: text.parts.map {
        ChartPart(id: $0.key.rawValue, name: $0.label, fill: $0.key.fill, value: $0.value)
      },
      columns: columns, format: Formats.compact
    ) { onSelect($0.id) }
  }

  static func column(
    id: String, index: Int, title: String, durationMs: Double, tokens: Client.TraceTokens,
    sums: Client.TraceTokenSums
  ) -> ChartColumn {
    let tip = shared(Client.TraceTokensTip(detail: "", summary: "")) {
      try Client.traceTokensTip(durationMs, tokens: tokens)
    }
    return ChartColumn(
      id: id, name: String(index + 1), values: sums.parts.map { tokens.value(of: $0.key) },
      title: title, detail: tip.detail, summary: tip.summary)
  }
}
