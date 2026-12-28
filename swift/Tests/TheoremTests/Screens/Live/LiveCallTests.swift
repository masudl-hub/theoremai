import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

private let permission =
  #"{"kind":"permission","tool":"send","permission":"always_confirm","access":"destructive","summary":"Sends the letter to Ana."}"#

@MainActor @Suite(.serialized) struct LiveCallTests {
  @Test func theStartButtonsStartACall() async throws {
    let world = try LiveWorld()
    let screen = Screen { TheoremLive(world.call) }
    defer { screen.close() }
    try await screen.waits(for: words(.liveStartVideoCall))
    #expect(screen.said.contains(words(.liveGreeting)))
    try screen.press(words(.liveStartVideoCall))
    try await world.opens()
    try await until("the camera") { world.call.state.isVideoOn }
    try await screen.waits(for: words(.liveEndCall))
    #expect(!screen.has(words(.liveStartVideoCall)))
    #expect(world.reports.all.isEmpty)
  }

  @Test func aTextProfileOffersNoCameraAndNoMicrophone() async throws {
    let before = try LiveWorld("liveText")
    let landing = Screen { TheoremLive(before.call) }
    try await landing.waits(for: words(.liveStartCall))
    #expect(!landing.has(words(.liveStartVideoCall)))
    #expect(!landing.has(words(.liveStartVoiceCall)))
    landing.close()

    let world = try await LiveWorld.connected("liveText")
    let screen = Screen { TheoremLive(world.call) }
    defer { screen.close() }
    try await screen.waits(for: words(.liveEndCall))
    for label in [LabelKey.liveMicrophone, .liveCamera, .liveSnapshot, .liveMinimize] {
      #expect(!screen.has(words(label)), "\(label)")
    }
  }

  @Test func eachControlDoesItsPart() async throws {
    let world = try await LiveWorld.connected()
    let pressed = Heard<String>()
    world.call.handlers.onSnapshot = { pressed.add("picture \(Int($0?.width ?? 0))") }
    let screen = Screen { TheoremLive(world.call, onMinimize: { pressed.add("minimize") }) }
    defer { screen.close() }
    try await screen.waits(for: words(.liveMicrophone))
    try screen.press(words(.liveMicrophone))
    try await until("the mute") { world.call.state.isMuted }
    #expect(!screen.has(words(.liveSnapshot)))
    try screen.press(words(.liveCamera))
    try await screen.waits(for: words(.liveFlipCamera))
    try await screen.waits(for: words(.liveSnapshot))
    try screen.press(words(.liveFlipCamera))
    try await until("the turn") { world.call.state.videoFacingMode == .environment }
    try screen.press(words(.liveSnapshot))
    try await until("the picture") { pressed.all.contains("picture 640") }
    try screen.press(words(.liveMinimize))
    #expect(pressed.all.contains("minimize"))
    try screen.press(words(.liveEndCall))
    try await until("the end") { !world.call.state.sessionActive }
    try await screen.waits(for: words(.liveStartCall))
    #expect(!screen.isEnabled(words(.liveMicrophone)))
    try screen.press(words(.liveStartCall))
    try await until("a new call") { !world.call.state.canRestart }
  }

  @Test func slotsTakeAwayAndReplace() async throws {
    let world = try await LiveWorld.connected()
    var slots = TheoremLiveSlots()
    slots.captions = .nothing
    slots.header = .nothing
    slots.controls = .view { _, controls in
      ForEach(controls.filter { $0.id == .call }) { $0.view }
    }
    slots.pin { _ in Text(verbatim: "pinned") }
    let screen = Screen(width: 1000) { TheoremLive(world.call, slots: slots) }
    defer { screen.close() }
    try await screen.waits(for: words(.liveEndCall))
    #expect(screen.said.contains("pinned"))
    #expect(!screen.has(words(.liveMicrophone)))
    #expect(!screen.has(words(.panelCaptionsHide)) && !screen.has(words(.panelCaptionsShow)))
  }

  @Test func theTileEndsMutesAndOpens() async throws {
    let world = try await LiveWorld.connected()
    let pressed = Heard<String>()
    let still = Screen(width: 280, height: 320) { LiveCallTile(world.call) }
    try await still.waits(for: words(.liveEndCall))
    #expect(!still.has(words(.liveExpand)))
    still.close()
    let screen = Screen(width: 280, height: 320) {
      LiveCallTile(world.call, onExpand: { pressed.add("expand") })
    }
    defer { screen.close() }
    try await screen.waits(for: words(.liveExpand))
    try screen.press(words(.liveExpand))
    #expect(pressed.all == ["expand"])
    try screen.press(words(.liveMicrophone))
    try await until("the mute") { world.call.state.isMuted }
    try screen.press(words(.liveEndCall))
    try await until("the end") { !world.call.state.sessionActive }
  }

