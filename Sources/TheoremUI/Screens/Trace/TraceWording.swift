import SwiftUI
import Theorem
import TheoremWire

/// How the trace words its numbers.
@MainActor enum TraceWording {
  static func offset(_ milliseconds: Double) -> String {
    words(.panelTraceOffset, ["duration": .string(Formats.duration(milliseconds))])
  }

  /// The parts that there are, with the trace's separator between them.
  static func joined(_ parts: [String?]) -> String {
    parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: words(.panelTraceSeparator))
  }

  static func sum(_ sum: Client.TraceSum, _ format: (Double) -> String) -> String {
    atLeast(format(sum.value), isComplete: sum.complete)
  }

  static func sum(_ sum: Client.TraceTokenSum, _ format: (Double) -> String) -> String {
    let value = format(sum.value)
    return atLeast(
      sum.estimated ? words(.panelTraceAbout, ["value": .string(value)]) : value,
      isComplete: sum.complete)
  }

  private static func atLeast(_ value: String, isComplete: Bool) -> String {
    isComplete ? value : words(.panelTraceAtLeast, ["value": .string(value)])
  }
}

extension Client.TraceActor {
  var icon: TheoremIcon {
    switch self {
    case .host: .spanHost
    case .user: .spanUser
    case .tool: .spanTool
    case .error: .spanError
    case .model: .spanModel
    case .theorem, .unknown: .spanTheorem
    }
  }

  var fill: ChartFill {
    switch self {
    case .model: .clear
    case .tool: .hatch
    case .host: .shade1
    case .theorem, .unknown: .shade2
    case .user: .shade3
    case .error: .failed
    }
  }
}

/// A short word in a colour of its own, such as how a step ended or whose message it is.
struct WordTag: View {
  enum Tone { case neutral, info, warning, error, red, orange, yellow, blue }

  private let label: String
  private let tone: Tone
  private let icon: TheoremIcon?
  @Environment(\.theoremTheme) private var theme

  init(_ label: String, tone: Tone = .neutral, icon: TheoremIcon? = nil) {
    self.label = label
    self.tone = tone
    self.icon = icon
  }

  var body: some View {
    HStack(spacing: theme.space(1)) {
      if let icon { IconView(icon, size: 12) }
      Text(verbatim: label).typeStyle(theme.type.supporting.with(weight: .medium))
    }
    .foregroundStyle(ink)
    .padding(.horizontal, theme.space(1.5))
    .padding(.vertical, theme.space(0.5))
    .background(fill, in: RoundedRectangle(cornerRadius: theme.radius.inner))
    .accessibilityElement(children: .combine)
  }

  private var ink: ThemeColor {
    switch tone {
    case .neutral: theme.colors.textSecondary
    case .info: theme.colors.textInfo
    case .warning: theme.colors.textWarning
    case .error: theme.colors.textError
    case .red: theme.colors.tagRedText
    case .orange: theme.colors.tagOrangeText
    case .yellow: theme.colors.tagYellowText
    case .blue: theme.colors.tagBlueText
    }
  }

  // why: The full mute of a tone is too strong under its own text in light.
  private var fill: AnyShapeStyle {
    switch tone {
    case .neutral: AnyShapeStyle(theme.colors.neutral)
    case .info: AnyShapeStyle(theme.colors.infoMuted.opacity(0.5))
    case .warning: AnyShapeStyle(theme.colors.warningMuted.opacity(0.5))
    case .error: AnyShapeStyle(theme.colors.errorMuted.opacity(0.5))
    case .red: AnyShapeStyle(theme.colors.tagRed)
    case .orange: AnyShapeStyle(theme.colors.tagOrange)
    case .yellow: AnyShapeStyle(theme.colors.tagYellow)
    case .blue: AnyShapeStyle(theme.colors.tagBlue)
    }
  }
}

/// How a step or a turn ended. What it means shows where it is pointed at, and VoiceOver says it.
struct OutcomeTag: View {
  let outcome: Client.TraceOutcome

  var body: some View {
    WordTag(outcome.label, tone: tone)
      .help(outcome.doc ?? outcome.label)
      .accessibilityHint(outcome.doc ?? "")
  }

  private var tone: WordTag.Tone {
    switch outcome.tone {
    case .error: .error
    case .warning: .warning
    case .unknown: .neutral
    }
  }
}

/// One line of a list in the trace: who, what, more about it, and its numbers at the end.
struct TraceRow<Label: View, Detail: View, End: View>: View {
  let icon: TheoremIcon
  var isSelected = false
  var press: (() -> Void)?
  @ViewBuilder let label: Label
  @ViewBuilder let detail: Detail
  @ViewBuilder let end: End
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let press {
      Button(action: press) { face }
        .buttonStyle(PressableRowStyle())
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    } else {
      face.accessibilityElement(children: .combine)
    }
  }

  private var face: some View {
    HStack(alignment: .top, spacing: theme.space(2)) {
      IconView(icon, size: 16)
        .foregroundStyle(theme.colors.iconSecondary)
        .padding(.top, 2)
      // Large text needs the whole width, so the numbers go under it.
      let isLarge = growth > 1.5
      let layout =
        isLarge
        ? AnyLayout(VStackLayout(alignment: .leading, spacing: theme.space(1)))
        : AnyLayout(HStackLayout(alignment: .top, spacing: theme.space(3)))
      layout {
        VStack(alignment: .leading, spacing: theme.space(0.5)) {
          label
          detail
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        VStack(alignment: isLarge ? .leading : .trailing, spacing: 0) { end }
          .fixedSize(horizontal: !isLarge, vertical: true)
      }
    }
    .multilineTextAlignment(.leading)
    .padding(.horizontal, theme.space(2))
    .padding(.vertical, theme.space(2))
    .frame(minHeight: rowHeight)
    .background(
      isSelected ? theme.colors.hovered : ThemeColor(.clear),
      in: RoundedRectangle(cornerRadius: theme.radius.element))
  }

  private var rowHeight: CGFloat? {
    #if os(iOS)
      press == nil ? nil : 44
    #else
      nil
    #endif
  }
}

/// The time a step took, and its cost where it told one.
struct TraceMeasure: View {
  let durationMs: Double
  let cost: String?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: Formats.duration(durationMs))
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(theme.colors.text)
    if let cost {
      Text(verbatim: cost)
        .typeStyle(theme.type.supporting, tabular: true)
        .foregroundStyle(theme.colors.textSecondary)
    }
  }
}

/// How long after the turn began something was.
struct TraceOffset: View {
  let milliseconds: Double
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: TraceWording.offset(milliseconds))
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(theme.colors.textSecondary)
  }
}

/// A titled part of the trace.
struct TraceBlock<Content: View>: View {
  let title: String
  @ViewBuilder let content: Content
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      Text(verbatim: title)
        .typeStyle(theme.type.body.with(weight: .semibold))
        .foregroundStyle(theme.colors.text)
        .accessibilityAddTraits(.isHeader)
      content
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
