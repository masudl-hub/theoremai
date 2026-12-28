import SwiftUI
import Theorem
import TheoremWire

/// A card that floats over the page.
struct FloatingCard: ViewModifier {
  let radius: CGFloat
  let padding: CGFloat
  @Environment(\.theoremTheme) private var theme

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius)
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
        let label = name(of: job)
        Pill(icon: .composerBackgroundJob) {
          PillText(words: .background(label, tool: job.tool), draw: model.options.pillWords)
        }
        .help(words(.composerPillBackground))
        .accessibilityElement(children: .combine)
        .accessibilityHint(words(.composerPillBackground))
      }
      ForEach(own) { pill in
        let face = Pill(icon: pill.icon) { PillText(words: .working(pill.label), draw: nil) }
        if let action = pill.action {
          Button(action: action) { face }.buttonStyle(PressableRowStyle())
        } else {
          face
        }
      }
    }
  }

  private func name(of job: Client.BackgroundJob) -> String {
    shared(job.label) {
      if let tool = job.unlabelledTool { return try Client.toolNameLabel(tool, words: job.label) }
      return try Client.toolLabelText(job.label, labelCase: model.options.toolLabelCase)
    }
  }
}

private struct PillText: View {
  let words: ComposerPillWords
  let draw: (@MainActor (ComposerPillWords) -> AnyView)?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let draw {
      draw(words).accessibilityElement(children: .ignore).accessibilityLabel(words.text)
    } else {
      Text(verbatim: words.text)
        .typeStyle(theme.type.supporting, tabular: true)
        .foregroundStyle(theme.colors.text)
        .lineLimit(1)
        .frame(maxWidth: 280)
        .fixedSize()
    }
  }
}

private struct Pill<Content: View>: View {
  static var height: CGFloat { 36 }
  var icon: TheoremIcon?
  var isTight = false
  @ViewBuilder let content: Content
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: theme.space(1.5)) {
      if let icon { IconView(icon, size: 14).foregroundStyle(theme.colors.iconSecondary) }
      content
    }
    .padding(.leading, theme.space(3))
    .padding(.trailing, isTight ? theme.space(1) : theme.space(3))
    .frame(minHeight: Self.height)
    .background { Capsule().fill(theme.colors.popover).themeShadow(theme.shadows.low) }
  }
}

/// How long the reply has run, and its stop.
private struct WorkingPill: View {
  let model: ComposerModel
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Pill(icon: .composerWorking, isTight: true) {
      if let since = model.content.workingSince {
        TimelineView(.periodic(from: since, by: 1)) { timeline in
          let time = max(0, timeline.date.timeIntervalSince(since) * 1_000)
          let shown = shared("") { try Client.liveDuration(time) }
          text(words(.composerPillWorkingFor, ["duration": .string(shown)]))
        }
      } else {
        text(words(.composerPillWorking))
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

  private func text(_ label: String) -> some View {
    PillText(words: .working(label), draw: model.options.pillWords)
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
