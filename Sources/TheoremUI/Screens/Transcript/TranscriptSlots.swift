import SwiftUI
import TheoremWire

/// What the person can do in a transcript. A control without its action does not show.
public struct ChatTranscriptActions: Sendable {
  /// Sends a message again that the host did not take.
  public var retry: (@MainActor (_ id: String) -> Void)?
  /// Puts a message that the host did not take back in the composer.
  public var edit: (@MainActor (_ id: String) -> Void)?
  /// Answers the tool that waits: an approval, or a sign-in.
  public var resolveGate: (@MainActor (GateAnswer) -> Void)?
  public init() {}
}

/// How a transcript looks, beyond what the rows say.
public struct ChatTranscriptLook: Sendable, Equatable {
  public var density = MarkdownView.Density.regular
  /// Whether a call opens on what it ran with and what came back.
  public var showToolData = true
  /// The shape of pictures that the model makes, as width over height.
  public var imageAspectRatio: Double?
  /// Whether the pictures of a reply show large, at their own shape, as for a profile that makes
  /// pictures. Left out, they do where `imageAspectRatio` is set.
  public var showsLargePictures: Bool?
  /// Whether a code block with no language is coloured as the language it looks like.
  public var detectsCodeLanguage = false
  /// What draws a failed message and a failed call. The theme's error colour when left out.
  public var failureColor: ThemeColor?
  /// Whether a chat without a composer says why its last turn failed. Off for an app that says so in
  /// a composer of its own.
  public var showsFailure = true
  /// The room under the last message. Four steps of the theme's spacing when left out.
  public var roomAtEnd: CGFloat?
  /// How much higher the button that goes to the end stands, to clear what an app draws there.
  public var endButtonLift: CGFloat = 0
  /// The profile's own words, which a card's answers are read in.
  public var labels: Client.Labels?
  public init() {}

  var drawsLargePictures: Bool { showsLargePictures ?? (imageAspectRatio != nil) }
}

/// Who a message is from.
public enum ChatMessageSender: Sendable, Hashable { case user, assistant }

/// A reply, for what an app draws at its end.
public struct ChatReply: Sendable {
  public let blocks: [Wire.TranscriptBlock]
  /// The app's own values on the blocks, in order.
  public let host: [JSONValue]
  public let isStreaming: Bool
}

/// A message, for what an app draws beside its time.
public struct ChatMessageDetails: Sendable {
  public let sender: ChatMessageSender
  public let blocks: [Wire.TranscriptBlock]
  public let host: [JSONValue]
}

/// One part of a message, for what an app draws under it.
public struct ChatMessagePart: Sendable {
  public let sender: ChatMessageSender
  /// The blocks that the part draws.
  public let blocks: [Wire.TranscriptBlock]
  /// All blocks of the message.
  public let message: [Wire.TranscriptBlock]
  public let isStreaming: Bool
}

/// The name over a reply.
public struct ChatReplyName: Sendable {
  public let handle: String
  public let isStreaming: Bool
}

/// Tool calls that stand side by side.
public struct ChatToolCalls: Sendable {
  public let calls: [Client.ToolCallRow]
  public let isStreaming: Bool
}

/// A sign-in in a reply: one that waits, or one that is done.
public enum ChatSignIn: Sendable {
  case asking(Asking)
  case signedIn(tool: Client.ToolCall, Wire.SignedIn)

  public struct Asking: Sendable {
    public let tool: Client.ToolCall
    public let challenge: Wire.AuthChallenge
    /// The answer on its way.
    public let answering: SignInAnswer?
    /// Answers the call: signed in, with a key or without, or `.deny`. Nil where the transcript
    /// takes no answers.
    public let answer: (@MainActor (GateAnswer) -> Void)?
  }
}

/// A card's answers.
public struct ChatAskAnswers: Sendable {
  public let tool: Client.ToolCall
  public let card: Client.AskCard
  public let response: Wire.AskResponse
  public let files: [Client.SentFile]
  public let delivery: Client.AskDelivery
}

/// The sources of a reply.
public struct ChatSources: Sendable {
  public let citations: [Client.SourceCitation]
  public let blocks: [Client.CitationBlock]
  /// All blocks of the reply.
  public let message: [Wire.TranscriptBlock]
  public let isStreaming: Bool
}

/// Text that a reply writes in Markdown.
public struct ChatMarkdown: Sendable {
  public let text: String
  public let isStreaming: Bool
  public let density: MarkdownView.Density
  public let tone: MarkdownView.Tone
}

/// How long a reply works or worked, in words.
public struct ChatWorkStatus: Sendable {
  public let words: String
  public let isStreaming: Bool
}

/// Earlier messages that did not load.
public struct ChatEarlierFailure: Sendable {
  /// Asks for them again.
  public let retry: @MainActor @Sendable () -> Void
}

