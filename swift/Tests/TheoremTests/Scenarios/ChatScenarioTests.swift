import Foundation
import Testing
import TheoremWire

@testable import Theorem

/// Every chat scenario of the web client, played through the Swift chat. After each step the Swift
/// chat must show, send and tell what the web client did.
@Suite struct ChatScenarioTests {
  @Test(arguments: try ScenarioFiles.read("chat"))
  @MainActor func goesAsOnTheWeb(_ scenario: ScenarioFiles.Scenario) async throws {
    await ScenarioTurns.shared.take()
    defer { Task { await ScenarioTurns.shared.leave() } }
    let player = try ChatPlayer(scenario)
    #expect(scenario.trace.count == scenario.steps.count + 1)
    var problems = try await player.differences(from: scenario.trace[0], "start")
    for (at, step) in scenario.steps.enumerated() where step["expect"] == nil {
      try await player.play(step)
      problems += try await player.differences(from: scenario.trace[at + 1], "step \(at)")
      if problems.count > 8 { break }
    }
    problems += player.world.reports.all + player.journal.unexpected
    #expect(problems.isEmpty, "\(problems.joined(separator: "\n"))")
    await player.world.connection.shutDown()
  }
}

/// What the app was told and what its calls gave, as the web client's trace has it.
@MainActor final class ScenarioJournal {
  var told: [JSONValue] = []
  private(set) var results: [String: JSONValue] = [:]
  private(set) var unexpected: [String] = []
  private var toldBefore = 0
  private var sentBefore = 0
  private var resultsBefore: Set<String> = []
  private var abortedBefore: Set<String> = []

  func tell(_ name: String, _ value: JSONValue) { told.append([name: value]) }

  // why: `run` stays on the main thread. Two that leave it to begin can come back in either order.
  func keep(
    _ name: String, as key: String?, _ run: @MainActor () async throws -> JSONValue
  ) async {
    do {
      let value = try await run()
      if let key { results[key] = ["value": value] }
    } catch {
      if let key {
        results[key] = ["failed": Self.fields(error)]
      } else {
        unexpected.append("\(name) failed: \(error)")
      }
    }
  }

  static func fields(_ error: any Error) -> JSONValue {
    guard let error = error as? ClientError else { return ["thrown": .string("\(error)")] }
    var fields: JSONObject = ["name": .string(error.name), "message": .string(error.message)]
    fields["kind"] = error.kind.map { .string($0.rawValue) }
    fields["publicMessage"] = error.publicMessage.map { .string($0) }
    return .object(fields)
  }

  /// What happened since the last call, in the words of a trace.
  func changes(_ host: ScriptedNetwork, sendsWire: Bool) throws -> JSONValue {
    let all = host.all
    let sent = try all.dropFirst(sentBefore).map { try $0.fields(sendsWire: sendsWire) }
    let aborted = all.filter(\.isAborted).map { "\($0.route).\($0.nth)" }
      .filter { !abortedBefore.contains($0) }
    let news = results.filter { !resultsBefore.contains($0.key) }
    let told = told.dropFirst(toldBefore)
    (sentBefore, toldBefore) = (all.count, self.told.count)
    abortedBefore.formUnion(aborted)
    resultsBefore.formUnion(news.keys)
    var fields = JSONObject()
    if !sent.isEmpty { fields["sent"] = .array(sent) }
    if !aborted.isEmpty { fields["aborted"] = .array(aborted.map { .string($0) }) }
    if !told.isEmpty { fields["told"] = .array(Array(told)) }
    if !news.isEmpty { fields["results"] = .object(JSONObject(news)) }
    return .object(fields)
  }
}

@MainActor private final class ChatPlayer {
  let world: ScriptedWorld
  let journal = ScenarioJournal()
  private let interfaces: [String: JSONValue]
  private let files: [String: ClientFile]
  private let sendsWire: Bool
  private var setup: JSONObject
  private var described: Wire.ProfileInterface?
  private var profile: InterfaceController?
  private var conversation: String?
  private var chat: ChatController!
  private var describes: Set<String> = []
  private var heldBefore: Client.ChatHeld?
  private var listeners = 0
  /// All the web client's state, as its trace says it so far.
  private var state = JSONObject()

