import Foundation
import Observation
import TheoremWire
import os

/// A chat with a profile: the transcript, the reply as it streams, the composer's draft, messages
/// that wait, approvals, and a conversation to resume. `state` is what a screen shows.
///
/// It asks the host for nothing until `follow()` or another method is called.
@MainActor @Observable public final class ChatController {
  /// What the app does for the chat.
  public struct Handlers: Sendable {
    /// Writes a message's ref into its text. The ref's id when left out.
    public var refText: (@Sendable (Wire.PartRef) -> String)?
    /// The id a saved message was sent under, read from the `host` of its blocks.
    public var sentIdOf: (@Sendable (JSONObject) -> String?)?
    /// The app's key for the turn that a block's `host` belongs to: blocks with different keys never
    /// share a turn.
    public var turnKeyOf: (@Sendable (JSONObject) -> String)?
    /// When a block was written, read from its `host`.
    public var turnTimeOf: (@Sendable (JSONObject) -> Date?)?
    /// Orders the blocks that the transcript shows, as to place blocks of the app's own among them.
    /// It runs for each change of the transcript, with all of it, so a long chat pays for it.
    public var placeBlocks: (@Sendable ([Wire.TranscriptBlock]) -> [Wire.TranscriptBlock])?
    /// Each new ref of the conversation. Save the latest to resume the chat later. Nil says that
    /// the host can no longer open the ref, so forget it.
    public var onConversationChange: (@MainActor @Sendable (String?) -> Void)?
    /// The person picked an option. It has the value of every option.
    public var onOptionsChange: (@MainActor @Sendable ([String: String]) -> Void)?
    /// Every event of every turn, also those that the transcript does not show.
    public var onTurnEvent: (@MainActor @Sendable (Wire.ChatLine) -> Void)?

    public init() {}

    fileprivate var names: [String] {
      let all: [(String, Bool)] = [
        ("refText", refText != nil), ("sentIdOf", sentIdOf != nil),
        ("turnKeyOf", turnKeyOf != nil), ("turnTimeOf", turnTimeOf != nil),
        ("placeBlocks", placeBlocks != nil),
        ("onConversationChange", onConversationChange != nil),
        ("onOptionsChange", onOptionsChange != nil), ("onTurnEvent", onTurnEvent != nil),
      ]
      return all.filter(\.1).map(\.0)
    }
  }

  /// What came of the answers to a card of questions.
  public enum Answered: Hashable, Sendable {
    case sent(Client.SentTurn)
    /// Nothing was sent: these do not answer the card.
    case issues([Client.AskIssue])
  }

  public let state = Client.ChatState()
  @ObservationIgnored public let traces = TraceFeed()

  /// The conversation and all that is named `initial…` are read once, before the first use.
  public var settings: Client.ChatSettings { didSet { update() } }
  public var handlers: Handlers { didSet { handlersChanged() } }
  /// The app's own tools, by name.
  public var pageTools: [String: PageTool]? {
    didSet {
      tools.tools = pageTools
      update()
    }
  }

  @ObservationIgnored public var connection: HostConnection { bridge.connection }
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let tools = PageToolBox()
  @ObservationIgnored private let answers: OSAllocatedUnfairLock<Handlers>
  @ObservationIgnored private var echo: DraftEcho<Draft>
  @ObservationIgnored private var files: SetEcho<[ClientFile]>
  @ObservationIgnored private var voice: SetEcho<[ClientFile]>
  @ObservationIgnored private(set) var isFollowed = false
  /// Whether the app called `follow()`, and how many views show the chat.
  @ObservationIgnored private var followsForApp = false
  @ObservationIgnored private var viewers = 0
  /// False in a test of what the chat does while nobody looks at it.
  @ObservationIgnored var followsAtFirstUse = true

  private struct Draft: Equatable, Sendable {
    var text: String
    var parts: [Wire.UserPart]?
  }

