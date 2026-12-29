import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

/// The transcript of a real chat, with a host that answers as the test says.
@MainActor @Suite(.serialized) struct ChatTests {
  @Test func aChatShowsWhatIsSentAndAnswered() async throws {
    let (server, connection) = try await host("text") { peer, _, _ in
      try await peer.stream(["Content-Type: application/x-ndjson"])
      try await peer.chunk(#"{"type":"text","text":"Hello "}"# + "\n")
      try await peer.chunk(#"{"type":"text","text":"orchid"}"# + "\n")
      try await peer.chunk(#"{"type":"done","stop":{"kind":"completed"}}"# + "\n")
      try await peer.chunk("")
    }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    let stage = Stage { TheoremChatTranscript(chat) }
    _ = try await chat.sendText("Why yellow?")
    try await until("the reply") { !chat.state.streaming && chat.state.rows.count == 2 }
    try await shows(stage, "Hello orchid")
    #expect(stage.says("Why yellow?"))
  }

  @Test func aMessageThatWasNotSentGoesAgainOnRetry() async throws {
    let asked = Heard<String>()
    let (server, connection) = try await host("hosted") { peer, head, _ in
      asked.add(head.path)
      try await peer.reply(
        "503 Service Unavailable", ["Content-Type: application/json"],
        #"{"error":"the host is down","errorKind":"unavailable"}"#)
    }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    let stage = Stage { TheoremChatTranscript(chat) }
    _ = try? await chat.sendText("Hi")
    try await shows(stage, "the host is down")
    let before = asked.all.count
    #expect(stage.press(words(.transcriptRetry)))
    try await until("the message to go again") { asked.all.count > before }
    try await shows(stage, words(.transcriptEdit))
    #expect(stage.press(words(.transcriptEdit)))
    try await until("the words to go back to the draft") { chat.state.draftText == "Hi" }
  }

  @Test func theProfileSaysWhatTheTranscriptShows() async throws {
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    func profile(_ change: (inout JSONObject) -> Void) throws -> Wire.ProfileInterface {
      var fields = try OrderedJSON.decode(
        JSONObject.self, from: Data(Fixtures.interface("text").utf8))
      change(&fields)
      return try OrderedJSON.decode(from: OrderedJSON.encode(fields))
    }
    chat.state.iface = try profile { _ in }
    #expect(TheoremChatTranscript(chat).shownLook.showToolData)
    #expect(TheoremChatTranscript(chat).shownLook.imageAspectRatio == nil)

    chat.state.iface = try profile {
      $0["tools"] = ["allow": .array([]), "page": .array([]), "showData": .bool(false)]
    }
    #expect(!TheoremChatTranscript(chat).shownLook.showToolData)

    chat.state.iface = try profile {
      $0["type"] = .string("image")
      $0["image"] = ["aspectRatio": .string("16:9")]
    }
    #expect(TheoremChatTranscript(chat).shownLook.imageAspectRatio == 16.0 / 9)
  }

  @Test func aHeldChatHasNoRetryButStillEdits() async throws {
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    #expect(TheoremChatTranscript(chat).actions.retry != nil)
    chat.state.held = Client.ChatHeld(message: "Closed", count: 1)
    #expect(TheoremChatTranscript(chat).actions.retry == nil)
    #expect(TheoremChatTranscript(chat).actions.edit != nil)
  }

  @Test func anApprovalNamesTheAgentByItsHandle() async throws {
    let (server, connection) = try await host("text") { _, _, _ in }
    defer { withExtendedLifetime(server) {} }
    let chat = ChatController(connection)
    chat.follow()
    try await until("the profile") { chat.state.described == .ready }
    chat.state.rows = [
      Rows.reply(
        approvals: #"""
          [{"key":"a","block":{"kind":"tool","id":"t","tool":{"name":"delete_bed","callId":"c",\#
          "arguments":{"bed":"B"}}},"gate":{"kind":"permission","tool":"delete_bed",\#
          "permission":"ask","summary":"Deletes bed B","access":"destructive"},"decided":null}]
          """#)
    ]
    let stage = Stage { TheoremChatTranscript(chat) }
    try await shows(stage, "@scenario_text")
  }

  private func shows(_ stage: Stage, _ text: String) async throws {
    let end = Date().addingTimeInterval(10)
    while !stage.says(text), Date() < end {
      try await Task.sleep(for: .milliseconds(20))
      stage.settle(0.01)
    }
    #expect(stage.says(text), "\(stage.said)")
  }
}
