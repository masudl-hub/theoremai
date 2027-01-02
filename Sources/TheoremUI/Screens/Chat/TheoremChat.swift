import SwiftUI
import Theorem

/// A whole chat with a profile: the transcript, the composer, approvals, questions and the trace.
///
/// ```swift
/// @State private var chat = ChatController(HostConnection(baseURL: server))
/// var body: some View { TheoremChat(chat) }
/// ```
///
/// Keep the controller in a `@State`. The profile, the conversation to resume and how the
/// transcript reads are in its `settings`.
public struct TheoremChat<EmptyState: View>: View {
  private let chat: ChatController
  private let composer: ComposerOptions?
  private let slots: ChatTranscriptSlots
  private let look: ChatTranscriptLook
  private let isTraceOpen: Binding<Bool>?
  private let toolMedia: Client.ToolMediaShown
  private let media: ToolMediaAddresses?
  private let emptyState: EmptyState

  /// - Parameters:
  ///   - composer: how the composer works. Nil leaves it out: the app sends with
  ///     `ChatController.sendText`.
  ///   - slots: what the app draws of its own in the transcript.
  ///   - look: how the transcript looks.
  ///   - isTraceOpen: opens the trace from the app's own control. Left out, a profile that records
  ///     traces has a button for it.
  ///   - toolMedia: which files of tools show.
  ///   - media: the addresses of files that tools name. Keep it in a `@State`.
  ///   - emptyState: what shows over the composer before the first message.
  public init(
    _ chat: ChatController, composer: ComposerOptions? = ComposerOptions(),
    slots: ChatTranscriptSlots = ChatTranscriptSlots(),
    look: ChatTranscriptLook = ChatTranscriptLook(), isTraceOpen: Binding<Bool>? = nil,
    toolMedia: Client.ToolMediaShown = .sent, media: ToolMediaAddresses? = nil,
    @ViewBuilder emptyState: () -> EmptyState
  ) {
    self.chat = chat
    self.composer = composer
    self.slots = slots
    self.look = look
    self.isTraceOpen = isTraceOpen
    self.toolMedia = toolMedia
    self.media = media
    self.emptyState = emptyState()
  }

  public var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .theoremSurface(toolMedia: toolMedia, media: media)
      .task(id: ObjectIdentifier(chat)) { await chat.followWhileShown() }
  }

  @ViewBuilder private var content: some View {
    switch chat.state.described {
    case .ready:
      ChatBody(chat: chat, composer: composer, slots: slots, look: look) { emptyState }
        .theoremTrace(chat.traces, iface: chat.state.iface, isOpen: isTraceOpen)
    case .live:
      PaneFailure(
        title: words(.chatLiveUnsupportedTitle),
        message: words(.chatLiveUnsupportedDescription))
    case .error:
      PaneFailure(title: chat.state.describeFailure?.error ?? "")
    case .loading, .unknown: PaneLoading(label: words(.chatLoading))
    }
  }
}

extension TheoremChat where EmptyState == ChatGreeting {
  /// A chat that greets with the profile's handle and a prompt.
  public init(
    _ chat: ChatController, composer: ComposerOptions? = ComposerOptions(),
    slots: ChatTranscriptSlots = ChatTranscriptSlots(),
    look: ChatTranscriptLook = ChatTranscriptLook(), isTraceOpen: Binding<Bool>? = nil,
    toolMedia: Client.ToolMediaShown = .sent, media: ToolMediaAddresses? = nil
  ) {
    self.init(
      chat, composer: composer, slots: slots, look: look, isTraceOpen: isTraceOpen,
      toolMedia: toolMedia, media: media
    ) { ChatGreeting(chat) }
  }
}

/// The profile's handle and a prompt, over the composer of a chat with no messages.
public struct ChatGreeting: View {
  private let chat: ChatController
  @Environment(\.theoremTheme) private var theme

  public init(_ chat: ChatController) { self.chat = chat }

  public var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      if let handle = chat.state.iface?.handle {
        Text(verbatim: words(.agentHandle, ["handle": .string(handle)]))
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
      Text(verbatim: words(.chatGreeting))
        .typeStyle(theme.type.headings[0])
        .foregroundStyle(theme.colors.text)
        .accessibilityAddTraits(.isHeader)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// The composer keeps its place in the tree, so the keyboard stays up while it moves from the middle
/// to the bottom with the first message.
private struct ChatBody<EmptyState: View>: View {
  let chat: ChatController
  let composer: ComposerOptions?
  let slots: ChatTranscriptSlots
  let look: ChatTranscriptLook
  @ViewBuilder let emptyState: EmptyState
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var isCalm

  /// As the web chat has it. A phone keeps room of its own under that.
  private static var underDock: CGFloat {
    #if os(macOS)
      6
    #else
      3
    #endif
  }

  private var isLanding: Bool { chat.state.blocks.isEmpty && chat.state.streamBlocks.isEmpty }

  var body: some View {
    VStack(spacing: 0) {
      if isLanding {
        Spacer(minLength: 0)
        ViewThatFits(in: .vertical) {
          emptyState
          ScrollView { emptyState }
        }
        .inReadingColumn()
        .padding(.horizontal, theme.space(3))
        .padding(.bottom, theme.space(composer == nil ? 0 : 8))
        .layoutPriority(1)
        .transition(.opacity)
      } else {
        TheoremChatTranscript(chat, slots: slots, look: look).transition(.opacity)
      }
      dock
        .inReadingColumn()
        .padding(.horizontal, theme.space(3))
        // An app with a composer of its own gives the room under the transcript itself.
        .padding(.bottom, composer == nil ? 0 : theme.space(Self.underDock))
        .layoutPriority(2)
      if isLanding { Spacer(minLength: 0) }
    }
    .animation(isCalm ? nil : .smooth(duration: 0.35), value: isLanding)
  }

  @ViewBuilder private var dock: some View {
    if let composer {
      TheoremChatComposer(chat, options: composer)
    } else if look.showsFailure, let failure = chat.state.failure {
      FailureNote(text: failure.error)
    }
  }
}

/// Why the last turn failed, where a chat without a composer has no other place for it.
private struct FailureNote: View {
  let text: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
      IconView(.paneError, size: 16).accessibilityHidden(true)
      Text(verbatim: text).typeStyle(theme.type.body).frame(
        maxWidth: .infinity, alignment: .leading)
    }
    .foregroundStyle(theme.colors.error)
    .padding(theme.space(3))
    .background(
      theme.colors.errorMuted, in: .rect(cornerRadius: theme.radius.container, style: .circular)
    )
    .accessibilityElement(children: .combine)
    .onAppear { AccessibilityNotification.Announcement(text).post() }
  }
}