  public init(
    _ connection: HostConnection, settings: Client.ChatSettings = Client.ChatSettings(),
    pageTools: [String: PageTool]? = nil, handlers: Handlers = Handlers()
  ) {
    var settings = settings
    settings.endpoint = settings.endpoint ?? connection.endpoints.profile
    (self.settings, self.pageTools, self.handlers) = (settings, pageTools, handlers)
    bridge = ControllerBridge(connection, kind: "chat", follows: false)
    answers = OSAllocatedUnfairLock(initialState: handlers)
    echo = DraftEcho(Draft(text: settings.initialText ?? ""))
    (files, voice) = (SetEcho([]), SetEcho([]))
    tools.tools = pageTools
    state.draftText = settings.initialText ?? ""
  }

  private var has: ControllerBridge.Has { .init(answers: handlers.names, pageTools: tools.names) }

  private func handlersChanged() {
    let handlers = handlers
    answers.withLock { $0 = handlers }
    update()
  }

  private func update() {
    guard bridge.isMade else { return }
    bridge.send("update", .value(ControllerBridge.Merged(settings: settings, has: has)))
  }

  /// The controller in the core, made now if it is not yet.
  private var core: ControllerBridge {
    if bridge.isMade { return bridge }
    let main = MainHearing(self, connection)
    let (tools, answers) = (tools, answers)
    bridge.make(
      settings, has: has,
      .init(
        tell: { name, value in
          if tools.hear(name, value) { return }
          switch name {
          case "change":
            main.hear(value, as: name) { (chat, change: Client.ChatChange) in chat.apply(change) }
          case "trace":
            main.hear(value, as: name) { (chat, record: Wire.TraceRecord) in
              chat.traces.push(record)
            }
          case "onConversationChange":
            main.hear(value, as: name) { (chat, ref: String?) in
              chat.handlers.onConversationChange?(ref)
            }
          case "onOptionsChange":
            main.hear(value, as: name) { (chat, options: [String: String]) in
              chat.handlers.onOptionsChange?(options)
            }
          case "onTurnEvent":
            main.hear(value, as: name) { (chat, line: Wire.ChatLine) in
              chat.handlers.onTurnEvent?(line)
            }
          default: main.report(.uncaught("The chat told \(name), which this app does not know"))
          }
        },
        now: { name, value in
          let handlers = answers.withLock { $0 }
          switch name {
          case "refText":
            let ref = try value.decode(Wire.PartRef.self)
            return try .value(handlers.refText?(ref) ?? ref.id)
          case "sentIdOf":
            guard let id = handlers.sentIdOf?(try value.decode()) else { return .undefined }
            return try .value(id)
          case "turnKeyOf": return try .value(handlers.turnKeyOf?(try value.decode()) ?? "")
          case "turnTimeOf":
            guard let time = handlers.turnTimeOf?(try value.decode()) else { return .undefined }
            return try .value(time.timeIntervalSince1970 * 1000)
          case "placeBlocks":
            guard let place = handlers.placeBlocks else { return .undefined }
            return try .value(place(try value.decode()))
          default: return .undefined
          }
        },
        ask: { _, value in try await tools.answer(value) }))
    if followsAtFirstUse { startFollowing() }
    return bridge
  }

  private func apply(_ change: Client.ChatChange) {
    var rest = change
    (rest.draftText, rest.draftParts, rest.draftVersion) = (nil, nil, nil)
    (rest.pendingFiles, rest.pendingVoice) = (nil, nil)
    state.apply(rest)
    if let told = change.pendingFiles, let now = files.heard({ told.apply(to: &$0) }) {
      state.pendingFiles = now
    }
    if let told = change.pendingVoice, let now = voice.heard({ told.apply(to: &$0) }) {
      state.pendingVoice = now
    }
    var version: Int?
    if let told = change.draftVersion, case .success(let number) = told.result { version = number }
    let draft = echo.heard(version: version) { draft in
      change.draftText?.apply(to: &draft.text)
      change.draftParts?.apply(to: &draft.parts)
    }
    guard let draft else { return }
    if state.draftText != draft.text { state.draftText = draft.text }
    if state.draftParts != draft.parts { state.draftParts = draft.parts }
    state.draftVersion = echo.version
  }

