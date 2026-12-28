import SwiftUI
import TheoremWire

/// How a sent message fares, as an icon and a word.
struct DeliveryMark: View {
  let status: Client.UserStatus
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    if let said {
      HStack(spacing: theme.space(1)) {
        icon.accessibilityHidden(true)
        Text(verbatim: words(said))
      }
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(
        words(
          .astryxChatMessageAriaLabel,
          ["status": .string(words(said).lowercased(with: Formats.locale))]))
    }
  }

  private var said: LabelKey? {
    switch status {
    case .sending: .astryxChatStatusSending
    case .sent: .astryxChatStatusSent
    case .delivered: .astryxChatStatusDelivered
    case .read: .astryxChatStatusRead
    case .unknown: nil
    }
  }

  @ViewBuilder private var icon: some View {
    switch status {
    case .sending:
      Image(systemName: "clock").imageScale(.small)
        .phaseAnimator([1, 0.4]) {
          $0.opacity(reducesMotion ? 1 : $1)
        } animation: { _ in
          .easeInOut(duration: 0.8)
        }
    case .sent: IconView(.check, size: 10)
    case .delivered, .read:
      HStack(spacing: -5) {
        IconView(.check, size: 10)
        IconView(.check, size: 10)
      }
      .foregroundStyle(status == .read ? theme.colors.accent : theme.colors.textSecondary)
    case .unknown: EmptyView()
    }
  }
}

/// Why a turn failed or stopped short, or that it went on.
struct NoticeLine: View {
  let notice: Client.TurnNotice
  var alignment: HorizontalAlignment = .leading
  @Environment(\.theoremTheme) private var theme
  @Environment(\.hasPointer) private var hasPointer

  var body: some View {
    switch notice.kind {
    case .failed:
      let reason = notice.text.trimmingCharacters(in: .whitespacesAndNewlines)
      VStack(alignment: alignment, spacing: theme.space(0.5)) {
        line(.error, words(.transcriptFailed)).foregroundStyle(theme.colors.error)
          .help(reason)
        if !hasPointer, !reason.isEmpty { written(reason) }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(
        reason.isEmpty ? words(.transcriptFailed) : "\(words(.transcriptFailed)), \(reason)")
    case .stopped: line(.composerStop, notice.text).foregroundStyle(theme.colors.textSecondary)
    case .resumed: line(.info, notice.text).foregroundStyle(theme.colors.textSecondary)
    case .unknown: EmptyView()
    }
  }

  private func line(_ icon: TheoremIcon, _ text: String) -> some View {
    HStack(spacing: theme.space(1)) {
      IconView(icon, size: 12).accessibilityHidden(true)
      Text(verbatim: text).fixedSize(horizontal: false, vertical: true)
    }
    .typeStyle(theme.type.supporting)
  }

  private func written(_ text: String) -> some View {
    Text(verbatim: text).typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .multilineTextAlignment(alignment == .trailing ? .trailing : .leading)
      .fixedSize(horizontal: false, vertical: true)
  }
}

/// A message that the host never took: that it was not sent, why, and what to do next.
struct NotSentLine: View {
  let notice: Client.NotSentNotice
  var alignment: HorizontalAlignment = .leading
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: alignment, spacing: theme.space(0.5)) {
      FlowLayout(gap: theme.space(2), lineGap: 0) {
        HStack(spacing: theme.space(1)) {
          IconView(.warning, size: 12).accessibilityHidden(true)
          Text(verbatim: words(.transcriptNotSent))
        }
        .foregroundStyle(theme.colors.error)
        .frame(minHeight: 24)
        if transcript.canRetry {
          TranscriptLink(.transcriptRetry) { transcript.calls.actions.retry?(notice.id) }
        }
        if notice.isEditable, transcript.canEdit {
          TranscriptLink(.transcriptEdit) { transcript.calls.actions.edit?(notice.id) }
        }
      }
      if !notice.reason.isEmpty {
        Text(verbatim: notice.reason).foregroundStyle(theme.colors.textSecondary)
          .multilineTextAlignment(alignment == .trailing ? .trailing : .leading)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .typeStyle(theme.type.supporting)
  }
}

/// An action in words, as a link among them.
struct TranscriptLink: View {
  let key: LabelKey
  let action: () -> Void
  @Environment(\.theoremTheme) private var theme

  init(_ key: LabelKey, action: @escaping () -> Void) {
    self.key = key
    self.action = action
  }

  var body: some View {
    Button(action: action) {
      Text(verbatim: words(key)).underline().foregroundStyle(theme.colors.text)
        .frame(minHeight: 24)
        .touchTarget(24)
    }
    .buttonStyle(PressableRowStyle())
  }
}

/// When a message came: how long ago, counted while it shows.
struct MessageTime: View {
  /// Milliseconds since 1970.
  let at: Double
  let isShown: Bool
  @State private var now = Date()
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let date = Date(timeIntervalSince1970: at / 1000)
    let ago = Self.words(from: date, to: now)
    let full = date.formatted(
      Date.FormatStyle(date: .long, time: .shortened, locale: Formats.locale))
    Text(verbatim: ago).typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(theme.colors.textSecondary)
      .lineLimit(1)
      .fixedSize()
      .help(full)
      .accessibilityLabel(
        TheoremUI.words(
          .astryxTimestampRelativeLabel, ["relative": .string(ago), "date": .string(full)])
      )
      .task(id: isShown) {
        while isShown, !Task.isCancelled {
          now = Date()
          let age = now.timeIntervalSince(date)
          let wait = age < 3_600 ? 30 : age < 86_400 ? 60 : 300
          try? await Task.sleep(for: .seconds(wait))
        }
      }
  }