  init(_ scenario: ScenarioFiles.Scenario) throws {
    let http = scenario.fields["http"]
    setup = scenario.fields["chat"]?.object ?? [:]
    interfaces = try ScenarioFiles.interfaces()
    files = (scenario.fields["files"]?.object ?? [:]).dictionary.mapValues { file in
      ClientFile(
        data: Data((file["text"]?.string ?? "").utf8), name: file["name"]?.string ?? "",
        type: file["type"]?.string ?? "")
    }
    sendsWire = http?["sendWireVersion"] == true
    let endpoint = http?["endpoint"]?.string ?? "/api/theorem"
    world = ScriptedWorld(
      endpoint: endpoint,
      answers: (scenario.fields["answers"]?.object ?? [:]).dictionary,
      credentials: try http?["credentials"]?.read() ?? .sameOrigin,
      headers: try http?["headers"]?.read() ?? [:])
    setup["endpoint"] = .string(endpoint)
    conversation = setup["conversation"]?.string
    try make()
  }

  private func make() throws {
    chat = ChatController(
      world.connection, settings: try settings(), pageTools: pageTools(), handlers: handlers())
    chat.followsAtFirstUse = false
  }

  // MARK: The app

  private func settings() throws -> Client.ChatSettings {
    var plain = setup.filter {
      !["iface", "refText", "sentIdOf", "pageTools"].contains($0.key) && $0.value != .null
    }
    for key in ["initialFiles", "initialVoice"] {
      guard let names = plain[key]?.array else { continue }
      plain[key] = .array(try names.map { try .of(file($0.string)) })
    }
    var settings: Client.ChatSettings = try JSONValue.object(plain).read()
    if let name = setup["iface"]?.string { settings.iface = try interfaces[name]?.read() }
    settings.iface = described ?? settings.iface
    return settings
  }

  private func handlers() -> ChatController.Handlers {
    let journal = journal
    var handlers = ChatController.Handlers()
    if let names = setup["refText"]?.object {
      handlers.refText = { names[$0.id]?.string ?? $0.id }
    }
    if let field = setup["sentIdOf"]?.string { handlers.sentIdOf = { $0[field]?.string } }
    handlers.onConversationChange = { [weak self] ref in
      self?.conversation = ref
      journal.tell("onConversationChange", ref.map { .string($0) } ?? .null)
    }
    handlers.onOptionsChange = { journal.tell("onOptionsChange", (try? .of($0)) ?? .null) }
    handlers.onTurnEvent = { journal.tell("onTurnEvent", (try? .of($0)) ?? .null) }
    return handlers
  }

  private func pageTools() -> [String: PageTool]? {
    guard let tools = setup["pageTools"]?.object else { return nil }
    let (journal, world) = (journal, world)
    return tools.dictionary.mapValues { answer in
      { call in
        journal.tell(
          "pageTool",
          [
            "name": .string(call.name), "args": .object(call.args), "callId": .string(call.callId),
            "operationId": .string(call.operationId),
          ])
        if answer["holds"] != nil {
          world.held += 1
          try await Task.sleep(for: .seconds(3600))
        }
        if let text = answer["throws"]?.string { throw Late(what: text) }
        if let failed = answer["failed"] { return .init(.failed(try failed.read())) }
        var result = PageToolResult.output(answer["output"] ?? .null)
        if answer["afterDelivered"] != nil {
          result.afterDelivered = { journal.tell("afterDelivered", .string(call.name)) }
        }
        if answer["afterHeard"] != nil {
          result.afterHeard = { journal.tell("afterHeard", .string(call.name)) }
        }
        return result
      }
    }
  }

  private func file(_ name: String?) throws -> ClientFile {
    guard let file = files[name ?? ""] else { throw Late(what: "a file \(name ?? "")") }
    return file
  }

