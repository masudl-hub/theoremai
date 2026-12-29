import SwiftUI
import Theorem
import TheoremWire

/// An icon, a title and a line of text in the middle of an empty place.
public struct PaneState<Actions: View>: View {
  private let icon: TheoremIcon?
  private let iconColor: ThemeColor?
  private let title: String
  private let message: String?
  private let actions: Actions
  @Environment(\.theoremTheme) private var theme

  public init(
    icon: TheoremIcon? = nil, iconColor: ThemeColor? = nil, title: String, message: String? = nil,
    @ViewBuilder actions: () -> Actions
  ) {
    self.icon = icon
    self.iconColor = iconColor
    self.title = title
    self.message = message
    self.actions = actions()
  }

  public var body: some View {
    VStack(spacing: theme.space(3)) {
      if let icon {
        IconView(icon, size: 28)
          .foregroundStyle(iconColor ?? theme.colors.iconSecondary)
          .accessibilityHidden(true)
      }
      VStack(spacing: theme.space(1)) {
        Text(verbatim: title)
          .typeStyle(theme.type.large.with(weight: .semibold))
          .foregroundStyle(theme.colors.text)
          .accessibilityAddTraits(.isHeader)
        if let message, !message.isEmpty {
          Text(verbatim: message)
            .typeStyle(theme.type.body)
            .foregroundStyle(theme.colors.textSecondary)
        }
      }
      .multilineTextAlignment(.center)
      .fixedSize(horizontal: false, vertical: true)
      FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) { actions }
        .fixedSize(horizontal: false, vertical: true)
    }
    .frame(maxWidth: 480)
    .padding(theme.space(4))
    .frame(maxWidth: .infinity)
  }
}

extension PaneState where Actions == EmptyView {
  public init(
    icon: TheoremIcon? = nil, iconColor: ThemeColor? = nil, title: String, message: String? = nil
  ) {
    self.init(icon: icon, iconColor: iconColor, title: title, message: message) { EmptyView() }
  }
}

/// What a place shows where it failed, with what can be done about it.
public struct PaneFailure<Actions: View>: View {
  private let title: String
  private let message: String?
  private let actions: Actions

  public init(title: String, message: String? = nil, @ViewBuilder actions: () -> Actions) {
    self.title = title
    self.message = message
    self.actions = actions()
  }

  public var body: some View {
    PaneState(icon: .paneError, title: title, message: message) { actions }
  }
}

extension PaneFailure where Actions == EmptyView {
  public init(title: String, message: String? = nil) {
    self.init(title: title, message: message) { EmptyView() }
  }
}

/// A spinner that comes only where the wait is long enough to see, with how long it has been.
public struct PaneLoading: View {
  private let label: String
  private var since: Date { given ?? start }
  private let format: ((TimeInterval) -> String)?
  /// When it first showed, for a place that does not say since when it waits.
  @State private var start = Date.now
  private let given: Date?
  @State private var isShown = false
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  /// `format` writes the seconds since `since`.
  public init(label: String, since: Date, format: @escaping (TimeInterval) -> String) {
    self.label = label
    self.given = since
    self.format = format
  }

  /// A spinner that does not say how long it has been.
  public init(label: String) {
    self.label = label
    self.given = nil
    self.format = nil
  }

  public var body: some View {
    VStack(spacing: theme.space(3)) {
      ProgressView().controlSize(.large).accessibilityHidden(true)
      Text(verbatim: label).typeStyle(theme.type.body)
      if let format {
        TimelineView(.periodic(from: since, by: 1)) { time in
          Text(verbatim: format(max(0, time.date.timeIntervalSince(since))))
            .typeStyle(theme.type.supporting, tabular: true)
        }
        .accessibilityHidden(true)
      }
    }
    .multilineTextAlignment(.center)
    .foregroundStyle(theme.colors.textSecondary)
    .padding(theme.space(4))
    .frame(maxWidth: .infinity)
    .opacity(isShown || isStill ? 1 : 0)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(.updatesFrequently)
    .task(id: since) {
      let quiet = shared(300) { try Client.quietWaitMs } / 1000
      let left = quiet - Date.now.timeIntervalSince(since)
      isShown = left <= 0
      if left > 0 { try? await Task.sleep(for: .seconds(min(left, quiet))) }
      if !Task.isCancelled { isShown = true }
    }
  }
}