  static func words(from date: Date, to now: Date) -> String {
    let age = now.timeIntervalSince(date)
    guard age >= 60 else { return TheoremUI.words(.transcriptNow) }
    let count: (Double) -> Int = { -Int(min(age / $0, 1e6)) }
    let parts =
      switch age {
      case ..<3_600: DateComponents(minute: count(60))
      case ..<86_400: DateComponents(hour: count(3_600))
      case ..<2_592_000: DateComponents(day: count(86_400))
      case ..<31_536_000: DateComponents(month: count(2_592_000))
      default: DateComponents(year: count(31_536_000))
      }
    let writer = RelativeDateTimeFormatter()
    writer.locale = Formats.locale
    writer.unitsStyle = .abbreviated
    writer.dateTimeStyle = .numeric
    return writer.localizedString(from: parts)
  }
}

/// What stands under a message: its copy button, its time, and how it fared.
struct MessageChrome: View {
  let sender: ChatMessageSender
  let at: Double
  let copyText: String
  let host: [JSONValue]
  let blocks: () -> [Wire.TranscriptBlock]
  var status: Client.UserStatus?
  var notice: Client.TurnNotice?
  var notSent: Client.NotSentNotice?
  var usage: Client.TurnUsage?
  @Environment(\.messageReveal) private var reveal
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let notSent {
      NotSentLine(notice: notSent, alignment: side)
    } else {
      let isShown = reveal?.isShown ?? true
      FlowLayout(gap: theme.space(1), lineGap: 0) {
        if sender == .assistant { copy }
        MessageTime(at: at, isShown: isShown)
        if let details = transcript.slots.details {
          details(ChatMessageDetails(sender: sender, blocks: blocks(), host: host))
        }
        if sender == .user { copy }
        if let notice {
          dot
          NoticeLine(notice: notice, alignment: side)
        } else {
          if let usage {
            dot
            Text(verbatim: shared("") { try Client.usageLine(usage) })
              .typeStyle(theme.type.supporting, tabular: true)
              .foregroundStyle(theme.colors.textSecondary)
          }
          if let status {
            dot
            DeliveryMark(status: status)
          }
        }
      }
      .opacity(isShown ? 1 : 0)
      .allowsHitTesting(isShown)
      .animation(.easeInOut(duration: 0.16), value: isShown)
    }
  }

  private var side: HorizontalAlignment { sender == .user ? .trailing : .leading }

  private var dot: some View {
    Text(verbatim: "·").typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary).accessibilityHidden(true)
  }

  @ViewBuilder private var copy: some View {
    if copyText.contains(where: { !$0.isWhitespace }) {
      CopyButton(
        text: copyText, label: words(.transcriptCopy), copiedLabel: words(.transcriptCopied),
        size: 12)
    }
  }
}

/// Whether a message shows its copy button and time.
@MainActor @Observable final class MessageReveal {
  var isHovered = false
  var isTapped = false
  var isFocused = false
  var isFresh = false
  var isRead = false
  var isShown: Bool { isHovered || isTapped || isFocused || isFresh || isRead }

  nonisolated init(isFresh: Bool) { _isFresh = isFresh }
}

private struct MessageRevealKey: EnvironmentKey {
  static let defaultValue: MessageReveal? = nil
}

extension EnvironmentValues {
  var messageReveal: MessageReveal? {
    get { self[MessageRevealKey.self] }
    set { self[MessageRevealKey.self] = newValue }
  }
}

/// Shows a message's details while the person points at it, after a tap, while a key's focus is in
/// it, and for four seconds after it lands or its status changes.
struct RevealsDetails: ViewModifier {
  let isNewest: Bool
  let status: Client.UserStatus?
  @State private var reveal: MessageReveal
  @State private var seen: Client.UserStatus?
  @State private var isMounted = false
  @FocusState private var hasFocus: Bool
  @Environment(\.accessibilityVoiceOverEnabled) private var hasVoiceOver
  @Environment(\.accessibilitySwitchControlEnabled) private var hasSwitchControl

  init(isNewest: Bool, status: Client.UserStatus? = nil) {
    self.isNewest = isNewest
    self.status = status
    _reveal = State(initialValue: MessageReveal(isFresh: isNewest || status != nil))
  }

  func body(content: Content) -> some View {
    content
      .environment(\.messageReveal, reveal)
      .contentShape(Rectangle())
      .onHover { reveal.isHovered = $0 }
      .onTapGesture { reveal.isTapped.toggle() }
      .focused($hasFocus)
      .onChange(of: hasFocus) { reveal.isFocused = $1 }
      .onChange(of: hasVoiceOver || hasSwitchControl, initial: true) { reveal.isRead = $1 }
      .task(id: status) {
        let isNews = !isMounted || (status != nil && status != seen)
        (isMounted, seen) = (true, status)
        if isNews, isNewest || status != nil { reveal.isFresh = true }
        guard reveal.isFresh else { return }
        try? await Task.sleep(for: .seconds(4))
        if !Task.isCancelled { reveal.isFresh = false }
      }
  }
}
