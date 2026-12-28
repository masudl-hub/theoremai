import Foundation
import Testing
import TheoremWire

@testable import Theorem

/// Every scenario of the web client's call screen, played through the Swift call. After each step
/// the Swift call must show, send, tell and ask of the device what the web client did.
@Suite struct LiveScenarioTests {
  /// What a Swift app cannot do: it has no sound of its own to give, only `prepareAudio()`.
  static let webOnly: Set = [
    "sound a second press brings is let go, and the call keeps its own",
    "sound the app gives takes the place of the sound made ready, which is let go",
  ]

  static func calls() throws -> [ScenarioFiles.Scenario] {
    try ScenarioFiles.read("live").filter {
      $0.fields["call"] != nil && !webOnly.contains($0.name)
    }
  }

  @Test(arguments: try calls())
  @MainActor func goesAsOnTheWeb(_ scenario: ScenarioFiles.Scenario) async throws {
    await ScenarioTurns.shared.take()
    defer { Task { await ScenarioTurns.shared.leave() } }
    let player = try LivePlayer(scenario)
    #expect(scenario.trace.count == scenario.steps.count)
    var problems: [String] = []
    for (at, step) in scenario.steps.enumerated() {
      if let expected = step["expect"] {
        problems += try await player.levelProblems(expected, "step \(at)")
        continue
      }
      try await player.play(step)
      problems += try player.differences(from: scenario.trace[at], "step \(at)")
      if problems.count > 8 { break }
    }
    problems += player.unexpected
    #expect(problems.isEmpty, "\(problems.joined(separator: "\n"))")
    await player.world.connection.shutDown()
  }
}

/// Everything of the app that waits for the scenario to settle it, oldest first.
@MainActor private final class AppWaits {
  private var open: [String: [CheckedContinuation<JSONValue, any Error>]] = [:]

  func wait(_ kind: String) async throws -> JSONValue {
    try await withCheckedThrowingContinuation { open[kind, default: []].append($0) }
  }

  func has(_ kind: String) -> Bool { open[kind]?.isEmpty == false }

  func settle(_ kind: String, _ step: JSONValue) {
    guard let first = open[kind]?.removeFirst() else { return }
    if let fail = step["fail"]?.string {
      first.resume(throwing: CoreError(name: fail, message: "refused: \(fail)"))
    } else {
      first.resume(returning: step["value"] ?? .null)
    }
  }
}

@MainActor private final class LivePlayer {
  let world: ScriptedWorld
  private let device: ScriptedDevice
  private let journal = ScenarioJournal()
  private let waits = AppWaits()
  private let interfaces: [String: JSONValue]
  private let began: Double
  private var setup: JSONObject
  private var call: LiveCallController!
  private var logged = 0
  private var told = 0
  private var warned = 0
  private var results: Set<String> = []
  /// The sockets that the relay closed, which the web client closes once more.
  private var gone: Set<Int> = []
  /// Refusals of `update`, which Swift reports, since a set value throws nothing.
  private var refused: [String] = []
  /// All the web client's state, as its trace says it so far.
  private var state = JSONObject()

  init(_ scenario: ScenarioFiles.Scenario) throws {
    let device = ScriptedDevice(scenario.fields["device"])
    self.device = device
    interfaces = try ScenarioFiles.interfaces()
    setup = scenario.fields["call"]?.object ?? [:]
    world = ScriptedWorld(
      endpoint: "/api/theorem", at: "https://orchid.test", audio: device, cameras: device,
      openSocket: device.openSocket)
    began = world.now
    call = LiveCallController(
      world.connection, settings: try settings(), pageTools: pageTools(), handlers: handlers())
    call.follow()
  }

  var unexpected: [String] {
    let reports = world.reports.all.filter { report in !refused.contains(where: report.contains) }
    return reports + journal.unexpected
  }

  // MARK: The app

