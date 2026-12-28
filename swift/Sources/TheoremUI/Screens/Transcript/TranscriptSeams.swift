import SwiftUI
import TheoremWire

/// The rows of a transcript, one under the other. The view around it scrolls.
public struct ChatTranscript: View {
  private let rows: [Client.ChatRow]

  public init(
    _ rows: [Client.ChatRow], actions: ChatTranscriptActions = ChatTranscriptActions(),
    slots: ChatTranscriptSlots = ChatTranscriptSlots(), look: ChatTranscriptLook = ChatTranscriptLook()
  ) { self.rows = rows }
  public var body: some View { EmptyView() }
}

/// What the person can do in a transcript. A control without its action does not show.
public struct ChatTranscriptActions {
  public var retry: (@MainActor (_ id: String) -> Void)?
  public var edit: (@MainActor (_ id: String) -> Void)?
  public var resolveGate: (@MainActor (GateAnswer) -> Void)?
  public init() {}
}

/// What an app draws of its own in a transcript.
public struct ChatTranscriptSlots {
  public init() {}
}

/// How a transcript looks, beyond what the rows say.
public struct ChatTranscriptLook {
  public var density = MarkdownView.Density.regular
  /// Whether a call opens on what it ran with and what came back.
  public var showToolData = true
  /// The shape of pictures that the model makes, as width over height.
  public var imageAspectRatio: Double?
  public var detectsCodeLanguage = false
  public init() {}
}

/// The transcript of a chat: it scrolls, keeps to the end while a reply streams, and loads earlier
/// messages near its top.
public struct TheoremChatTranscript: View {
  private let chat: ChatController
  public init(
    _ chat: ChatController, slots: ChatTranscriptSlots = ChatTranscriptSlots(),
    look: ChatTranscriptLook = ChatTranscriptLook()
  ) { self.chat = chat }
  public var body: some View { EmptyView() }
}

/// Any JSON as a person reads it, with the JSON itself one press away.
struct ShapedData<Lead: View>: View {
  init(
    _ value: JSONValue, title: String, ledKeys: [String] = [], @ViewBuilder lead: () -> Lead
  ) {}
  var body: some View { EmptyView() }
}
extension ShapedData where Lead == EmptyView {
  init(_ value: JSONValue, title: String) { self.init(value, title: title) { EmptyView() } }
}

/// What a tool gave back, as figures, charts, tables and pictures.
struct ToolResult: View {
  init(_ output: JSONValue, parts: [Client.ResultMedia] = []) {}
  var body: some View { EmptyView() }
}

/// A tool that waits for the person: an approval, or a sign-in.
struct ToolGateCard: View {
  init(_ gate: Client.GatedToolContext, answering: Client.AnsweringGate? = nil, showsInput: Bool = true, onAnswer: @escaping (GateAnswer) -> Void) {}
  var body: some View { EmptyView() }
}
