import SwiftUI

/// Why the call failed, such as a microphone that is not allowed, and that its session ended. Draw
/// it in a call view of your own. It draws nothing while there is nothing to say.
public struct LiveNotices: View {
  private let call: LiveCallController
  public init(_ call: LiveCallController) { self.call = call }

  public var body: some View {
    if let failure = call.state.failure {
      LiveBanner(text: failure.error, isError: true)
    }
    if let ended = call.state.sessionEnded {
      LiveBanner(text: ended, isError: false)
    }
  }
}

private struct LiveBanner: View {
  let text: String
  let isError: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
      IconView(isError ? .error : .info, size: 16)
        .foregroundStyle(isError ? theme.colors.textError : theme.colors.textInfo)
        .accessibilityHidden(true)
      Text(verbatim: text)
        .typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.text)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .padding(theme.space(3))
    .background(
      isError ? theme.colors.errorMuted : theme.colors.infoMuted,
      in: RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
    )
    .accessibilityElement(children: .combine)
    .onChange(of: text, initial: true) {
      AccessibilityNotification.Announcement(text).post()
    }
  }
}