  private func settings() throws -> Client.LiveCallSettings {
    let own = [
      "iface", "connection", "onSnapshot", "pageTools", "onHostMessage", "hangUpReason",
    ]
    var plain = setup.filter { !own.contains($0.key) && $0.value != .null }
    // A browser takes a wish for the picture's size; the Swift app gives the size itself.
    if var video = plain["video"]?.object, let size = video["camera"]?.object {
      video["camera"] = .object(size.mapValues { $0["ideal"] ?? $0 })
      plain["video"] = .object(video)
    }
    plain["iface"] = interfaces[setup["iface"]?.string ?? ""]
    return try JSONValue.object(plain).read()
  }

  private func handlers() -> LiveCallController.Handlers {
    let (journal, waits, world) = (journal, waits, world)
    var handlers = LiveCallController.Handlers()
    var opening = setup["connection"]?.object ?? [:]
    let (isHeld, fails) = (opening["waits"] == true, opening["fails"]?.string)
    (opening["waits"], opening["fails"]) = (nil, nil)
    handlers.connection = { [opening] in
      if let fails { throw CoreError(name: fails, message: "no connection") }
      if isHeld { try await Self.held(world) { _ = try await waits.wait("connection") } }
      return try JSONValue.object(opening).read()
    }
    if let reason = setup["hangUpReason"]?.string { handlers.hangUpReason = { reason } }
    if setup["onSnapshot"] == true {
      handlers.onSnapshot = { journal.tell("onSnapshot", (try? .of($0)) ?? .null) }
    }
    handlers.onFrame = { journal.tell("onFrame", (try? .of($0)) ?? .null) }
    handlers.onTurnEvent = { journal.tell("onTurnEvent", (try? .of($0)) ?? .null) }
    handlers.onSessionClosing = {
      journal.tell("onSessionClosing", $0.map { .double($0) } ?? .null)
    }
    handlers.onSessionReady = { journal.tell("onSessionReady", (try? .of($0)) ?? .null) }
    handlers.onCallEnded = { journal.tell("onCallEnded", (try? .of($0)) ?? .null) }
    let hangsUp = setup["onHostMessage"] == "disconnect"
    if setup["onHostMessage"] != false {
      handlers.onHostMessage = { [weak self] message in
        journal.tell("onHostMessage", message)
        if hangsUp, message["kind"] == "hang_up" { self?.call.end() }
      }
    }
    return handlers
  }

  /// Runs what the world must not wait for, since only the scenario ends it.
  private static func held<Value: Sendable>(
    _ world: ScriptedWorld, _ run: @MainActor () async throws -> Value
  ) async throws -> Value {
    world.held += 1
    defer { world.held -= 1 }
    return try await run()
  }

  private func pageTools() -> [String: PageTool]? {
    guard let tools = setup["pageTools"]?.object else { return nil }
    let (journal, waits, world) = (journal, waits, world)
    return tools.dictionary.mapValues { tool in
      { call in
        journal.tell(
          "pageTool",
          [
            "name": .string(call.name), "args": .object(call.args), "callId": .string(call.callId),
            "operationId": .string(call.operationId),
          ])
        if let text = tool["throws"]?.string { throw Late(what: text) }
        var said = tool
        if tool["output"] == nil, tool["failed"] == nil {
          said = try await Self.held(world) { try await waits.wait("page") }
        }
        if let failed = said["failed"] { return .init(.failed(try failed.read())) }
        var result = PageToolResult.output(said["output"] ?? .null)
        if tool["afterDelivered"] != nil {
          result.afterDelivered = { journal.tell("afterDelivered", .null) }
        }
        if tool["afterHeard"] != nil {
          result.afterHeard = { journal.tell("afterHeard", .null) }
        }
        return result
      }
    }
  }

  // MARK: The steps