  // MARK: The steps

  func play(_ step: JSONValue) async throws {
    if let ms = step["clock"]?.number { return try await world.advance(ms) }
    if step["do"] != nil {
      try act(step)
    } else if let acts = step["together"]?.array {
      for one in acts { try act(one) }
    } else if let answers = step["answers"]?.object {
      world.host.answer(answers.dictionary)
    } else if let changed = step["reload"]?.object {
      try await reload(changed)
    } else if let route = step["host"]?.string {
      try world.host.at(route, step["nth"]?.number.map { Int($0) }).send(try value(step))
    }
    try await world.settle()
  }

  /// `value` with each reference in it read: an interface, a file, something seen before.
  private func value(_ value: JSONValue) throws -> JSONValue {
    try value.mapObjects { fields in
      if let name = fields["$iface"]?.string { return interfaces[name] }
      if let name = fields["$file"]?.string { return try .of(file(name)) }
      guard let path = fields["$from"]?.string else { return nil }
      let root: JSONValue = [
        "state": .object(JSONObject(try ScenarioFiles.fields(of: chat.state))),
        "sent": .object(
          JSONObject(
            try Dictionary(grouping: world.host.all, by: \.route)
              .mapValues { .array(try $0.map { try $0.fields(sendsWire: sendsWire) }) })),
        "results": .object(JSONObject(journal.results)),
      ]
      guard let found = root.at(path) else { throw Late(what: "a value at \(path)") }
      return found
    }
  }

  /// Runs in a task of its own, which starts in the order the acts came.
  private func act(_ act: JSONValue) throws {
    let name = act["do"]?.string ?? ""
    let run = try method(name, try (act["args"]?.array ?? []).map(value))
    let (journal, key) = (journal, act["as"]?.string)
    // The answer of a profile that the web client asks for is in the state of its controller.
    if name == "describe", let key { describes.insert(key) }
    Task { @MainActor in await journal.keep(name, as: name == "describe" ? nil : key, run) }
  }

  private typealias Run = @MainActor () async throws -> JSONValue

