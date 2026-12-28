import Foundation
import TheoremWire
import Testing

@testable import Theorem

/// The interfaces that the shared scenarios describe.
enum Fixtures {
  static let scenarios = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "../../../scenarios").standardizedFileURL

  static func interface(_ name: String) throws -> String {
    let all = try JSONDecoder().decode(
      [String: JSONValue].self,
      from: Data(contentsOf: scenarios.appending(path: "interfaces.json")))
    let one = try #require(all[name])
    return String(decoding: try JSONEncoder().encode(one), as: UTF8.self)
  }
}

/// A host on this machine that describes one profile and answers the rest as the test says.
@MainActor private func host(
  _ interface: String, reports: Heard<String> = Heard(),
  _ answer: @escaping @Sendable (Peer, Peer.Head, String) async throws -> Void
) async throws -> (LocalServer, HostConnection) {
  let described = try Fixtures.interface(interface)
  let server = try await LocalServer { peer in
    let head = try await peer.head()
    let body = String(decoding: try await peer.body(head), as: UTF8.self)
    if head.path == "/api/theorem" {
      try await peer.reply("200 OK", ["Content-Type: application/json"], #"{"interface":\#(described)}"#)
    } else {
      try await answer(peer, head, body)
    }
  }
  let connection = HostConnection(
    baseURL: try #require(URL(string: server.url())),
    report: { report in
      if case .uncaught(let text) = report { reports.add(text) }
    }, headers: { ["authorization": "Bearer t"] })
  return (server, connection)
}

/// Waits until the main actor's state reads as asked.
@MainActor private func until(
  _ what: String, _ limit: Duration = .seconds(10), _ isTrue: () -> Bool
) async throws {
  let end = ContinuousClock.now + limit
  while !isTrue() {
    guard ContinuousClock.now < end else { throw Late(what: what) }
    try await Task.sleep(for: .milliseconds(2))
  }
}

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
    let blocks = chat.state.shownBlocks.filter { reply.blockIds.contains($0.id ?? "") }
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

@MainActor struct HelperTests {
  @Test func aHelperAnswersInTheAppsWords() throws {
    #expect(try Client.workDuration(61_000).isEmpty == false)
    #expect(TheoremLabels.shared.text(.astryxChatSendButtonSend).isEmpty == false)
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
