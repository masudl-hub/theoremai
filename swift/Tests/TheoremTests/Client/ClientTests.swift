import Foundation
import Observation
import Testing
import TheoremWire

@testable import Theorem

@MainActor struct ChatControllerTests {
  @Test func aMessageAndItsReplyReachTheRows() async throws {
    let (asked, reports) = (Heard<String>(), Heard<String>())
    let (server, connection) = try await host("text", reports: reports) { peer, head, body in
      asked.add("\(head.path) \(head.headers["authorization"] ?? "") \(body)")
      try await peer.stream(["Content-Type: application/x-ndjson"])
      try await peer.chunk(#"{"type":"text","text":"Hel"}"# + "\n")
      try await peer.chunk(#"{"type":"text","text":"lo 🌱"}"# + "\n")
      try await peer.chunk(#"{"type":"done","stop":{"kind":"completed"}}"# + "\n")
      try await peer.chunk("")
    }
    defer { withExtendedLifetime(server) {} }
    var handlers = ChatController.Handlers()
    let events = Heard<Wire.ChatLine>()
    handlers.onTurnEvent = { events.add($0) }
    handlers.turnTimeOf = { _ in Date(timeIntervalSince1970: 1) }
    let chat = ChatController(connection, handlers: handlers)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    chat.draftText = "Hi"
    #expect(chat.state.draftText == "Hi")
    await chat.submit()
    try await until("the reply") { !chat.state.streaming && chat.state.rows.count == 2 }

    #expect(chat.state.draftText == "")
    guard case .user = chat.state.rows.first, case .assistant(let reply) = chat.state.rows.last
    else { return #expect(Bool(false), "\(chat.state.rows)") }
    let blocks = chat.state.blocks(of: .assistant(reply))
    #expect(blocks.compactMap(\.id) == reply.blockIds)
    #expect(String(describing: blocks).contains("Hello 🌱"))
    #expect(asked.all.count == 1)
    #expect(asked.all.first?.hasPrefix("/api/theorem/turn Bearer t ") == true)
    #expect(events.all.count == 3)
    #expect(reports.all == [])
  }

  @Test func fastTypingIsNeverTakenBack() async throws {
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    var typed = ""
    for letter in "The leaves of my orchid turn yellow at the edges" {
      typed.append(letter)
      chat.draftText = typed
      try await Task.sleep(for: .milliseconds(3))
      #expect(chat.state.draftText == typed)
    }
    try await until("the profile") { chat.state.described == .ready }
    #expect(chat.state.draftText == typed)
  }

  @Test func quickChangesOfTheComposerBuildOnEachOther() async throws {
    let reports = Heard<String>()
    let (server, connection) = try await host("photos", reports: reports) { peer, _, _ in
      try await peer.stream(["Content-Type: application/x-ndjson"])
      try await peer.chunk(#"{"type":"done","stop":{"kind":"completed"}}"# + "\n")
      try await peer.chunk("")
    }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    var names: [String] = []
    for at in 0..<30 {
      let name = "\(at).txt"
      names.append(name)
      let file = ClientFile(data: Data(name.utf8), name: name, type: "text/plain")
      chat.setPendingFiles(chat.state.pendingFiles + [file])
      if at % 3 == 0 { try await Task.sleep(for: .milliseconds(at)) }
      #expect(chat.state.pendingFiles.map(\.name) == names)
    }
    try await Task.sleep(for: .milliseconds(60))
    #expect(chat.state.pendingFiles.map(\.name) == names)

    let waiting: [Client.ComposerPendingMessage] = try JSONValue.array(
      ["a", "b", "c"].map { id in
        [
          "id": .string(id), "kind": "stash", "createdAt": 1, "updatedAt": 1,
          "draft": ["text": .string(id)],
        ]
      }
    ).read()
    chat.setPendingMessages(waiting)
    try await until("the messages") { chat.state.pendingMessages.count == 3 }
    chat.removePending("a")
    chat.removePending("c")
    try await until("one message") { chat.state.pendingMessages.map(\.id) == ["b"] }

    // A send takes the files that were set just before it, and none comes back.
    chat.setPendingFiles([])
    chat.setPendingFiles([ClientFile(data: Data("x".utf8), name: "x.png", type: "image/png")])
    await chat.submit()
    try await until("the reply") { !chat.state.streaming }
    try await until("no files") { chat.state.pendingFiles.isEmpty }
    try await Task.sleep(for: .milliseconds(60))
    #expect(chat.state.pendingFiles.isEmpty)
    #expect(reports.all == [])
  }

  /// The system does not keep the order between a block on the main queue and a task that goes on
  /// there, so without care an answer comes first in some calls of a thousand.
  @Test func whatACallChangedIsThereWhenItAnswers() async throws {
    @MainActor final class Shown { var text: String? }
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    let shown = Shown()
    let main = MainHearing(shown, connection)
    let chat = ControllerBridge(connection, kind: "chat")
    chat.make(
      Client.ChatSettings(endpoint: connection.endpoints.profile),
      .init(tell: { name, value in
        guard name == "change" else { return }
        main.hear(value, as: name) { (shown, change: Client.ChatChange) in
          if case .success(let text) = change.draftText?.result { shown.text = text }
        }
      }))
    var late = 0
    for at in 0..<5_000 {
      await chat.finish("setDraftText", .value("\(at)"), .value(at))
      if shown.text != "\(at)" { late += 1 }
    }
    #expect(late == 0)
  }

  @Test func aHostThatRefusesLeavesTheMessageToSendAgain() async throws {
    let (server, connection) = try await host("hosted") { peer, _, _ in
      try await peer.reply(
        "503 Service Unavailable", ["Content-Type: application/json"],
        #"{"error":"the host is down","errorKind":"unavailable"}"#)
    }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    _ = try? await chat.sendText("Hi")
    func failed() -> Client.OutgoingMessageNotSent? {
      if case .notSent(let message) = chat.state.outgoing.first { message } else { nil }
    }
    try await until("Not sent") { failed() != nil }
    #expect(String(describing: failed()).contains("the host is down"))
    #expect(chat.state.rows.count == 1)
  }

  @Test func aConnectionThatShutsDownEndsEveryWait() async throws {
    let (server, connection) = try await host("text") { peer, _, _ in await peer.waitForEnd() }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    let sending = Task { try await chat.sendText("Hi") }
    try await until("the reply to start") { chat.state.streaming }
    await connection.shutDown()
    await #expect(throws: ClientError.self) { _ = try await sending.value }
  }

  @Test func aChatFollowsWhileAViewShowsIt() async throws {
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    let views = (0..<2).map { _ in Task { await chat.followWhileShown() } }
    try await until("the profile") { chat.state.described == .ready }
    views[0].cancel()
    await views[0].value
    #expect(chat.isFollowed)
    views[1].cancel()
    await views[1].value
    #expect(!chat.isFollowed)
    let again = Task { await chat.followWhileShown() }
    try await until("the next view") { chat.isFollowed }
    chat.follow()
    again.cancel()
    await again.value
    #expect(chat.isFollowed)
    chat.unfollow()
    #expect(!chat.isFollowed)
  }

  @Test func theAppsAnswersShapeTheRows() async throws {
    let view = try OrderedJSON.decode(
      Wire.ConversationView.self,
      from: Data(
        #"""
        {"transcript":[
          {"kind":"user-text","id":"u1","text":"Hi","host":{"turn":"a","at":1000}},
          {"kind":"text","id":"t1","text":"One","host":{"turn":"a","at":2000}},
          {"kind":"text","id":"t2","text":"Two","host":{"turn":"b","at":3000}}
        ]}
        """#.utf8))
    let iface = try JSONDecoder().decode(
      Wire.ProfileInterface.self, from: Data(try Fixtures.interface("hosted").utf8))
    func rows(_ handlers: ChatController.Handlers) async throws -> [Client.ChatRow] {
      let (server, connection) = try await host("hosted") { _, _, _ in }
      defer { withExtendedLifetime(server) {} }
      let chat = ChatController(
        connection, settings: .init(conversation: "ref-1", conversationView: view, iface: iface),
        handlers: handlers)
      chat.follow()
      try await until("the rows") { !chat.state.rows.isEmpty }
      return chat.state.rows
    }
    func ids(_ rows: [Client.ChatRow]) -> [[String]] {
      rows.compactMap { if case .assistant(let reply) = $0 { reply.blockIds } else { nil } }
    }

    #expect(ids(try await rows(.init())) == [["t1", "t2"]])

    var handlers = ChatController.Handlers()
    handlers.turnKeyOf = { $0["turn"]?.string ?? "" }
    handlers.turnTimeOf = { $0["at"]?.number.map { Date(timeIntervalSince1970: $0 / 1000) } }
    let split = try await rows(handlers)
    #expect(ids(split) == [["t1"], ["t2"]])
    guard case .assistant(let last) = split.last else { return #expect(Bool(false), "\(split)") }
    #expect(last.at == 3000)

    handlers = .init()
    handlers.placeBlocks = { $0.filter { $0.id != "t1" } }
    #expect(ids(try await rows(handlers)) == [["t2"]])
  }

  @Test func thePickersFollowTheChoice() async throws {
    let (server, connection) = try await host("options") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    var handlers = ChatController.Handlers()
    let picked = Heard<[String: String]>()
    handlers.onOptionsChange = { picked.add($0) }
    let chat = ChatController(connection, handlers: handlers)
    chat.follow()
    try await until("the menus") { !chat.state.pickers.options.isEmpty }
    #expect(chat.state.pickers.options.map(\.name) == ["tone"])
    #expect(chat.state.pickers.options[0].choices.map(\.value) == ["warm", "dry"])
    #expect(chat.state.pickers.efforts.map(\.value) == ["normal", "low", "medium", "high"])
    chat.pickOption("tone", "dry")
    chat.setGeneration(modelId: "fast", effort: "high")
    try await until("the choice") {
      chat.state.pickers.options[0].value == "dry" && chat.state.pickers.effort == "high"
    }
    #expect(picked.all.last == ["tone": "dry"])
  }

  @Test func aChatThatIsLetGoGoes() async throws {
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    weak var gone: ChatController?
    do {
      let chat = ChatController(connection)
      chat.follow()
      try await until("the profile") { chat.state.described == .ready }
      gone = chat
    }
    try await until("the end of the chat") { gone == nil }
  }
}

/// One at a time: some of these change the words that the whole app shares.
@MainActor @Suite(.serialized) struct HelperTests {
  @Test func aHelperAnswersInTheAppsWords() throws {
    #expect(try Client.workDuration(61_000).isEmpty == false)
    #expect(TheoremLabels.shared.text(.astryxChatSendButtonSend).isEmpty == false)
  }

  @Test func anAnswerReadsWithItsOptionsAndInTheirOrder() throws {
    func read<T: Decodable>(_ json: String) throws -> T {
      try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }
    let options =
      #"[{"id":"z","label":"Water"},{"id":"a","label":"Light"},{"id":"m","label":"Soil"}]"#
    let split: Client.AskQuestion = try read(
      #"{"kind":"allocation","id":"q","label":"What matters?","options":\#(options),"total":10,"step":1}"#
    )
    let points: Client.AskAnswer = try read(
      #"{"questionId":"q","mode":"answered","kind":"allocation","value":{"a":3,"m":1,"z":6}}"#)
    #expect(try Client.askAnswerText(split, answer: points) == "Water 6, Light 3, Soil 1")

    let decides: Client.AskAnswer = try read(
      #"{"questionId":"q","mode":"agent_decides","kind":"allocation"}"#)
    let own: Client.Labels = try read(#"{"ask.agent_decides":"Up to you"}"#)
    #expect(try Client.askAnswerText(split, answer: decides, labels: own) == "Up to you")
  }

  @Test func aChangeOfTheWordsReachesTheScreensAndEveryCore() async throws {
    let labels = TheoremLabels.shared
    let connection = HostConnection(baseURL: try #require(URL(string: "http://127.0.0.1:1")))
    let before = labels.text(.embeddingRemove, ["name": "a.txt"])
    let (told, change) = AsyncStream<Void>.makeStream()
    withObservationTracking {
      _ = labels.text(.embeddingRemove, ["name": "a.txt"])
    } onChange: {
      change.yield()
      change.finish()
    }

    try labels.use(["en": [.embeddingRemove: "Take {name} away"]])
    for await _ in told {}
    #expect(labels.text(.embeddingRemove, ["name": "a.txt"]) == "Take a.txt away")
    let inTheCore = try await connection.engine.call(
      "text", .value(LabelKey.embeddingRemove.rawValue), .value(["name": "a.txt"] as JSONObject))
    #expect(try inTheCore.decode(String.self) == "Take a.txt away")

    #expect(throws: (any Error).self) {
      try labels.use(["en": [.embeddingRemove: "Take {name"]])
    }
    #expect(labels.text(.embeddingRemove, ["name": "a.txt"]) == "Take a.txt away")

    try labels.use([:])
    #expect(labels.text(.embeddingRemove, ["name": "a.txt"]) == before)
    await connection.shutDown()
  }

  @Test func aWaveHasAHeightForEachBar() throws {
    let phases = try Client.inkWavePhases(24)
    let driver = try Client.inkWaveDriver(
      .listening, toolActive: false, inputLevel: 0.4, outputLevel: 0)
    let heights = try Client.computeInkBarTargets(
      phases: phases, timeMs: 40, driver: driver, inputLevel: 0.4, outputLevel: 0)
    #expect(heights.count == 24)
  }
}
