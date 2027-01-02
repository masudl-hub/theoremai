import SwiftUI
import Theorem
import TheoremWire

/// A card that floats over the page.
struct FloatingCard: ViewModifier {
  let radius: CGFloat
  let padding: CGFloat
  @Environment(\.theoremTheme) private var theme

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .circular)
    content
      .padding(padding)
      .background {
        shape.fill(theme.colors.popover).themeShadow(theme.shadows.low)
      }
  }
}

/// The pills over the row composer: the reply that runs, what runs in the background, and the
/// app's own. They stand in the middle, and scroll once they are too many.
struct PillRow: View {
  let model: ComposerModel
  let hint: Client.ComposerHint?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let content = model.content
    let isWorking = content.phase == .streaming
    let hasPills =
      isWorking || !content.backgroundJobs.isEmpty || !own.isEmpty
    if hasPills || hint != nil {
      HStack(spacing: theme.space(2)) {
        ViewThatFits(in: .horizontal) {
          pills(isWorking).frame(maxWidth: .infinity)
          Scroller(axes: .horizontal) { pills(isWorking).padding(.trailing, theme.space(6)) }
            .scrollIndicators(.hidden)
            .scrollClipDisabled()
            .mask {
              // The pills fade out at the end. Their shadows need the room round the row.
              HStack(spacing: 0) {
                Rectangle()
                LinearGradient(colors: [.black, .clear], startPoint: .leading, endPoint: .trailing)
                  .frame(width: theme.space(6))
              }
              .padding(.vertical, -theme.space(3))
              .padding(.leading, -theme.space(3))
            }
        }
        if let hint { ComposerHintRow(hint: hint) { model.run(.stash) } }
      }
      .frame(minHeight: Pill<EmptyView>.height)
    }
  }

  /// The app's pills, and the one of a device that is connected.
  private var own: [ComposerPill] {
    guard let device = model.connectedDevice else { return model.options.pills }
    return model.options.pills + [
      ComposerPill(id: "theorem.another-device", label: device, icon: .anotherDevice) {
        model.openAnotherDevice()
      }
    ]
  }

  private func pills(_ isWorking: Bool) -> some View {
    HStack(spacing: theme.space(1)) {
      if isWorking { WorkingPill(model: model) }
      ForEach(model.content.backgroundJobs, id: \.callId) { job in
        let label = toolWords(
          job.label, unlabelled: job.unlabelledTool, labelCase: model.options.labelCase)
        Pill(icon: .composerBackgroundJob, fill: model.options.pillFill) {
          PillText(words: .background(label, tool: job.tool), draw: model.options.pillWords)
        }
        .help(words(.composerPillBackground))
        .accessibilityElement(children: .combine)
        .accessibilityHint(words(.composerPillBackground))
      }
      ForEach(own) { pill in
        let face = Pill(icon: pill.icon, fill: model.options.pillFill) {
          PillLabel(text: pill.label)
        }
        if let action = pill.action {
          Button(action: action) { face }.buttonStyle(PressableRowStyle())
        } else {
          face
        }
      }
    }
  }
}

/// A tool's label as a row of the chat says it: what it does, or else its name in the app's words.
@MainActor private func toolWords(
  _ label: String, unlabelled: String?, labelCase: Client.ToolLabelCase?
) -> String {
  shared(label) {
    if let unlabelled { return try Client.toolNameLabel(unlabelled, words: label) }
    return try Client.toolLabelText(label, labelCase: labelCase)
  }
}

/// What a running reply does, and the tools that run for it.
struct ComposerActivity: Hashable {
  var doing: ComposerWorking.Doing
  var tools: [ComposerWorking.Tool]

  @MainActor init(_ content: ComposerContent, labelCase: Client.ToolLabelCase?) {
    tools = content.runningTools.map { tool in
      ComposerWorking.Tool(
        id: tool.callId, name: tool.tool,
        label: toolWords(tool.label, unlabelled: tool.unlabelledTool, labelCase: labelCase))
    }
    doing = tools.isEmpty ? (content.isThinking ? .thinking : .other) : .tool
  }
}

/// What the working pill says the reply does. Each thing it says stays for `hold`, so a moment
/// between two steps does not flash past. Then it says what is so by then, and what came and went
/// in between is never said.
struct HeldActivity: Equatable {
  /// The shortest time the pill says one thing before it says the next, in seconds.
  @MainActor static var hold: TimeInterval { shared(1_000) { try Client.workingHoldMs } / 1_000 }

  private(set) var shown: ComposerActivity
  private var since: Date

  init(_ activity: ComposerActivity, at now: Date) {
    shown = activity
    since = now
  }

  /// What to say while the reply does `live`.
  func says(_ live: ComposerActivity) -> ComposerActivity {
    live.doing == shown.doing ? live : shown
  }

  /// How long until the pill can say `live`, in seconds.
  @MainActor func wait(for live: ComposerActivity, at now: Date) -> TimeInterval {
    live.doing == shown.doing ? 0 : max(0, Self.hold - now.timeIntervalSince(since))
  }

  /// Says `live` from `now`. The same thing with other tools keeps the time it was first said, and
  /// the tools are kept current, so a held pill says the call that ran last.
  mutating func say(_ live: ComposerActivity, at now: Date) {
    if live.doing != shown.doing { since = now }
    shown = live
  }
}