  @Test func aDeniedMicrophoneSaysWhy() async throws {
    let world = try LiveWorld(
      microphone: MediaRefusal(name: "NotAllowedError", message: "Permission denied"))
    world.call.start()
    try await until("the socket") { world.relay.isAsked }
    world.relay.tell(.opened(protocol: ""))
    world.relay.says(#"{"type":"ready"}"#)
    try await until("the failure") { world.call.state.failure != nil }
    let why = try #require(world.call.state.failure?.error)
    let screen = Screen { TheoremLive(world.call) }
    defer { screen.close() }
    try await until("the words") { screen.said.contains(why) }
    try await Screen.draw("live-microphone-denied") { TheoremLive(world.call) }
  }

  @Test func aGateIsAnswered() async throws {
    let world = try await LiveWorld.connected()
    try await world.gate(permission)
    let prompt = try #require(world.call.state.gatePrompt)
    let screen = Screen(height: 420) {
      LiveGateCard(prompt: prompt, handle: "helper") { world.call.resolveGate($0) }
    }
    defer { screen.close() }
    #expect(screen.has(words(.gateApprovalDeny)))
    try screen.press(words(.gateApprovalApprove))
    try await until("the answer") {
      world.relay.sent.all.contains { $0.contains(#""decision":"approve""#) }
    }
    try await until("no gate") { world.call.state.gatePrompt == nil }
  }

  @Test func aSignInOpensThePageAndCanWait() async throws {
    let world = try await LiveWorld.connected()
    try await world.gate(
      #"{"kind":"auth","tool":"mail","permission":"auto","authChallenge":{"service":"Mail","slot":"mail","authType":"oauth2","message":"Sign in to Mail.","authorizationUrl":"https://mail.example/sign-in","requiredScopes":["mail.read"]}}"#,
      name: "mail")
    let prompt = try #require(world.call.state.gatePrompt)
    let opened = Heard<String>()
    let answers = Heard<GateAnswer>()
    let screen = Screen(height: 520) {
      LiveGateCard(prompt: prompt, handle: "helper") { answers.add($0) }
        .theoremSignIn {
          opened.add($0.url.absoluteString)
          return true
        }
    }
    defer { screen.close() }
    try screen.press(words(.gateAuthNotNow))
    #expect(answers.all == [.deny])
    try screen.press(words(.gateAuthAuthorize))
    try await until("the sign-in") { answers.all.count == 2 }
    #expect(opened.all == ["https://mail.example/sign-in"])
    #expect(answers.all.last == .signedIn())
    try await Screen.draw("live-gate-sign-in", height: 520) {
      LiveGateCard(prompt: prompt, handle: "helper") { _ in }.padding()
    }
  }

  @Test func aDeniedCameraKeepsTheCall() async throws {
    let world = try LiveWorld(
      camera: MediaRefusal(name: "NotAllowedError", message: "Permission denied"))
    world.call.start()
    try await world.opens()
    await world.call.toggleVideo()
    try await until("the failure") { world.call.state.failure != nil }
    #expect(world.call.state.sessionActive && !world.call.state.isVideoOn)
    let said = try #require(world.call.state.failure?.error)
    let screen = Screen { TheoremLive(world.call) }
    defer { screen.close() }
    try await until("the words") { screen.said.contains(said) }
    try await Screen.draw("live-camera-denied") { TheoremLive(world.call) }
  }

  @Test func eachStateIsDrawn() async throws {
    let before = try LiveWorld()
    try await Screen.draw("live-landing") { TheoremLive(before.call) }
    try await Screen.draw("live-landing-large", growth: 2) { TheoremLive(before.call) }
    before.call.start()
    try await until("the start") { before.call.state.callStarted }
    try await Screen.draw("live-connecting") { TheoremLive(before.call) }

    let world = try await LiveWorld.connected()
    world.call.handlers.onSnapshot = { _ in }
    try await Screen.draw("live-listening") { TheoremLive(world.call, onMinimize: {}) }
    try await Screen.draw("live-tile", width: 280, height: 320) {
      LiveCallTile(world.call, onExpand: {}).padding(12)
    }
    world.call.toggleMic()
    try await until("the mute") { world.call.state.isMuted }
    try await Screen.draw("live-muted") { TheoremLive(world.call) }
    await world.call.toggleVideo()
    try await until("the camera") { world.call.state.isVideoOn }
    let marked = LiveVideoOptions().overlay { frame in
      Text(verbatim: "\(Int(frame.shown.frameWidth))").background(.yellow)
    }
    try await Screen.draw("live-camera") {
      TheoremLive(world.call, video: marked, onMinimize: {})
    }
    try await Screen.draw("live-camera-wide", width: 1100) {
      TheoremLive(world.call, video: marked, onMinimize: {})
    }
    try await Screen.draw("live-camera-large", growth: 2) {
      TheoremLive(world.call, onMinimize: {})
    }
    try await Screen.draw("live-tile-camera", width: 280, height: 320) {
      LiveCallTile(world.call, onExpand: {}).padding(12)
    }
    world.tool(#""arguments":{}"#)
    world.tool(#""at":1,"phase":"running","activity":"Looking through the long list of letters""#)
    try await until("the tool") { world.call.state.toolActive }
    try await Screen.draw("live-tool") { TheoremLive(world.call) }
    try await Screen.draw("live-tile-tool", width: 280, height: 320) {
      LiveCallTile(world.call, onExpand: {}).padding(12)
    }
    world.tool(#""at":1,"phase":"complete","output":1"#)
    try await until("the held step") { world.call.state.heldStep != nil }
    try await Screen.draw("live-held-step") { TheoremLive(world.call) }
  }

  @Test func aNewTryIsDrawn() async throws {
    let world = try await LiveWorld.connected()
    world.events(
      #"{"type":"provider_checkpoint","providerState":{"protocol":"external","provider":"company","version":1,"apiId":"model","compatibilityKey":"deployment","coveredHistoryLength":0,"coveredHistoryHash":"4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945","data":{"liveHandle":"handle-1"}}}"#
    )
    world.relay.tell(.closed(code: 1006, reason: "", clean: false))
    try await until("the new try") { world.call.state.liveState == .reconnecting }
    try await Screen.draw("live-reconnecting") { TheoremLive(world.call) }
  }

  @Test func theCaptionsAreDrawnAndWrite() async throws {
    let world = try await LiveWorld.connected("liveText")
    try await Screen.draw("live-captions-empty") { LiveCaptionsPanel(world.call) }
    world.call.sendText("hello " + String(repeating: "unbroken", count: 12))
    try await until("the line") { !world.call.state.rows.isEmpty }
    try await Screen.draw("live-captions-wide", width: 1100) { TheoremLive(world.call) }
    let bare = Screen { LiveCaptionsPanel(world.call, composer: .nothing) }
    bare.close()
  }

  @Test func bothSpeakersAndAnEarlierCallAreRows() async throws {
    let world = try await LiveWorld.connected()
    let call = world.call
    func said() -> [String] {
      call.state.rows.map {
        switch $0 {
        case .user(let row): "user: \(row.copyText)"
        case .assistant(let row): "agent: \(row.copyText)"
        case .divider: "divider"
        case .unknown: "unknown"
        }
      }
    }
    world.heard("One", from: "input")
    world.heard("Hello", from: "output")
    try await until("both speakers") { said() == ["user: One", "agent: Hello"] }

    world.relay.forget()
    let restart = Task { await call.restart() }
    try await world.opens()
    await restart.value
    world.heard("Two", from: "input")
    try await until("the second call") {
      said() == ["user: One", "agent: Hello", "divider", "user: Two"]
    }
    #expect(call.state.pastCalls.count == 1 && call.state.captionTurns.count == 1)
    #expect(Set(call.state.rows).count == 4)
    try await Screen.draw("live-captions-two-calls") { LiveCaptionsPanel(call) }
  }

  @Test func theEndIsDrawn() async throws {
    let world = try await LiveWorld.connected()
    world.events(
      #"{"type":"session","session":{"kind":"ended","message":"Time is up.","ended":{"cause":"go_away","code":1000,"closedAfterMs":5000}}}"#
    )
    world.relay.tell(.closed(code: 1000, reason: "", clean: true))
    try await until("the end") { world.call.state.canRestart }
    try await Screen.draw("live-ended") { TheoremLive(world.call) }
    try await Screen.draw("live-tile-ended", width: 280, height: 320) {
      LiveCallTile(world.call).padding(12)
    }
  }

  @Test func theGatesAreDrawn() async throws {
    let world = try await LiveWorld.connected()
    try await world.gate(
      permission,
      arguments: #"{"to":"ana@example.com","text":"\#(String(repeating: "unbroken", count: 14))"}"#)
    let prompt = try #require(world.call.state.gatePrompt)
    try await Screen.draw("live-gate", height: 520) {
      LiveGateCard(prompt: prompt, handle: "helper") { _ in }.padding()
    }
    try await Screen.draw("live-gate-large", height: 760, growth: 2) {
      LiveGateCard(prompt: prompt, handle: "helper") { _ in }.padding()
    }
  }
}