  private func method(_ name: String, _ args: [JSONValue]) throws -> Run {
    func calls(_ run: @escaping @MainActor (ChatController) async throws -> Void) -> Run {
      let chat = chat!
      return {
        try await run(chat)
        return .null
      }
    }
    let (first, second) = (args.first ?? .null, args.dropFirst().first)
    let text = first.string ?? ""
    let added = first["$append"]
    switch name {
    case "subscribe":
      listeners += 1
      return calls { $0.follow() }
    case "unsubscribe":
      listeners -= 1
      return listeners == 0 ? calls { $0.unfollow() } : calls { _ in }
    case "describe": return { try await self.describe() }
    case "update":
      for (key, value) in first.object ?? [:] { setup[key] = value }
      let settings = try settings()
      return calls { $0.settings = settings }
    case "sendText":
      let options: Client.SendTextOptions = try second?.read() ?? .init()
      let chat = chat!
      return {
        guard let sent = try await chat.sendText(text, options) else { return .null }
        return try .of(sent)
      }
    case "answer":
      let response: Wire.AskResponse = try first.read()
      let files: [ClientFile] = try second?.read() ?? []
      let chat = chat!
      return {
        switch try await chat.answer(response, files: files) {
        case .sent(let turn): return ["blocks": try .of(turn.blocks)]
        case .issues(let issues): return ["issues": try .of(issues)]
        case nil: return .null
        }
      }
    case "setDraftText":
      return calls { $0.draftText = added?.string.map { [old = $0.draftText] in old + $0 } ?? text }
    case "setDraftParts":
      let parts: [Wire.UserPart]? = try first.read()
      return calls { $0.draftParts = parts }
    case "setPendingFiles", "setPendingVoice":
      let isVoice = name == "setPendingVoice"
      let more: [ClientFile] = try added.map { [try $0.read()] } ?? first.read()
      return calls { chat in
        let old = isVoice ? chat.state.pendingVoice : chat.state.pendingFiles
        let files = added == nil ? more : old + more
        if isVoice { chat.setPendingVoice(files) } else { chat.setPendingFiles(files) }
      }
    case "setPendingMessages":
      let messages: [Client.ComposerPendingMessage] = try first.read()
      return calls { $0.setPendingMessages(messages) }
    case "setIssues":
      let issues: [Client.AttachmentValidationIssue] = try first.read()
      return calls { $0.setIssues(issues) }
    case "submit": return calls { await $0.submit() }
    case "stop": return calls { $0.stop() }
    case "refresh": return calls { await $0.refresh() }
    case "loadEarlier": return calls { await $0.loadEarlier() }
    case "enqueue":
      let kind: Client.ComposerPendingMessageKind = try first.read()
      return calls { await $0.enqueue(kind) }
    case "pend":
      let message: Client.ComposerPendingMessage = try first.read()
      return calls { await $0.pend(message) }
    case "sendNow":
      let message: Client.ComposerPendingMessage? = try args.first?.read()
      return calls { await $0.sendNow(message) }
    case "menuAction":
      let action: Client.ComposerMenuAction = try first.read()
      return calls { $0.menuAction(action) }
    case "restorePending": return calls { await $0.restorePending(text) }
    case "queuePending": return calls { $0.queuePending(text) }
    case "movePending":
      let isUp = second == "up"
      return calls { $0.movePending(text, up: isUp) }
    case "retry": return calls { await $0.retry(text) }
    case "edit": return calls { await $0.edit(text) }
    case "decide": return calls { await $0.resolveGate(text == "allow" ? .allow : .deny) }
    case "authenticate": return calls { await $0.resolveGate(.signedIn(secret: first.string)) }
    case "branch":
      let index = Int(first.number ?? 0)
      return calls { await $0.branch(at: index) }
    case "setGeneration":
      let (model, effort) = (first["modelId"]?.string ?? "", first["effort"]?.string)
      return calls { $0.setGeneration(modelId: model, effort: effort) }
    case "pickOption":
      let picked = second?.string ?? ""
      return calls { $0.pickOption(text, picked) }
    default: throw Late(what: "a way to do \(name)")
    }
  }

  /// Asks for the profile apart from the chat, as an app that shows its name elsewhere does.
  private func describe() async throws -> JSONValue {
    if let profile {
      profile.reload()
    } else {
      profile = InterfaceController(world.connection, endpoint: setup["endpoint"]?.string)
      profile?.follow()
    }
    return .null
  }

  private func takeProfile() throws {
    guard described == nil, let iface = profile?.state.iface else { return }
    described = iface
    chat.settings = try settings()
  }

  private func reload(_ changed: JSONObject) async throws {
    let state = chat.state
    let kept = (
      pending: try JSONValue.of(Client.keptPending(.init(pendingMessages: state.pendingMessages))),
      notSent: try JSONValue.of(Client.keptOutgoing(.init(outgoing: state.outgoing)))
    )
    chat.unfollow()
    world.host.drop()
    setup["conversationView"] = nil
    setup["conversation"] = conversation.map { .string($0) }
    setup["initialText"] = .string(state.draftText)
    setup["initialFiles"] = .array(try state.pendingFiles.map { .string(try name(of: $0.id)) })
    setup["initialVoice"] = .array(try state.pendingVoice.map { .string(try name(of: $0.id)) })
    setup["initialPending"] = kept.pending
    setup["initialNotSent"] = kept.notSent
    for (key, value) in changed { setup[key] = value }
    try make()
    if listeners > 0 { chat.follow() }
  }

  private func name(of id: String) throws -> String {
    guard let name = files.first(where: { $0.value.id == id })?.key else {
      throw Late(what: "a name for a file")
    }
    return name
  }

  // MARK: What it came to

