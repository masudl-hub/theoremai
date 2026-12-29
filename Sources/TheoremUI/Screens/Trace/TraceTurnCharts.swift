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

  @MainActor fileprivate var name: String {
    switch self {
    case .model: words(.panelTraceTimeModel)
    case .tools: words(.panelTraceTimeTools)
    case .guardrails: words(.panelTraceTimeGuardrails)
    case .hooks: words(.panelTraceTimeHooks)
    case .other, .unknown: words(.panelTraceTimeOther)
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

  @MainActor fileprivate var name: String {
    switch self {
    case .fresh, .unknown: words(.panelTraceChartsInput)
    case .cached: words(.panelTraceChartsCached)
    case .output: words(.panelTraceChartsOutput)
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
@MainActor private struct TimeWords {
  let shares: [Client.TraceTimeShare]

  var total: String { Formats.duration(shares.reduce(0) { $0 + $1.ms }) }

  var note: String? {
    shares.first { $0.key == .model }.map {
      words(.panelTraceChartsModelShare, ["share": .string(Formats.percent($0.share))])
    }
  }

  static func value(_ share: Client.TraceTimeShare) -> String {
    TraceWording.joined([
      Formats.duration(share.ms),
      share.isSliver ? "<\(Formats.percent(0.01))" : Formats.percent(share.share),
    ])
  }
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
    let time = TimeWords(shares: turn.time)
    return Made(
      time: turn.time.map {
        ChartRow(
          id: $0.key.rawValue, name: $0.key.name, value: $0.ms, fill: $0.key.fill,
          detail: TimeWords.value($0), isDrawn: $0.isDrawn)
      },
      timeTotal: time.total, timeNote: time.note,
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
    step.call.map { words(.panelTraceChartsCall, ["index": .double($0)]) } ?? step.mark.name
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
    let time = TimeWords(shares: reading.time)
    let titles = reading.turns.indices.map {
      words(
        reading.isCalls ? .panelTraceChartsHostCall : .panelTraceChartsTurn,
        ["index": .int($0 + 1)])
    }
    return Made(
      timeTotal: time.total, timeNote: time.note,
      parts: reading.time.map {
        ChartPart(
          id: $0.key.rawValue, name: $0.key.name, fill: $0.key.fill, value: TimeWords.value($0))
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
    ColumnChart(
      title: title, value: Formats.number(sums.total),
      note: sums.cachedShare.map {
        words(.panelTraceChartsCachedShare, ["share": .string(Formats.percent($0))])
      },
      parts: sums.parts.map {
        ChartPart(
          id: $0.key.rawValue, name: $0.key.name, fill: $0.key.fill,
          value: Formats.compact($0.value))
      },
      columns: columns, format: Formats.compact
    ) { onSelect($0.id) }
  }

  static func column(
    id: String, index: Int, title: String, durationMs: Double, tokens: Client.TraceTokens,
    sums: Client.TraceTokenSums
  ) -> ChartColumn {
    ChartColumn(
      id: id, name: String(index + 1), values: sums.parts.map { tokens.value(of: $0.key) },
      title: title,
      detail: TraceWording.joined([Formats.duration(durationMs), tokens.cost.map(Formats.usd)]),
      summary: words(
        .panelTraceChartsTokens,
        [
          "cached": .string(Formats.number(tokens.cached)),
          "fresh": .string(Formats.number(tokens.fresh)),
          "output": .string(Formats.number(tokens.output)),
        ]))
  }
}