  func play(_ step: JSONValue) async throws {
    device.time = (world.now - began) / 1000
    if let ms = step["clock"]?.number { return try await world.advance(ms) }
    if let acts = step["together"]?.array {
      for act in acts { try one(act) }
    } else if let kind = step["settle"]?.string {
      if waits.has(kind) {
        waits.settle(kind, step)
      } else {
        try device.settle(kind, fail: step["fail"]?.string)
      }
    } else if let sound = step["microphone"] {
      device.speak(level: sound["level"]?.number ?? 0, samples: Int(sound["samples"]?.number ?? 0))
    } else if let picture = step["camera"] {
      try device.sees(picture)
      // The web client's camera tells of each picture; the core asks for one at each turn of a timer.
      try await world.advance(call.settings.video?.frameIntervalMs ?? 0)
    } else {
      try one(step)
    }
    try await world.settle()
  }

  private func one(_ step: JSONValue) throws {
    if let relay = step["relay"] {
      let socket = try device.socket(step["nth"]?.number.map { Int($0) })
      if relay["closes"] != nil { gone.insert(socket.nth) }
      return try socket.play(relay)
    }
    let (name, key) = (step["do"]?.string ?? "", step["as"]?.string)
    let run = try method(name, step["args"]?.array ?? [])
    // As a button does: what does not wait is done before the next act.
    let journal = journal
    Task { @MainActor in await journal.keep(name, as: name == "update" ? nil : key, run) }
  }

  private typealias Run = @MainActor () async throws -> JSONValue

  private func method(_ name: String, _ args: [JSONValue]) throws -> Run {
    let call = call!
    func calls(_ run: @escaping @MainActor (LiveCallController) async throws -> Void) -> Run {
      {
        try await run(call)
        return .null
      }
    }
    let first = args.first ?? .null
    switch name {
    case "start":
      let isVideo = first["video"] == true
      return calls { $0.start(video: isVideo) }
    case "update":
      for (key, value) in first.object ?? [:] { setup[key] = value }
      let (settings, tools, handlers) = (try settings(), pageTools(), handlers())
      let changed = first.object ?? [:]
      return calls { call in
        if changed["pageTools"] != nil { call.pageTools = tools }
        if changed["connection"] != nil { call.handlers = handlers }
        call.settings = settings
      }
    case "end": return calls { $0.end() }
    case "restart": return calls { await $0.restart() }
    case "close": return calls { $0.close() }
    case "prepareAudio": return calls { $0.prepareAudio() }
    case "toggleMic": return calls { $0.toggleMic() }
    case "toggleVideo": return calls { await $0.toggleVideo() }
    case "flipCamera": return calls { await $0.flipCamera() }
    case "snapshot": return calls { $0.snapshot() }
    case "grabFrame": return { try .of(try await call.grabFrame()) }
    case "sendText": return calls { $0.sendText(first.string) }
    case "setTextDraft": return calls { $0.textDraft = first.string ?? "" }
    case "resolveGate":
      return calls { $0.resolveGate(first["action"] == "allow" ? .allow : .deny) }
    default: throw Late(what: "a way to do \(name)")
    }
  }

  // MARK: What it came to

  /// How loud each side is, which no trace has: the scenario itself says it.
  func levelProblems(_ expected: JSONValue, _ place: String) async throws -> [String] {
    guard let levels = expected["levels"]?.object else { return [] }
    try await world.advance(50)
    let now = ["input": call.levels.input, "output": call.levels.output]
    return levels.compactMap { side, want in
      let level = now[side] ?? 0
      let isRight = want.number.map { $0 == level } ?? (level > 0)
      return isRight ? nil : "\(place).levels.\(side) is \(level), not \(want)"
    }
  }

  func differences(from trace: JSONValue, _ place: String) throws -> [String] {
    for (key, value) in trace["state"]?.object ?? [:] { state[key] = value }
    let problems = try updateProblems(from: trace, place)
    var got: JSONObject = [
      "log": Self.byPart(try newLog(), gone), "state": .object(try shown()),
    ]
    var want: JSONObject = [
      "log": Self.byPart(trace["log"]?.array ?? [], gone), "state": .object(state),
    ]
    want["results"] = trace["results"]?.object.map { fields in
      .object(fields.filter { $0.key != "u" || $0.value["failed"] == nil })
    }
    let news = journal.results.filter { !results.contains($0.key) }
    results.formUnion(news.keys)
    got["results"] = .object(JSONObject(news))
    want["results"] = want["results"] ?? [:]
    return problems
      + Self.plain(.object(got)).differences(from: Self.plain(.object(want)), place)
  }

