import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor @Suite(.serialized) struct DecisionConsoleTests {
  private static let described = """
    {"type":"decision","identity":{"handle":"triage"},"contract":"test.v1","maxStateBytes":400,
    "observability":{"record":true},"questions":[
    {"id":"next","type":"choice","labels":["ask_user","execute","\(longWord)"]},
    {"id":"risk","type":"score","labels":["low: fine","middle","high: not fine"]},
    {"id":"done","type":"noul","labels":[]}]}
    """
  private static let answered = """
    {"result":{"model":"jev-1.13.0","usage":{"inputTokens":1200,"outputTokens":8,"costUsd":0.0021},
    "answers":{"next":{"type":"choice","choice":"ask_user","confidence":0.8,
    "probabilities":{"execute":0.15,"ask_user":0.8,"\(longWord)":0.05}},
    "risk":{"type":"score","score":1.4,"confidence":0.6,
    "legend":{"0":"low: fine","1":"middle","2":"high: not fine"},
    "probabilities":{"0":0.1,"1":0.4,"2":0.5}},"done":{"type":"noul","noul":0.42}}}}
    """
  private static let state =
    #"{"goal":"Book a table for four","urgent":true,"guests":4,"tags":["dinner","friends"],"place":{"city":"Lisbon","rating":4.5}}"#

  @Test func aDecisionSendsTheStateAndShowsItsAnswers() async throws {
    let answered = Self.answered
    let world = try await ConsoleWorld(Self.described) { _, _ in ("200 OK", answered) }
    let decision = DecisionController(world.connection)
    let stage = Stage { TheoremDecision(decision, defaultState: Self.state) }
    try await until("the profile") { decision.state.iface != nil }
    stage.settle(0.3)
    #expect(!stage.says(words(.decisionAnswers)))
    #expect(stage.press(words(.decisionDecide)))
    try await until("the answers") { decision.state.result != nil }
    stage.settle(0.3)
    #expect(world.bodies.first?["state"] == JSONValue(json: Self.state))
    #expect(stage.says("ask_user") && stage.says(Formats.decimal(0.42)))
    #expect(stage.element(words(.decisionEditQuestion, ["question": "next"])) == nil)
    try await drawConsole("decision", height: 2_400) {
      TheoremDecision(
        decision, defaultState: Self.state,
        questionText: ["next": "What should the assistant do next?"], onQuestion: { _ in })
    }
    #expect(world.reports.all.isEmpty)
  }

  /// What a pixel has of red, green and blue, counted from the top left.
  private static func pixel(_ image: CGImage, _ x: Int, _ y: Int) throws -> [Int] {
    var bytes = [UInt8](repeating: 0, count: 4)
    let space = try #require(CGColorSpace(name: CGColorSpace.sRGB))
    let canvas = try #require(
      CGContext(
        data: &bytes, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: space,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
    canvas.draw(
      image,
      in: CGRect(x: -x, y: y - image.height + 1, width: image.width, height: image.height))
    return bytes.prefix(3).map(Int.init)
  }

  @Test func aMarkedBoxIsOutlinedAndTheRestIsShaded() throws {
    let space = try #require(CGColorSpace(name: CGColorSpace.sRGB))
    let canvas = try #require(
      CGContext(
        data: nil, width: 100, height: 50, bitsPerComponent: 8, bytesPerRow: 0, space: space,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
    canvas.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
    canvas.fill(CGRect(x: 0, y: 0, width: 100, height: 50))
    let white = try #require(canvas.makeImage())
    let box = Client.DecisionBox(top: 0.2, bottom: 0.4, left: 0.1, right: 0.5)
    let rect = try Client.boxRect(box, width: 100, height: 50)
    let png = try #require(
      MarkedBox.png(
        white, rect, outline: CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 1),
        shade: CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)))
    let marked = try #require(Picture(data: png)).frames[0]
    #expect((marked.width, marked.height) == (100, 50))
    // The box is 10 to 50 across and 10 to 20 down.
    #expect(try Self.pixel(marked, 30, 15) == [255, 255, 255])
    #expect(try Self.pixel(marked, 10, 15) == [255, 0, 0])
    let shaded = try Self.pixel(marked, 30, 35)
    #expect(shaded.allSatisfy { abs($0 - 140) <= 2 }, "\(shaded)")
  }

  @Test func aStateThatCannotGoKeepsTheButtonOff() async throws {
    let world = try await ConsoleWorld(Self.described)
    let decision = DecisionController(world.connection)
    decision.follow()
    try await until("the profile") { decision.state.iface != nil }
    for (state, note) in [
      ("{", words(.decisionInvalidJson)), ("null", words(.decisionNullState)),
      (
        #"{"a":"\#(String(repeating: "x", count: 500))"}"#,
        words(.decisionTooLarge, ["limit": .string(Formats.bytes(400))])
      ),
    ] {
      let stage = Stage { TheoremDecision(decision, defaultState: state) }
      stage.settle(0.2)
      #expect(stage.says(note), "\(note) in \(stage.said)")
      #expect(!stage.press(words(.decisionDecide)))
    }
    #expect(world.sent.all.isEmpty)
    try await drawConsole("decision-invalid", height: 700, isWide: false) {
      TheoremDecision(decision, defaultState: "{")
    }
  }

  @Test func anInputOfTheHostIsAskedForAndSent() async throws {
    let described = """
      {"type":"decision","identity":{"handle":"t"},"contract":"v1","questions":[],"build":{"input":
      {"type":"object","required":["topic"],"properties":{"topic":{"type":"string","minLength":1,
      "description":"What the questions are about"},"count":{"type":"integer","default":3}}}}}
      """
    let world = try await ConsoleWorld(described)
    let decision = DecisionController(world.connection)
    let stage = Stage { TheoremDecision(decision) }
    try await until("the profile") { decision.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.says("Topic") && stage.says("Count"), "\(stage.said)")
    try await drawConsole("decision-input", height: 800, isWide: false) {
      TheoremDecision(decision)
    }
  }

  @Test func aFailureIsSaidAndTheOldAnswersStay() async throws {
    let (answered, calls) = (Self.answered, Heard<String>())
    let world = try await ConsoleWorld(Self.described) { _, _ in
      calls.add("call")
      return calls.all.count == 1
        ? ("200 OK", answered)
        : (
          "429 Too Many",
          #"{"error":"Too many decisions. Wait a minute.","errorKind":"rate_limit"}"#
        )
    }
    let decision = DecisionController(world.connection)
    await decision.decide(["a": 1])
    await decision.decide(["a": 2])
    let failure = try #require(decision.state.failure)
    let stage = Stage { TheoremDecision(decision) }
    try await until("the profile") { decision.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.says(failure.error))
    try await drawConsole("decision-failed", height: 1_800, isWide: false) {
      TheoremDecision(decision)
    }
  }

  @Test func aDecisionThatRunsCanBeStopped() async throws {
    let latch = Latch()
    let world = try await ConsoleWorld(Self.described) { _, _ in
      await latch.wait()
      return ("200 OK", "{}")
    }
    let decision = DecisionController(world.connection)
    let stage = Stage { TheoremDecision(decision, defaultState: Self.state) }
    try await until("the profile") { decision.state.iface != nil }
    stage.settle(0.2)
    stage.press(words(.decisionDecide))
    try await until("the call") { decision.state.status == .deciding }
    try await drawConsole("decision-waits", height: 1_400) {
      TheoremDecision(decision, defaultState: Self.state)
    }
    stage.settle(0.2)
    #expect(stage.press(words(.decisionStop)))
    try await until("the stop") { decision.state.status == .idle }
    await latch.open()
  }

  @Test func aHostThatCannotDescribeItselfSaysSo() async throws {
    let world = try await ConsoleWorld(nil)
    let decision = DecisionController(world.connection)
    let stage = Stage { TheoremDecision(decision) }
    try await until("the failure") { decision.state.describeFailure != nil }
    stage.settle(0.3)
    #expect(!stage.says(words(.decisionDecide)))
    try await drawConsole("decision-undescribed", height: 600, isWide: false) {
      TheoremDecision(decision)
    }
  }

  @Test func anImageShowsWithTheBoxThatWasFoundInIt() async throws {
    let described = """
      {"type":"decision","identity":{"handle":"t"},"contract":"v1","questions":[
      {"id":"face","type":"box","labels":[],"image":"photo"}]}
      """
    let world = try await ConsoleWorld(described) { _, _ in
      (
        "200 OK",
        #"{"result":{"model":"jev","answers":{"face":{"type":"box","box":{"top":0.2,"bottom":0.7,"left":0.3,"right":0.8},"confidence":0.9}}}}"#
      )
    }
    let decision = DecisionController(world.connection)
    let picture = try pngPicture()
    let view = TheoremDecision(
      decision, defaultState: #"{"photo":"photo"}"#,
      defaultImages: ["photo": .init(mimeType: .imagePng, data: picture.base64EncodedString())])
    let stage = Stage { view }
    try await until("the profile") { decision.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.press(words(.decisionDecide)))
    try await until("the answers") { decision.state.result != nil }
    stage.settle(0.3)
    #expect(world.bodies.first?["assets"]?["photo"] != nil)
    #expect(stage.says("face"))
    try await drawConsole("decision-box", height: 1_500) { view }
    try await drawStage("decision-crop", stage: stage)
    try await until("the cut image") { stage.element(words(.decisionOpenBox)) != nil }
  }
}

@MainActor func pngPicture() throws -> Data {
  let renderer = ImageRenderer(
    content: LinearGradient(colors: [.teal, .orange], startPoint: .top, endPoint: .bottom)
      .frame(width: 160, height: 120))
  let image = NSBitmapImageRep(cgImage: try #require(renderer.cgImage))
  return try #require(image.representation(using: .png, properties: [:]))
}
