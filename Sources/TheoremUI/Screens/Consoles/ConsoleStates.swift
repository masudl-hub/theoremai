import SwiftUI
import Theorem
import TheoremWire

/// What a console shows until the host has said what it takes, and when the host does not answer.
struct Described<Interface, Content: View>: View {
  let iface: Interface?
  let failure: Client.ClientFailure?
  @ViewBuilder let content: (Interface) -> Content

  var body: some View {
    if let failure {
      PaneFailure(title: failure.error).frame(maxWidth: .infinity, maxHeight: .infinity)
    } else if let iface {
      content(iface)
    } else {
      PaneLoading(label: words(.chatLoading)).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

/// A wait with a clock that started at `startedAt`, in milliseconds since 1970.
struct ClockedLoading: View {
  let label: String
  let startedAt: Double?

  var body: some View {
    if let startedAt {
      PaneLoading(label: label, since: Date(timeIntervalSince1970: startedAt / 1_000)) { seconds in
        shared("") { try Client.liveDuration(seconds * 1_000) }
      }
    } else {
      PaneLoading(label: label)
    }
  }
}

/// What a console got back, dimmed while the next one runs, over one quiet line for the model, the
/// time, the tokens and the cost.
struct ResultStack<Content: View>: View {
  let meta: Client.ResultMetaResult
  let isStale: Bool
  @ViewBuilder let content: Content
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    ArrivalStream {
      VStack(alignment: .leading, spacing: theme.space(3)) {
        content
        Text(verbatim: shared("") { try Client.resultMeta(meta) })
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
          .fixedSize(horizontal: false, vertical: true)
          .arrives("meta")
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .opacity(isStale ? 0.5 : 1)
      .animation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion), value: isStale)
    }
    .id(meta.elapsedMs ?? 0)
  }
}

/// A share of one as a bar. The lead is in the clear colour, and the others in its shade.
struct ShareBar: View {
  let share: Double
  let isLead: Bool
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    GeometryReader { room in
      RoundedRectangle(cornerRadius: 4, style: .circular)
        .fill(theme.charts.style(isLead ? .clear : .shade2, in: scheme))
        .frame(width: room.size.width * CGFloat(min(max(share, 0.01), 1)))
    }
    .frame(height: 12)
    .accessibilityHidden(true)
  }
}
