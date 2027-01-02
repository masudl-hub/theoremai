import Foundation
import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor private let picture = pictureData()
private let unbroken = String(repeating: "Phalaenopsisamabilis", count: 12)
private let prose =
  "Yellow leaves near the base are **normal**. Water once a week, and keep it out of the sun.\n\n"
  + "1. Lift the pot\n2. Look at the roots\n\n```swift\nlet water = bed.liters * 2\n```"

@MainActor private func block(_ json: String, key: String = "b") -> String {
  Rows.part("block", key: key, #""block":\#(json)"#)
}

@MainActor private func text(_ words: String, key: String = "b") -> String {
  block(#"{"kind":"text","id":"\#(key)","text":\#(Rows.quoted(words))}"#, key: key)
}

@MainActor private let gate =
  #"{"kind":"permission","tool":"delete_bed","permission":"ask","summary":"Deletes bed B","access":"destructive"}"#
@MainActor private let challenge =
  #"{"authType":"apiKey","service":"Garden Cloud","slot":"garden","message":"Sync the beds"}"#

@MainActor private func approval(_ more: String = #","decided":null"#) -> String {
  #"""
  [{"key":"a","block":{"kind":"tool","id":"t","tool":{"name":"delete_bed","callId":"c",\#
  "arguments":{"bed":"B"}}},"gate":\#(gate)\#(more)}]
  """#
}

@MainActor private func signIn(_ more: String = #","answering":null"#) -> String {
  #"""
  [{"key":"s","block":{"kind":"tool","id":"t","tool":{"name":"sync","callId":"c",\#
  "arguments":{}}},"gate":{"kind":"auth","tool":"sync","authChallenge":\#(challenge)}\#(more)}]
  """#
}

@MainActor @Suite(.serialized) struct RowTests {
  private func draw(
    _ name: String, _ rows: [Client.ChatRow], growth: CGFloat = 1,
    look: ChatTranscriptLook = ChatTranscriptLook()
  ) throws {
    let shot = try Snapshot.draw("rows-\(name)", width: 390, growth: growth, theme: .phone) {
      ChatTranscript(rows, actions: every(), look: look, agent: "@gardener").padding(12)
    }
    #expect(shot.hasInk)
  }

  private func every(
    _ heard: @escaping @MainActor (String) -> Void = { _ in }
  ) -> ChatTranscriptActions {
    var actions = ChatTranscriptActions()
    actions.retry = { heard("retry \($0)") }
    actions.edit = { heard("edit \($0)") }
    actions.resolveGate = { heard("gate \($0)") }
    return actions
  }

  private var file: String {
    #"""
    {"kind":"user-attachment","id":"f","name":"soil report.pdf","mimeType":"application/pdf",\#
    "sizeBytes":20480,"data":"JVBERi0="}
    """#
  }

  private var talk: [Client.ChatRow] {
    [
      Rows.row(#"{"kind":"divider","key":"d","label":"Yesterday"}"#),
      Rows.asked("Why do my leaves turn yellow?", more: #","status":"read""#),
      Rows.reply(
        body: "[\(text(prose)),"
          + Rows.part(
            "sources", key: "s",
            #"""
            "citations":[{"key":"1","title":"Orchid care","href":"https://example.com/a",\#
            "site":"example.com"},{"key":"2","title":"Soil","href":"https://example.org/b"}],"blocks":[]
            """#) + "]",
        copyText: prose, more: #","name":"@gardener","work":{"phase":"worked","elapsedMs":12000}"#),
      Rows.sent(
        #"{"kind":"block","key":"f","block":\#(file)},"#
          + #"{"kind":"block","key":"t","block":{"kind":"user-text","id":"t","text":"And this?"}}"#,
        key: "q2", more: #","status":"sending""#),
    ]
  }

  @Test func theWorkedTimeOpensOnTheSteps() throws {
    let trace = #"[{"kind":"text","key":"th","text":"I look at the bed.","streaming":false}]"#
    let row = Rows.reply(
      body: "[\(text("Done"))]", trace: trace,
      more: #","work":{"phase":"worked","elapsedMs":12000}"#)
    let said = try Client.workStatusLabel(Client.WorkStatus(phase: .worked, elapsedMs: 12_000))
    let shown = stage([row])
    #expect(!shown.says("I look at the bed."))
    #expect(shown.press(said))
    shown.settle(0.4)
    #expect(shown.says("I look at the bed."))
  }

  @Test func aConversation() throws { try draw("talk", talk) }
  @Test func aConversationInLargeText() throws {
    try draw("talk-large", talk, growth: 1.9)
  }

  @Test func longWordsWrap() throws {
    try draw(
      "long",
      [
        Rows.asked(unbroken), Rows.replied(unbroken, more: #","name":"@\#(unbroken)""#),
        Rows.row(#"{"kind":"divider","key":"d","label":"\#(unbroken)"}"#),
        Rows.asked(
          "Hi", key: "q3",
          more: #","notice":{"kind":"failed","text":"\#(unbroken)"},"status":"sent""#),
        Rows.sent(
          #"{"kind":"block","key":"f","block":\#(file.replacing("soil report", with: unbroken))}"#,
          key: "q4"),
      ])
  }

  @Test func everyKindOfToolRow() throws {
    let calls = [
      Rows.call(id: "1", more: #","target":"bed B","duration":"1.2s""#),
      Rows.call("read_sensor", id: "2", status: "running"),
      Rows.call("water", id: "3", status: "error", more: #","errorMessage":"The valve is stuck""#),
      Rows.call("wait_for_rain", id: "4", status: "pending", more: #","target":"\#(unbroken)""#),
    ].joined(separator: ",")
    try draw(
      "tools",
      [
        Rows.reply(
          body: "[" + Rows.part("tools", #""blocks":[],"calls":[\#(calls)]"#)
            + "," + Rows.part("tools", key: "one", #""blocks":[],"calls":[\#(Rows.call())]"#)
            + "]")
      ])
  }

  @Test func aStreamingReplyShowsItsSteps() throws {
    let trace =
      #"[{"kind":"text","key":"th","text":"I look at **the bed** first.","streaming":false},"#
      + #"{"kind":"tools","key":"tr","calls":[\#(Rows.call(status: "running"))]}]"#
    try draw(
      "working",
      [
        Rows.reply(
          body: "[\(text("Bed B is"))]", streaming: true, trace: trace,
          more: #","work":{"phase":"working","elapsedMs":4000}"#)
      ])
  }

  @Test func whatAReplyAsks() throws {
    let done =
      #"[{"key":"d","tool":{"name":"sync","callId":"c","arguments":{}},"#
      + #""signedIn":{"service":"Garden Cloud","slot":"g","at":1700000000000}}]"#
    try draw(
      "asks", [Rows.reply(approvals: approval(), signIns: signIn(), signedIn: done)])
    try draw(
      "asks-answered",
      [
        Rows.reply(
          approvals: approval(#","decided":"allow""#), signIns: signIn(#","answering":"deny""#))
      ])
  }

  @Test func everyBodyPart() throws {
    let body = [
      block(#"{"kind":"thought","id":"1","text":"The roots\n look dry."}"#, key: "1"),
      block(#"{"kind":"structured","id":"2","value":{"bed":"B","liters":2}}"#, key: "2"),
      block(#"{"kind":"media","id":"3","mimeType":"application/zip","data":"AA=="}"#, key: "3"),
      Rows.part(
        "gallery", key: "g",
        #""blocks":[{"kind":"media","id":"4","mimeType":"image/png","data":"\#(picture)"}]"#),
    ].joined(separator: ",")
    try draw("body", [Rows.reply(body: "[\(body)]")])
    var look = ChatTranscriptLook()
    look.showsLargePictures = true
    look.imageAspectRatio = 1.5
    try draw("body-pictures", [Rows.reply(body: "[\(body)]", awaitsImage: true)], look: look)
    try draw("body-large", [Rows.reply(body: "[\(body)]")], growth: 1.9)
  }

  /// What a picture is called: `more` is what its block says of it.
  @Test(arguments: [
    (more: "", large: false, name: LabelKey.transcriptGeneratedImage),
    (more: "", large: true, name: .transcriptGeneratedImage),
    (more: #","fromTool":true"#, large: false, name: .transcriptImage),
    (more: #","sent":true"#, large: true, name: .transcriptImage),
    (more: #","description":"  ""#, large: true, name: .transcriptGeneratedImage),
  ]) func aPictureIsCalledByWhereItComesFrom(_ more: String, _ large: Bool, _ name: LabelKey) throws
  {
    #expect(try pictureNames(more, large: large).contains(words(name)))
  }

  @Test(arguments: [false, true]) func aPictureIsCalledByWhatItShows(_ large: Bool) throws {
    for more in ["", #","fromTool":true"#] {
      let names = try pictureNames(
        more + #","description":" A fern at the window ""#, large: large)
      #expect(names.contains("A fern at the window"))
      #expect(!names.contains(words(.transcriptOpenGeneratedImage)))
      #expect(!names.contains(words(.transcriptGeneratedImage)))
    }
  }

  private func pictureNames(_ more: String, large: Bool) throws -> [String] {
    let part = Rows.part(
      "gallery", key: "g",
      #""blocks":[{"kind":"media","id":"4","mimeType":"image/png","data":"\#(picture)"\#(more)}]"#)
    var look = ChatTranscriptLook()
    look.showsLargePictures = large
    let kit = TranscriptCalls().kit(
      actions: ChatTranscriptActions(), slots: ChatTranscriptSlots(), look: look, agent: nil,
      blocks: [])
    let stage = Stage(width: 390, height: 700) {
      TranscriptRows(rows: [Rows.reply(body: "[\(part)]")], kit: kit)
    }
    stage.settle(0.4)
    return stage.elements.map(\.label)
  }

  @Test func anAppGivesTheColourOfWhatFailed() throws {
    let failed = Rows.asked(
      "Hello", more: #","notSent":{"id":"m1","reason":"No network","isEditable":true}"#)
    func picture(_ color: ThemeColor?) throws -> Data? {
      var look = ChatTranscriptLook()
      look.failureColor = color
      return try Snapshot.draw("rows-failure-colour") { ChatTranscript([failed], look: look) }
        .light.dataProvider?.data as Data?
    }
    let plain = try picture(nil)
    #expect(try plain == picture(TheoremTheme.phone.colors.error))
    #expect(try plain != picture(ThemeColor(.green)))
  }

  @Test func failedTurnsSayWhy() throws {
    try draw(
      "failed",
      [
        Rows.asked(
          "Hi", more: #","notice":{"kind":"failed","text":"The host is down"},"status":"sent""#),
        Rows.asked(
          "Hello", key: "q2",
          more: #","notSent":{"id":"m1","reason":"No network","isEditable":true}"#),
        Rows.replied("Half", more: #","notice":{"kind":"stopped","text":"You stopped this"}"#),
      ])
  }

  // Behaviour

  private func stage(
    _ rows: [Client.ChatRow], actions: ChatTranscriptActions = ChatTranscriptActions(),
    slots: ChatTranscriptSlots = ChatTranscriptSlots(), blocks: [Wire.TranscriptBlock] = []
  ) -> Stage {
    Stage {
      ChatTranscript(rows, actions: actions, slots: slots, agent: "@gardener", blocks: blocks)
    }
  }

  @Test func aMessageThatIsNotSentOffersRetryAndEdit() {
    var heard: [String] = []
    let row = Rows.asked(
      "Hello", more: #","notSent":{"id":"m1","reason":"No network","isEditable":true}"#)
    let full = stage([row], actions: every { heard.append($0) })
    #expect(full.press(words(.transcriptRetry)))
    #expect(full.press(words(.transcriptEdit)))
    #expect(heard == ["retry m1", "edit m1"])
    #expect(full.says("No network"))
    let bare = stage([row])
    #expect(bare.element(words(.transcriptRetry)) != nil)
    #expect(!bare.press(words(.transcriptRetry)))
    #expect(bare.element(words(.transcriptEdit)) == nil)
    let fixed = stage(
      [
        Rows.asked(
          "Hello", more: #","notSent":{"id":"m1","reason":"No network","isEditable":false}"#)
      ], actions: every())
    #expect(fixed.element(words(.transcriptEdit)) == nil)
    #expect(fixed.element(words(.transcriptRetry)) != nil)
  }

  @Test func anApprovalAnswersTheChatAndWaits() {
    var heard: [String] = []
    let asking = stage([Rows.reply(approvals: approval())], actions: every { heard.append($0) })
    #expect(asking.press(words(.gateApprovalApprove)))
    #expect(asking.press(words(.gateApprovalDeny)))
    #expect(heard == ["gate allow", "gate deny"])
    let sent = stage(
      [Rows.reply(approvals: approval(#","decided":"allow""#))],
      actions: every { heard.append($0) })
    sent.press(words(.gateApprovalDeny))
    #expect(heard.count == 2)
    let bare = stage([Rows.reply(approvals: approval(), signIns: signIn())])
    #expect(bare.element(words(.gateApprovalApprove)) == nil)
    #expect(bare.element(words(.gateAuthNotNow)) == nil)
    #expect(bare.says("Deletes bed B"))
  }

  @Test func theStepsShowWhileAReplyStreamsAndCloseAfter() {
    final class Book: ObservableObject { @Published var streams = true }
    struct Shown: View {
      @ObservedObject var book: Book
      var body: some View {
        ChatTranscript([
          Rows.reply(
            streaming: book.streams,
            trace: #"[{"kind":"text","key":"th","text":"I look at the bed.","streaming":false}]"#,
            more: book.streams
              ? #","work":{"phase":"working","elapsedMs":1000}"#
              : #","work":{"phase":"worked","elapsedMs":12000}"#)
        ])
      }
    }
    let book = Book()
    let shown = Stage { Shown(book: book) }
    #expect(shown.says("I look at the bed."))
    book.streams = false
    shown.settle(0.6)
    #expect(!shown.says("I look at the bed."))
  }

  @Test func theTimeOfWorkTicks() async throws {
    let since = Date().timeIntervalSince1970 * 1_000 - 3_000
    let row = Rows.reply(streaming: true, more: #","work":{"phase":"working","since":\#(since)}"#)
    let shown = stage([row])
    var seen: Set<String> = []
    let end = Date().addingTimeInterval(20)
    while seen.count < 2, Date() < end {
      try await Task.sleep(for: .milliseconds(100))
      shown.settle(0.01)
      seen.formUnion(shown.said.filter { $0.contains(where: \.isNumber) })
    }
    #expect(seen.count >= 2, "\(seen)")
  }

  @Test func slotsTakeThePlaceOfTheirPart() throws {
    var slots = ChatTranscriptSlots()
    slots.name = { AnyView(Text("name \($0.handle)")) }
    slots.markdown = { AnyView(Text("markdown \($0.text)")) }
    slots.status = { AnyView(Text("status \($0.words)")) }
    slots.toolCalls = { AnyView(Text("calls \($0.calls.count)")) }
    slots.signIn = { ask, _ in
      if case .asking(let ask) = ask {
        AnyView(Text("sign in \(ask.challenge.service)"))
      } else {
        AnyView(Text("signed in"))
      }
    }
    slots.details = { AnyView(Text("details \($0.blocks.count)")) }
    slots.reply = { AnyView(Text("after \($0.blocks.count)")) }
    slots.afterPart = { AnyView(Text("part \($0.blocks.count) of \($0.message.count)")) }
    let body =
      "[\(text("Hello", key: "rb")),"
      + Rows.part("tools", key: "t", #""blocks":[],"calls":[\#(Rows.call())]"#) + "]"
    let blocks = try OrderedJSON.decode(
      [Wire.TranscriptBlock].self, from: Data(#"[{"kind":"text","id":"rb","text":"Hello"}]"#.utf8))
    let shown = stage(
      [
        Rows.reply(
          body: body, signIns: signIn(),
          more: #","name":"@gardener","work":{"phase":"worked","elapsedMs":12000}"#)
      ], slots: slots, blocks: blocks)
    for line in [
      "name @gardener", "markdown Hello", "status ", "calls 1", "sign in Garden Cloud",
      "after 1", "part 1 of 1",
    ] { #expect(shown.says(line), "\(line) in \(shown.said)") }
    #expect(shown.element(words(.gateAuthNotNow)) == nil)
  }

  @Test func aRowOfANewKindDrawsNothing() {
    let shown = stage([Rows.row(#"{"kind":"hologram","key":"h"}"#), Rows.asked("Hi")])
    #expect(shown.says("Hi"))
  }
}