  /// Asks the host for the profile and the conversation, and keeps `state` up to date from here on.
  /// Call it when the chat comes on the screen. A second call does nothing.
  public func follow() {
    followsForApp = true
    _ = core
    startFollowing()
  }

  /// Follows until the task that runs this is cancelled, as when a view goes. The chat stops asking
  /// the host once no such view is left, unless the app called `follow()` itself.
  public func followWhileShown() async {
    viewers += 1
    _ = core
    startFollowing()
    while !Task.isCancelled { try? await Task.sleep(for: .seconds(86_400)) }
    viewers -= 1
    if viewers == 0, !followsForApp { stopFollowing() }
  }

  private func startFollowing() {
    guard !isFollowed else { return }
    isFollowed = true
    bridge.send("follow")
  }

  /// Stops asking the host for news, as when the chat leaves the screen. A reply that runs goes on.
  /// `follow()` starts again.
  public func unfollow() {
    followsForApp = false
    stopFollowing()
  }

  private func stopFollowing() {
    guard bridge.isMade, isFollowed else { return }
    isFollowed = false
    core.send("unfollow")
  }

  /// Reads the conversation from the host again, as after a push.
  public func refresh() async { await core.finish("refresh") }

  // MARK: The composer

  /// The composer's words. A set shows at once.
  public var draftText: String {
    get { state.draftText }
    set {
      guard newValue != state.draftText else { return }
      let version = echo.typed()
      state.draftText = newValue
      core.send("setDraftText", .value(newValue), .value(version))
    }
  }

  /// The composer's words and refs, while it holds a ref. Set it after `draftText`.
  public var draftParts: [Wire.UserPart]? {
    get { state.draftParts }
    set {
      let version = echo.typed()
      state.draftParts = newValue
      core.send("setDraftParts", .value(newValue), .value(version))
    }
  }

  /// The composer's files. They show at once, so a change made right after can start from them.
  public func setPendingFiles(_ files: [ClientFile]) {
    self.files.sent()
    state.pendingFiles = files
    core.send("setPendingFiles", .value(files))
    settle { chat in
      if let now = chat.files.settled() { chat.state.pendingFiles = now }
    }
  }
  /// The composer's voice note. It shows at once.
  public func setPendingVoice(_ files: [ClientFile]) {
    voice.sent()
    state.pendingVoice = files
    core.send("setPendingVoice", .value(files))
    settle { chat in
      if let now = chat.voice.settled() { chat.state.pendingVoice = now }
    }
  }
  /// Runs `done` once the core has had all that was sent to it.
  private func settle(_ done: @escaping @MainActor (ChatController) -> Void) {
    let core = core
    Task { [weak self] in
      await core.finish("settled")
      if let self { done(self) }
    }
  }
  public func setPendingMessages(_ messages: [Client.ComposerPendingMessage]) {
    core.send("setPendingMessages", .value(messages))
  }
  public func setIssues(_ issues: [Client.AttachmentValidationIssue]) {
    core.send("setIssues", .value(issues))
  }

  /// Sends the draft when the chat is idle, and queues it while a reply runs. It ends with the reply.
  public func submit() async { await core.finish("submit") }
  /// Stops the reply.
  public func stop() { core.send("stop") }
  /// Steers, queues or stashes the draft. A steer goes to the reply that runs.
  public func enqueue(_ kind: Client.ComposerPendingMessageKind) async {
    await core.finish("enqueue", .value(kind))
  }
  /// Steers, queues or stashes a message made elsewhere.
  public func pend(_ message: Client.ComposerPendingMessage) async {
    await core.finish("pend", .value(message))
  }
  /// Sends a waiting message, or the draft, now. A reply that runs stops first.
  public func sendNow(_ message: Client.ComposerPendingMessage? = nil) async {
    await core.finish("sendNow", .optional(message))
  }
  public func menuAction(_ action: Client.ComposerMenuAction) {
    core.send("menuAction", .value(action))
  }

