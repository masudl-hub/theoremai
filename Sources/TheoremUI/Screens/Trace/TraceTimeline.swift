import SwiftUI
import Theorem

/// Every step of a turn on one time axis.
struct TraceTimeline: View {
  let turn: Client.TraceTurnReading
  let version: Int
  let selected: String?
  let matches: Set<String>?
  let onSelect: (String) -> Void
  @State private var kept = Kept<Int, Made>()

  private struct Made {
    let bars: [WaterfallBar]
    let activity: [WaterfallActivity]
    let total: Double
  }

  var body: some View {
    let made = kept(version, make)
    BarWaterfall(
      made.bars, activity: made.activity, total: made.total, selected: selected, matches: matches,
      labels: WaterfallLabels(
        zoom: words(.panelTraceTimelineZoom), reset: words(.panelTraceTimelineReset)),
      format: Formats.duration
    ) { onSelect($0.id) }
  }

  private func make() -> Made {
    Made(
      bars: turn.bars.map { bar in
        WaterfallBar(
          id: bar.mark.id, name: bar.mark.name, depth: Int(bar.depth), from: bar.from, to: bar.to,
          fill: bar.mark.actor.fill, isFailed: bar.isFailed,
          details: [
            bar.mark.label,
            TraceWording.joined([
              Formats.duration(bar.mark.durationMs), TraceWording.offset(bar.from),
              bar.mark.cost.map(Formats.usd),
            ]),
            bar.mark.outcome?.label,
          ].compactMap { $0 })
      },
      activity: turn.activity.map {
        WaterfallActivity(at: $0.at, model: $0.model, tools: $0.tools)
      },
      total: max(turn.bars.first?.mark.durationMs ?? 0, 1))
  }
}