  private func updateProblems(from trace: JSONValue, _ place: String) throws -> [String] {
    guard let message = trace["results"]?["u"]?["failed"]?["message"]?.string else { return [] }
    refused.append(message)
    return world.reports.all.contains { $0.contains(message) }
      ? [] : ["\(place) did not report '\(message)'"]
  }

  private func newLog() throws -> [JSONValue] {
    let (all, said, warnings) = (device.log, journal.told, world.warnings.all)
    defer { (logged, told, warned) = (all.count, said.count, warnings.count) }
    return all.dropFirst(logged)
      + warnings.dropFirst(warned).map { ["told": "warned", "value": .string($0)] }
      + said.dropFirst(told).flatMap { one in
        (one.object ?? [:]).map { ["told": .string($0.key), "value": $0.value] }
      }
  }

  private func shown() throws -> JSONObject {
    var shown = JSONObject(try ScenarioFiles.fields(of: call.state))
    for key in ["captionTurns", "caption", "rows", "draftVersion", "traces"] { shown[key] = nil }
    shown["captions"] = try .of(call.state.captions)
    return shown
  }

  /// The log of each part apart. What the core asks of the device and what it tells the app come to
  /// Swift on two threads, so only the order within a part is sure.
  private static func byPart(_ log: [JSONValue], _ gone: Set<Int>) -> JSONValue {
    var parts: [String: [JSONValue]] = [:]
    for entry in log {
      guard var fields = entry.object, fields["everyMs"] == nil else { continue }
      if fields["closed"] != nil, let nth = fields["socket"]?.number, gone.contains(Int(nth)) {
        continue
      }
      fields["reconnect"] = nil
      if fields["camera"] != nil, fields["opens"] != nil { fields["opens"] = true }
      let part = ["socket", "output", "camera"].first { fields[$0] != nil }
      var name = part.map { "\($0) \(fields[$0]?.number ?? 0)" } ?? "app"
      if fields["microphone"] != nil { name = "microphone" }
      if fields["told"] == "warned" { name = "warned" }
      // The script's relay says all its messages at once; a real one, and the app's, one by one,
      // so what waits for `ready` is told before the message that comes after it.
      if fields["told"] == "onHostMessage" { name = "onHostMessage" }
      parts[name, default: []].append(.object(fields))
    }
    return .object(JSONObject(parts.mapValues { .array($0) }))
  }

  /// Both sides in the same words. A failure is a `ClientFailure` in Swift and an `Error` on the web.
  private static func plain(_ value: JSONValue) -> JSONValue {
    value.mapObjects { fields in
      var rest = fields
      for key in ["errorStack", "videoPreview"] { rest[key] = nil }
      if fields["facingMode"] != nil { (rest["bytes"], rest["capturedAt"]) = (nil, nil) }
      if fields["cause"] == "failed" {
        let kind = fields["failure"]?["errorKind"] ?? fields["error"]?["kind"] ?? "internal"
        return ["cause": "failed", "kind": kind]
      }
      if fields["type"] == "malformed" {
        let web = fields["error"]
        return [
          "type": "malformed", "kind": fields["failure"]?["errorKind"] ?? web?["kind"] ?? .null,
          "message": fields["failure"]?["errorInternal"] ?? web?["message"] ?? .null,
        ]
      }
      // A browser's socket, as the app's, says an error before it closes this way; the script's
      // closes only.
      rest["errorInternal"] = fields["errorInternal"]?.string.map {
        .string($0.replacing("live socket error", with: "live socket closed before ready"))
      }
      if fields["operationId"] != nil { rest["grantId"] = nil }
      if fields["callId"] != nil, var state = fields["state"]?.object, state["phase"] != nil {
        state["operationId"] = nil
        rest["state"] = .object(state)
      }
      return rest == fields ? nil : plain(.object(rest))
    }.withoutNulls
  }
}
