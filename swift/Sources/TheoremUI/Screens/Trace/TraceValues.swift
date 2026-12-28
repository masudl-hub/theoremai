import SwiftUI
import Theorem
import TheoremWire

/// What a span recorded, as rows of a name and a value.
struct TraceEntryList: View {
  let entries: [Client.TraceEntry]
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if !entries.isEmpty {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in row(entry) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  @ViewBuilder private func row(_ entry: Client.TraceEntry) -> some View {
    let isLarge = growth > 1.5
    let layout =
      isLarge
      ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
      : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: theme.space(3)))
    let line = layout {
      Text(verbatim: entry.label)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .frame(width: isLarge ? nil : 120 * growth, alignment: .leading)
      TraceValue(value: entry.value).frame(maxWidth: .infinity, alignment: .leading)
    }
    if entry.value.hasControls {
      line.accessibilityElement(children: .contain)
    } else {
      line.accessibilityElement(children: .combine)
    }
  }
}

extension Client.TraceReadValue {
  /// Whether something in the value can be pressed, so that VoiceOver must reach inside it.
  fileprivate var hasControls: Bool {
    switch self {
    case .stored, .groups: true
    default: false
    }
  }
}

private struct TraceValue: View {
  let value: Client.TraceReadValue
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch value {
    case .option(let option):
      plain(option.label).help(option.doc).accessibilityHint(option.doc)
    case .text(let text): plain(text.text).textSelection(.enabled)
    case .time(let time):
      plain(
        Date(timeIntervalSince1970: time.ms / 1000).formatted(
          .dateTime.year().month().day().hour().minute().second().locale(Formats.locale)))
    case .flag(let flag): plain(words(flag.isOn ? .panelTraceYes : .panelTraceNo))
    case .number(let number): plain(written(number.value, number.unit))
    case .list(let list): plain(Formats.list(list.items)).textSelection(.enabled)
    case .groups(let nested):
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ForEach(Array(nested.groups.enumerated()), id: \.offset) { _, group in
          TraceEntryList(entries: group)
        }
      }
    case .stored(let stored): StoredText(stored: stored)
    case .unknown: EmptyView()
    }
  }

  private func written(_ value: Double, _ unit: Client.TraceNumberUnit) -> String {
    switch unit {
    case .usd: Formats.usd(value)
    case .duration: Formats.duration(value)
    default: Formats.number(value)
    }
  }

  private func plain(_ text: String) -> some View {
    Text(verbatim: text)
      .typeStyle(theme.type.body, tabular: true)
      .foregroundStyle(theme.colors.text)
      .fixedSize(horizontal: false, vertical: true)
  }
}

/// A value as it was stored, which can be long, so it shows when it is asked for.
private struct StoredText: View {
  let stored: Client.TraceReadValueStored
  @State private var isShown = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Button {
        isShown.toggle()
      } label: {
        Text(verbatim: words(isShown ? .panelTraceHideText : .panelTraceShowText))
      }
      .buttonStyle(TheoremButtonStyle(.ghost))
      .padding(.leading, -theme.space(3))
      if isShown {
        CodeBlock(stored.code, language: stored.language.rawValue, labels: .screens, size: .small)
      }
    }
  }
}