  /// What only Swift has.
  private static let own: Set = [
    "rows", "pickers", "described", "describeFailure", "draftVersion", "workingSince",
    "backgroundJobs", "runningTools",
  ]

  func differences(from trace: JSONValue, _ place: String) async throws -> [String] {
    let session = try await chat.session()
    try await world.settle()
    if profile != nil {
      try takeProfile()
      try await world.settle()
    }
    for (key, value) in trace["state"]?.object ?? [:] { state[key] = value }
    for key in trace["gone"]?.array ?? [] { state[key.string ?? ""] = nil }

    var shown = JSONObject(try ScenarioFiles.fields(of: chat.state))
    for key in Self.own where state[key] == nil { shown[key] = nil }
    shown["session"] = profile == nil ? session : try await chat.session()
    var want = trace.object ?? [:]
    for key in ["gone", "heard", "again"] { want[key] = nil }
    want["state"] = .object(state)
    var problems = holdProblems(from: trace, place)
    if var held = shown["held"]?.object {
      held["count"] = nil
      shown["held"] = .object(held)
    }
    if var results = want["results"]?.object {
      for key in describes {
        guard let result = results[key] else { continue }
        results[key] = nil
        problems += try profileDifferences(from: result, "\(place).results.\(key)")
      }
      want["results"] = results.isEmpty ? nil : .object(results)
    }
    var got = try journal.changes(world.host, sendsWire: sendsWire).object ?? [:]
    got["state"] = .object(shown)
    return try problems + plain(.object(got)).differences(from: plain(.object(want)), place)
  }

  /// The web client gives a hold again as a new object. In Swift its count goes up.
  private func holdProblems(from trace: JSONValue, _ place: String) -> [String] {
    let held = chat.state.held
    defer { heldBefore = held }
    guard let held, let before = heldBefore, held.message == before.message else { return [] }
    let isAgain = trace["again"]?.array?.contains("held") ?? false
    return (held.count > before.count) == isAgain
      ? [] : ["\(place).held was \(isAgain ? "not " : "")given again"]
  }

  private func profileDifferences(from result: JSONValue, _ place: String) throws -> [String] {
    guard let failed = result["failed"] else {
      return try JSONValue.of(profile?.state.iface)
        .differences(from: result["value"] ?? .null, place)
    }
    let failure = profile?.state.failure
    let problems = try JSONValue.of(failure?.errorKind.rawValue)
      .differences(from: failed["kind"] ?? .null, "\(place).kind")
    guard let text = failed["publicMessage"] else { return problems }
    return try problems + JSONValue.of(failure?.error).differences(from: text, "\(place).error")
  }

  /// Both sides in the same words: no nulls and no stacks, and each file by its name. What the web
  /// client's types do not declare goes too: the grant of a page tool's call, and the operation in
  /// the state of a tool, which the tool itself has.
  private func plain(_ value: JSONValue) throws -> JSONValue {
    try value.mapObjects { fields in
      if let name = fields["$iface"]?.string { return interfaces[name] }
      if fields["$theorem"] == "file", let id = fields["id"]?.string {
        // A file that came back from a message to edit is a new one, which the trace shows whole.
        if let name = try? name(of: id) { return ["$file": .string(name)] }
        return .object(fields.filter { ["name", "type", "size"].contains($0.key) })
      }
      if fields["type"] == "malformed" {
        // A `ClientFailure` in Swift and an `Error` on the web, whose message the trace leaves out;
        // the chat's own `failure`, compared beside it, has the message.
        let kind = fields["failure"]?["errorKind"] ?? fields["error"]?["kind"] ?? .null
        return ["type": "malformed", "kind": kind]
      }
      var rest = fields
      rest["errorStack"] = nil
      if fields["operationId"] != nil { rest["grantId"] = nil }
      if fields["callId"] != nil, var state = fields["state"]?.object, state["phase"] != nil {
        state["operationId"] = nil
        rest["state"] = .object(state)
      }
      return rest == fields ? nil : try plain(.object(rest))
    }.withoutNulls
  }
}