extension ComposerWorking {
  /// What the pill says of `activity` at `now`, in a reply that began at `since`.
  @MainActor init(_ activity: ComposerActivity, since: Date?, at now: Date) {
    let (doing, tools) = (activity.doing, activity.tools)
    let elapsed = since.map { max(0, now.timeIntervalSince($0)) }
    let duration = elapsed.map { time in shared("") { try Client.liveDuration(time * 1_000) } }
    self.init(
      text: shared("") {
        try Client.workingWords(
          .init(doing: doing.shared, duration: duration, tool: tools.last?.label ?? ""))
      }, doing: doing,
      elapsed: elapsed, duration: duration, tools: tools)
  }

}

extension ComposerWorking.Doing {
  fileprivate var shared: Client.Doing {
    switch self {
    case .thinking: .thinking
    case .tool: .tool
    case .other: .other
    }
  }
}

private struct PillText: View {
  let words: ComposerPillWords
  let draw: (@MainActor (ComposerPillWords) -> AnyView)?
  var width: CGFloat?

  var body: some View {
    if let draw {
      draw(words).frame(width: width, alignment: .leading).accessibilityElement(children: .ignore)
        .accessibilityLabel(words.text)
    } else {
      PillLabel(text: words.text, width: width)
    }
  }
}

private struct PillLabel: View {
  let text: String
  var width: CGFloat?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let label = Text(verbatim: text)
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(theme.colors.text)
      .lineLimit(1)
    if let width {
      label.frame(width: width, alignment: .leading)
    } else {
      label.frame(maxWidth: 280).fixedSize()
    }
  }
}

private struct Pill<Content: View>: View {
  static var height: CGFloat { 36 }
  var icon: TheoremIcon?
  var isTight = false
  var fill: ThemeColor?
  @ViewBuilder let content: Content
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: theme.space(1)) {
      if let icon { IconView(icon, size: 16).foregroundStyle(theme.colors.text) }
      content
    }
    .padding(.leading, theme.space(2))
    .padding(.trailing, isTight ? theme.space(1) : theme.space(2))
    .frame(minHeight: Self.height)
    .background {
      Capsule(style: .circular).fill(fill ?? theme.colors.popover).themeShadow(theme.shadows.low)
    }
  }
}

/// What the reply does, for how long it has run, and its stop.
private struct WorkingPill: View {
  let model: ComposerModel
  @State private var held: HeldActivity?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let live = ComposerActivity(model.content, labelCase: model.options.labelCase)
    let activity = held?.says(live) ?? live
    Pill(icon: .composerWorking, isTight: true, fill: model.options.pillFill) {
      HStack(spacing: theme.space(2)) {
        if let since = model.content.workingSince {
          TimelineView(.periodic(from: since, by: 1)) { timeline in
            said(activity, at: timeline.date)
          }
        } else {
          said(activity, at: .now)
        }
        Button(action: model.stop) {
          IconView(.composerStop, size: 12)
            .foregroundStyle(theme.colors.icon)
            .frame(width: 28, height: 28)
            .background(theme.colors.neutral, in: Circle())
            .touchTarget(28)
        }
        .buttonStyle(PressableRowStyle())
        .accessibilityLabel(words(.composerPillStop))
        .help(words(.composerPillStop))
      }
    }
    .task(id: live) { await say(live) }
  }

  /// Says `live` once what the pill says now has stayed long enough. A newer one ends the wait.
  private func say(_ live: ComposerActivity) async {
    guard var next = held else {
      held = HeldActivity(live, at: .now)
      return
    }
    let wait = next.wait(for: live, at: .now)
    if wait > 0 {
      do { try await Task.sleep(for: .seconds(wait)) } catch { return }
    }
    next.say(live, at: .now)
    held = next
  }

  private func said(_ activity: ComposerActivity, at now: Date) -> some View {
    let options = model.options
    let working = ComposerWorking(activity, since: model.content.workingSince, at: now)
    return PillText(
      words: .working(working), draw: options.pillWords, width: options.workingWidth)
  }
}

/// What the person can do with the words they selected.
struct ComposerHintRow: View {
  let hint: Client.ComposerHint
  let action: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    // There is one hint. One from a newer host has no words here.
    if hint.id == "stash-selected-draft" {
      HStack(spacing: theme.space(2)) {
        Text(verbatim: words(.composerHintStashSelectedDraftMessage))
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(1)
        Button(words(.composerHintStashSelectedDraftAction), action: action)
          .buttonStyle(TheoremButtonStyle(.ghost))
          .fixedSize()
        ShortcutKeys(keys: hint.shortcut)
      }
    }
  }
}

/// Why nothing was sent, or a word from the app.
struct ComposerStatusRow: View {
  let status: ComposerStatus
  let dismiss: (@MainActor () -> Void)?
  let layout: ComposerLayout
  let draw: (@MainActor (ComposerStatus, (@MainActor () -> Void)?) -> AnyView)?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Group {
      if let draw { draw(status, dismiss) } else { face }
    }
    .onAppear { say(status) }
    .onChange(of: status) { _, status in say(status) }
  }

  private var isError: Bool { status.kind == .error }

  @ViewBuilder private var face: some View {
    let row = HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
      IconView(isError ? .error : .warning, size: 14)
        .foregroundStyle(isError ? theme.colors.error : theme.colors.warning)
        .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
      Text(verbatim: status.message)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.text)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .accessibilityElement(children: .combine)
    switch layout {
    case .row: row.modifier(FloatingCard(radius: theme.radius.chat, padding: theme.space(3)))
    case .stacked: row.padding(.horizontal, theme.space(3))
    }
  }

  private func say(_ status: ComposerStatus) {
    AccessibilityNotification.Announcement(status.message).post()
  }
}