  // MARK: Messages that wait, and those not sent

  /// Puts a waiting message back in the composer. What the composer holds is stashed first.
  public func restorePending(_ id: String) async {
    await core.finish("restorePending", .value(id))
  }
  /// Moves a stashed message into the queue.
  public func queuePending(_ id: String) { core.send("queuePending", .value(id)) }
  /// Takes a waiting message away. One that the host saved stays.
  public func removePending(_ id: String) { core.send("removePending", .value(id)) }
  /// Moves a waiting message one place among those of its kind.
  public func movePending(_ id: String, up: Bool) {
    core.send("movePending", .value(id), .value(up ? "up" : "down"))
  }
  /// Sends a message that was not sent again. The host keeps one copy.
  public func retry(_ id: String) async { await core.finish("retry", .value(id)) }
  /// Puts a message that was not sent back in the composer.
  public func edit(_ id: String) async { await core.finish("edit", .value(id)) }

  // MARK: Approvals, questions and the conversation

  /// Answers the tool that the reply waits on.
  public func resolveGate(_ answer: GateAnswer) async {
    switch answer {
    case .allow: await core.finish("decide", .value("allow"))
    case .deny: await core.finish("decide", .value("deny"))
    case .signedIn(let secret): await core.finish("authenticate", .optional(secret))
    }
  }

  /// Sends the answers to the card of questions in `state.asked`, with the photos and videos that
  /// they name by place. It ends with the reply. Nil when no card waits.
  public func answer(
    _ response: Wire.AskResponse, files: [ClientFile] = []
  ) async throws -> Answered? {
    struct Reply: Decodable, Sendable {
      var blocks: [Wire.TranscriptBlock]?
      var issues: [Client.AskIssue]?
    }
    let reply: Reply? = try await core.run("answer", .value(response), .value(files))
    guard let reply else { return nil }
    if let issues = reply.issues { return .issues(issues) }
    return .sent(Client.SentTurn(blocks: reply.blocks ?? []))
  }

  /// Cuts the conversation after the block at `index`.
  public func branch(at index: Int) async { await core.finish("branch", .value(index)) }

  /// Loads the page of the transcript before `state.blocks`, when `state.earlier` is `more`.
  public func loadEarlier() async { await core.finish("loadEarlier") }

  /// The model for the next turn, and its effort.
  public func setGeneration(modelId: String, effort: String? = nil) {
    core.send(
      "setGeneration", .fields(["modelId": .value(modelId), "effort": .optional(effort)]))
  }
  public func pickOption(_ name: String, _ value: String) {
    core.send("pickOption", .value(name), .value(value))
  }

  /// Sends `text` as the composer would. It ends with the reply. Nil when the chat cannot send now.
  @discardableResult public func sendText(
    _ text: String, _ options: Client.SendTextOptions = Client.SendTextOptions()
  ) async throws -> Client.SentTurn? {
    try await core.run("sendText", .value(text), .value(options))
  }

  /// What the next turn starts from, for a profile that keeps no conversation.
  public func session() async throws -> JSONValue { try await core.run("session") }
}

extension Client.ChatState {
  /// The transcript with the reply that streams.
  public var shownBlocks: [Wire.TranscriptBlock] {
    streamBlocks.isEmpty ? blocks : blocks + streamBlocks
  }

  /// The blocks that a row was made from, in order: the ones of its `blockIds` that the chat has. A
  /// divider has none, and so has a message that the host does not have yet.
  public func blocks(of row: Client.ChatRow) -> [Wire.TranscriptBlock] {
    let ids: Set<String>
    switch row {
    case .user(let row): ids = Set(row.blockIds)
    case .assistant(let row): ids = Set(row.blockIds)
    case .divider, .unknown: return []
    }
    return shownBlocks.filter { $0.id.map(ids.contains) ?? false }
  }
}
