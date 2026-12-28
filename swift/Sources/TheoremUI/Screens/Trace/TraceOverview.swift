import SwiftUI
import Theorem
import TheoremWire

/// The whole conversation: its totals, its charts, and its turns. A turn opens.
struct TraceConversation<End: View>: View {
  let model: TraceModel
  let reading: Client.TraceReading
  @ViewBuilder let end: End
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(5)) {
      HStack(spacing: theme.space(2)) {
        Text(
          verbatim: words(
            reading.isCalls ? .panelTraceCallsCount : .panelTraceConversation,
            ["count": .int(reading.turns.count)])
        )
        .typeStyle(theme.type.body.with(weight: .semibold))
        .foregroundStyle(theme.colors.text)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityAddTraits(.isHeader)
        end
      }
      VStack(spacing: theme.space(3)) {
        TraceStats(words: reading.words, totals: reading.totals, tools: reading.tools)
        TraceConversationCharts(reading: reading, version: model.version) { model.pick($0) }
      }
      TraceBlock(title: words(reading.isCalls ? .panelTraceCalls : .panelTraceTurns)) {
        ArrivalStream {
          LazyVStack(alignment: .leading, spacing: 0) {
            ForEach(Array(reading.turns.enumerated()), id: \.element.id) { index, turn in
              TurnRow(turn: turn, index: index, isCall: reading.isCalls) { model.pick(turn.id) }
                .arrives(turn.id)
            }
          }
        }
        .padding(.horizontal, -theme.space(2))
      }
    }
    .padding(theme.space(4))
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct TurnRow: View {
  let turn: Client.TraceTurnSummary
  let index: Int
  let isCall: Bool
  let press: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    TraceRow(icon: turn.row.actor.icon, press: press) {
      Text(verbatim: title)
        .typeStyle(theme.type.body.with(weight: .medium))
        .foregroundStyle(theme.colors.text)
        .lineLimit(1)
    } detail: {
      if let outcome = turn.row.outcome {
        OutcomeTag(outcome: outcome)
      } else if let answered = turn.row.answered {
        Text(verbatim: answered)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(2)
      }
    } end: {
      TraceMeasure(
        durationMs: turn.totals.durationMs,
        cost: turn.totals.cost.map { TraceWording.sum($0, Formats.usd) })
    }
  }

  private var title: String {
    turn.row.title
      ?? words(
        isCall ? .panelTraceChartsHostCall : .panelTraceChartsTurn, ["index": .int(index + 1)])
  }
}

/// One turn: its totals and charts, its time line with the search, its story, and its guardrails.
struct TraceTurn<End: View>: View {
  let model: TraceModel
  let reading: Client.TraceReading
  let turn: Client.TraceTurnReading
  @ViewBuilder let end: End
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(5)) {
      picker
      VStack(spacing: theme.space(3)) {
        if let summary {
          TraceStats(
            words: reading.words, totals: summary.totals, tools: turn.tools, latency: turn.latency)
        }
        TraceTurnCharts(turn: turn, version: model.version) { model.open($0) }
      }
      TraceBlock(title: words(.panelTraceTimeline)) {
        TraceSearch(model: model, fields: turn.search)
        TraceTimeline(
          turn: turn, version: model.version, selected: model.openId, matches: model.matches
        ) { model.open($0) }
      }
      if !turn.story.isEmpty {
        TraceBlock(title: words(.panelTraceStory)) {
          TraceStory(lines: turn.story, selected: model.openId, matches: model.matches) {
            model.open($0)
          }
          .padding(.horizontal, -theme.space(2))
        }
      }
      if !turn.checks.isEmpty {
        TraceBlock(title: words(.panelTraceGuardrails)) {
          TraceGuardrails(checks: turn.checks) { model.open($0) }
            .padding(.horizontal, -theme.space(2))
        }
      }
    }
    .padding(theme.space(4))
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var index: Int { model.index ?? 0 }
  private var summary: Client.TraceTurnSummary? { reading.turns.first { $0.id == turn.id } }

  private var picker: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      let isOne = reading.turns.count < 2
      if !isOne {
        Button {
          model.pick(nil)
        } label: {
          HStack(spacing: theme.space(1)) {
            IconView(.back, size: 14)
            Text(
              verbatim: words(
                reading.isCalls ? .panelTraceCallsBack : .panelTraceConversationBack))
          }
        }
        .buttonStyle(TheoremButtonStyle(.ghost))
        .padding(.leading, -theme.space(3))
      }
      HStack(alignment: .top, spacing: theme.space(1)) {
        VStack(alignment: .leading, spacing: 0) {
          Text(
            verbatim: words(
              .panelTraceTurn,
              [
                "label": .string(summary?.label ?? ""), "index": .int(index + 1),
                "count": .int(reading.turns.count),
              ])
          )
          .typeStyle(theme.type.body.with(weight: .semibold))
          .foregroundStyle(theme.colors.text)
          .accessibilityAddTraits(.isHeader)
          if let subject = summary?.subject {
            Text(verbatim: subject)
              .typeStyle(theme.type.supporting)
              .foregroundStyle(theme.colors.textSecondary)
              .lineLimit(1)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        if !isOne {
          step(
            .previous, reading.isCalls ? .panelTraceCallsPrevious : .panelTracePrevious,
            to: index - 1)
          step(.next, reading.isCalls ? .panelTraceCallsNext : .panelTraceNext, to: index + 1)
        }
        end
      }
    }
  }

  private func step(_ icon: TheoremIcon, _ key: LabelKey, to place: Int) -> some View {
    let target = reading.turns.indices.contains(place) ? reading.turns[place].id : nil
    return IconButton(icon, label: words(key)) {
      if let target { model.pick(target) }
    }
    .disabled(target == nil)
  }
}