/// What an app draws of its own in a transcript.
///
/// A slot that is not set draws Theorem's view. A slot that also gets a view gets Theorem's, to
/// keep, to wrap, or to leave out with `AnyView(EmptyView())`.
///
/// ```swift
/// var slots = ChatTranscriptSlots()
/// slots.reply = { reply in AnyView(Feedback(for: reply)) }
/// ```
public struct ChatTranscriptSlots: Sendable {
  /// Under each reply.
  public var reply: (@MainActor (ChatReply) -> AnyView)?
  /// Right after a message's time.
  public var details: (@MainActor (ChatMessageDetails) -> AnyView)?
  /// Under each part of a message.
  public var afterPart: (@MainActor (ChatMessagePart) -> AnyView)?
  /// In place of the name over a reply.
  public var name: (@MainActor (ChatReplyName) -> AnyView)?
  /// In place of a run of tool calls.
  public var toolCalls: (@MainActor (ChatToolCalls) -> AnyView)?
  /// What a tool made for the person to see. Without it, nothing shows. The rows hold such parts
  /// only where the controller's `transcript.drawsRenderables` is on.
  public var clientRenderable: (@MainActor (Client.ClientRenderableBlock) -> AnyView)?
  /// A sign-in that waits or is done.
  public var signIn: (@MainActor (ChatSignIn, AnyView) -> AnyView)?
  /// What the person answered to a card.
  public var askAnswers: (@MainActor (ChatAskAnswers, AnyView) -> AnyView)?
  /// How a picked date, such as `2026-03-14`, reads.
  public var askDate: (@MainActor (String) -> String)?
  /// The sources of a reply.
  public var sources: (@MainActor (ChatSources, AnyView) -> AnyView)?
  /// A voice note, or a sound.
  public var voice: (@MainActor (ChatVoiceNote, AnyView) -> AnyView)?
  /// In place of the reply's text and thoughts.
  public var markdown: (@MainActor (ChatMarkdown) -> AnyView)?
  /// In place of the words that say how long a reply works.
  public var status: (@MainActor (ChatWorkStatus) -> AnyView)?
  /// In place of the line at the top while earlier messages load.
  public var loadingEarlier: (@MainActor () -> AnyView)?
  /// In place of the line at the top when earlier messages did not load.
  public var earlierFailed: (@MainActor (ChatEarlierFailure) -> AnyView)?
  /// The words of the chip for something that the person pointed at in a message. Without it, the
  /// message shows as it was typed.
  public var ref: (@MainActor (Wire.PartRef) -> String)?
  /// What the button that goes to the end stands on, clipped to its shape. The theme's popover
  /// colour when left out. No row draws it, so it does not count as a slot of the rows.
  public var endButtonGround: (@MainActor () -> AnyView)?
  /// Called with how far the messages have scrolled from their top, in points, as they move. No row
  /// draws it, so it does not count as a slot of the rows.
  public var onScroll: (@MainActor (Double) -> Void)?
  public init() {}

  var isEmpty: Bool {
    reply == nil && details == nil && afterPart == nil && name == nil && toolCalls == nil
      && clientRenderable == nil && signIn == nil && askAnswers == nil && askDate == nil
      && sources == nil && voice == nil && markdown == nil && status == nil
      && loadingEarlier == nil && earlierFailed == nil && ref == nil
  }
}

/// What the views of a transcript call back, and the blocks that its rows name. It stays the same
/// object, so new closures draw no row again.
@MainActor final class TranscriptCalls {
  var actions = ChatTranscriptActions()
  var loadEarlier: @MainActor () -> Void = {}
  private var blocks: [Wire.TranscriptBlock] = []
  private var places: [String: Int]?

  nonisolated init() {}

  func use(_ blocks: [Wire.TranscriptBlock]) {
    self.blocks = blocks
    places = nil
  }

  /// The blocks that `ids` name, or those `at` hand where the transcript was given none.
  func blocks(_ ids: [String], at hand: () -> [Wire.TranscriptBlock]) -> [Wire.TranscriptBlock] {
    if blocks.isEmpty { return hand() }
    if places == nil {
      places = Dictionary(
        blocks.enumerated().map { ($1.id ?? "", $0) }, uniquingKeysWith: { first, _ in first })
    }
    return ids.compactMap { places?[$0].map { blocks[$0] } }
  }
}

/// What every view of a transcript reads.
struct TranscriptKit: Equatable, Sendable {
  var slots = ChatTranscriptSlots()
  var look = ChatTranscriptLook()
  var agent: String?
  var canRetry = false
  var canEdit = false
  var canAnswer = false
  var calls = TranscriptCalls()

  // why: Closures do not compare, so a transcript with slots draws its rows again each time.
  static func == (one: Self, other: Self) -> Bool {
    one.slots.isEmpty && other.slots.isEmpty && one.look == other.look && one.agent == other.agent
      && one.canRetry == other.canRetry && one.canEdit == other.canEdit
      && one.canAnswer == other.canAnswer && one.calls === other.calls
  }
}

private struct TranscriptKitKey: EnvironmentKey {
  static let defaultValue = TranscriptKit()
}

private struct ReplyStreamingKey: EnvironmentKey {
  static let defaultValue = false
}

private struct PointerKey: EnvironmentKey {
  #if os(macOS)
    static let defaultValue = true
  #else
    static let defaultValue = false
  #endif
}

extension EnvironmentValues {
  var transcript: TranscriptKit {
    get { self[TranscriptKitKey.self] }
    set { self[TranscriptKitKey.self] = newValue }
  }
  /// Whether the reply being drawn is on its way.
  var isReplyStreaming: Bool {
    get { self[ReplyStreamingKey.self] }
    set { self[ReplyStreamingKey.self] = newValue }
  }
  /// Whether the person can point at something to read more about it. Without a pointer, what React
  /// says in a tooltip is written out.
  var hasPointer: Bool {
    get { self[PointerKey.self] }
    set { self[PointerKey.self] = newValue }
  }
}
