import SwiftUI
import Theorem
import TheoremWire

/// The turn, told in order: what was asked, each step under the one that asked for it, and how it
/// ended. A line opens its step.
struct TraceStory: View {
  let lines: [Client.TraceStoryLine]
  let selected: String?
  /// The steps that a search found. The others are faint. Nil when nothing is searched.
  let matches: Set<String>?
  let onSelect: (String) -> Void
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    ArrivalStream {
      LazyVStack(alignment: .leading, spacing: 0) {
        ForEach(lines, id: \.id) { line in
          StoryRow(line: line, isSelected: isSelected(line)) { onSelect(line.spanId) }
            .padding(.leading, isNested(line) ? 20 : 0)
            .opacity(matches?.contains(line.spanId) == false ? 0.35 : 1)
            .animation(reducesMotion ? nil : .easeInOut(duration: 0.12), value: matches)
            .arrives(line.id)
        }
      }
    }
  }

  private func isSelected(_ line: Client.TraceStoryLine) -> Bool {
    if case .span = line.body { return line.spanId == selected }
    return false
  }

  private func isNested(_ line: Client.TraceStoryLine) -> Bool {
    if case .span(let step) = line.body { return step.isNested }
    return false
  }
}

private struct StoryRow: View {
  let line: Client.TraceStoryLine
  let isSelected: Bool
  let press: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch line.body {
    case .ask(let ask):
      TraceRow(icon: .spanUser, press: press) {
        name(words(.panelTraceStoryAsked))
      } detail: {
        quote(ask.text)
      } end: {
        TraceOffset(milliseconds: 0)
      }
    case .span(let step):
      TraceRow(icon: step.mark.actor.icon, isSelected: isSelected, press: press) {
        name(step.mark.name)
      } detail: {
        FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
          if let outcome = step.mark.outcome { OutcomeTag(outcome: outcome) }
          let said = said(step.line)
          if !said.isEmpty { quote(said, lines: nil) }
        }
      } end: {
        TraceMeasure(durationMs: step.mark.durationMs, cost: step.mark.cost.map(Formats.usd))
      }
    case .event(let event):
      TraceRow(icon: .spanTheorem, press: press) {
        name(event.label).help(event.doc).accessibilityHint(event.doc)
      } detail: {
        if !event.detail.isEmpty { quote(TraceWording.joined(event.detail), lines: nil) }
      } end: {
        TraceOffset(milliseconds: line.offsetMs)
      }
    case .answer(let answer):
      TraceRow(icon: .spanMessage, press: press) {
        name(words(.panelTraceStoryAnswered))
      } detail: {
        if let text = answer.text, !text.isEmpty { quote(text) }
      } end: {
        TraceOffset(milliseconds: line.offsetMs)
      }
    case .failure(let failure):
      TraceRow(icon: .spanError, press: press) {
        name(words(.panelTraceStoryFailed))
      } detail: {
        if let label = failure.label { quote(label, lines: nil) }
      } end: {
        TraceOffset(milliseconds: line.offsetMs)
      }
    case .unknown: EmptyView()
    }
  }

  private func said(_ line: Client.TraceStepLine) -> String {
    switch line {
    case .words(let step): TraceWording.joined(step.words)
    case .requested(let step):
      words(.panelTraceStoryRequested, ["count": .int(step.count)])
    case .wrote: words(.panelTraceStoryWrote)
    case .unknown: ""
    }
  }

  private func name(_ text: String) -> some View {
    Text(verbatim: text)
      .typeStyle(theme.type.body.with(weight: .medium))
      .foregroundStyle(theme.colors.text)
      .lineLimit(1)
  }

  private func quote(_ text: String, lines: Int? = 3) -> some View {
    Text(verbatim: text)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .lineLimit(lines)
  }
}
