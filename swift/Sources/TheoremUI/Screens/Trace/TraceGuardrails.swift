import SwiftUI
import Theorem
import TheoremWire

/// The guardrail checks of a turn. Those that acted come first, each with the rules it matched and
/// why. Those that passed follow on one quiet line.
struct TraceGuardrails: View {
  let checks: Client.TraceCheckReading
  /// Opens a check's step. Without it a check is not a button.
  var onSelect: ((String) -> Void)?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    ArrivalStream {
      VStack(alignment: .leading, spacing: theme.space(1)) {
        ForEach(checks.acted, id: \.id) { check in
          TraceRow(
            icon: .guardrail, press: onSelect.map { select in { select(check.spanId) } }
          ) {
            ActionTag(check: check)
          } detail: {
            CheckWhy(check: check)
          } end: {
            TraceOffset(milliseconds: check.offsetMs)
          }
          .arrives(check.id)
        }
        if !checks.passed.isEmpty {
          Text(verbatim: words(.panelTraceGuardrailsPassed, ["checks": .string(passed)]))
            .typeStyle(theme.type.supporting, tabular: true)
            .foregroundStyle(theme.colors.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
            .arrives("passed")
        }
      }
    }
  }

  /// "Input check 0.8ms, Result check ×3 0.4ms".
  private var passed: String {
    checks.passed.map { kind in
      [
        kind.name, kind.count > 1 ? "×\(kind.count)" : nil, kind.ms.map(Formats.duration),
      ].compactMap { $0 }.joined(separator: " ")
    }.joined(separator: ", ")
  }
}

extension Client.TraceCheckReading {
  var isEmpty: Bool { acted.isEmpty && passed.isEmpty }
}

private struct ActionTag: View {
  let check: Client.TraceActedCheck

  var body: some View {
    tag
      .help(check.actionDoc ?? check.actionLabel)
      .accessibilityHint(check.actionDoc ?? "")
  }

  private var tag: WordTag {
    switch check.mark {
    case .blocked: WordTag(check.actionLabel, tone: .error, icon: .guardBlocked)
    case .redacted: WordTag(check.actionLabel, tone: .warning, icon: .guardRedacted)
    case .steered:
      WordTag(words(.panelTraceGuardrailsSteered), tone: .warning, icon: .guardTainted)
    case .tainted:
      WordTag(words(.panelTraceGuardrailsTainted), tone: .warning, icon: .guardTainted)
    case .noted, .unknown: WordTag(check.actionLabel, tone: .info, icon: .guardNoted)
    }
  }
}

/// Which check it was and on what, each rule it matched, and the guardrail's own reason.
private struct CheckWhy: View {
  let check: Client.TraceActedCheck
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      quiet(
        TraceWording.joined([
          check.name, check.durationMs.map(Formats.duration),
          check.tool.map { words(.panelTraceGuardrailsFrom, ["tool": .string($0)]) },
        ]))
      ForEach(Array(check.hits.enumerated()), id: \.offset) { _, hit in
        VStack(alignment: .leading, spacing: 0) {
          Text(
            verbatim: TraceWording.joined([
              hit.ruleLabel, hit.severityLabel,
              hit.count > 1
                ? words(.panelTraceGuardrailsPlaces, ["count": .int(hit.count)]) : nil,
            ])
          )
          .typeStyle(theme.type.supporting.with(weight: .medium))
          .foregroundStyle(theme.colors.text)
          .help(hit.rule)
          if let doc = hit.ruleDoc, !doc.isEmpty { quiet(doc) }
          if let match = hit.match, !match.isEmpty { quiet("“\(match)”", lines: 2) }
        }
      }
      if let reason = check.reason, !reason.isEmpty { quiet(reason, lines: 3) }
    }
  }

  private func quiet(_ text: String, lines: Int? = nil) -> some View {
    Text(verbatim: text)
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(theme.colors.textSecondary)
      .lineLimit(lines)
  }
}

/// Only what traces say of guardrails: how long the checks took, how many ran and acted, and then
/// each check. For an app that holds traces of its own, such as a test of a guardrail.
public struct TraceGuardrailsView<Head: View>: View {
  private let records: [Wire.TraceRecord]
  private let head: Head
  @State private var reading: Client.TraceGuardrailReading?

  /// `head` is what leads it.
  public init(_ records: [Wire.TraceRecord], @ViewBuilder head: () -> Head) {
    self.records = records
    self.head = head()
  }

  public var body: some View {
    GuardrailReport(reading: reading) { head }
      .task(id: TraceStamp(records)) {
        do {
          let made = try await Client.traceGuardrailReading(records)
          if !Task.isCancelled { reading = made }
        } catch { assertionFailure("The shared core failed: \(error)") }
      }
  }
}

extension TraceGuardrailsView where Head == EmptyView {
  public init(_ records: [Wire.TraceRecord]) { self.init(records) { EmptyView() } }
}

struct GuardrailReport<Head: View>: View {
  let reading: Client.TraceGuardrailReading?
  @ViewBuilder let head: Head
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(5)) {
      head
      if let reading {
        ForEach(Array(reading.totals.enumerated()), id: \.offset) { _, cost in
          StatGrid { GuardrailStat(cost: cost) }
        }
        if !reading.checks.isEmpty {
          TraceBlock(title: words(.panelTraceGuardrails)) {
            TraceGuardrails(checks: reading.checks)
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(theme.space(4))
  }
}
