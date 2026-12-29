import Foundation
import Testing
import TheoremWire

@testable import Theorem

/// The scenarios of the smaller controllers, played through those of Swift.
///
/// Left out is what Swift has no part of. A Swift controller keeps the endpoint it was made with,
/// and follows until it is let go, so no scenario that changes the host or stops following is here.
/// The scenarios of `caption-log` and `chat-view` play parts that Swift shows only as the state of a
/// call and of a chat, whose own scenarios are played.
@Suite struct ControllerScenarioTests {
  static func played() throws -> [ScenarioFiles.Scenario] {
    try ScenarioFiles.read("controllers").filter { scenario in
      let isSwift = scenario.fields["make"]?.array?.contains {
        ControllerPlayer.kinds.contains($0["call"]?.string ?? "")
      }
      let acts = scenario.steps.flatMap { $0["together"]?.array ?? [$0] }
      return isSwift == true
        && !acts.contains { act in
          act["do"] == "unsubscribe"
            || act["args"]?[0]?["transport"]?["$kept"] == "t2"
        }
    }
  }

  @Test(arguments: try played())
  @MainActor func goesAsOnTheWeb(_ scenario: ScenarioFiles.Scenario) async throws {
    await ScenarioTurns.shared.take()
    defer { Task { await ScenarioTurns.shared.leave() } }
    let player = try ControllerPlayer(scenario)
    #expect(scenario.trace.count == scenario.steps.count + 1)
    var problems = try player.differences(from: scenario.trace[0], "start")
    for (at, step) in scenario.steps.enumerated() where step["expect"] == nil {
      try await player.play(step)
      problems += try player.differences(from: scenario.trace[at + 1], "step \(at)")
      if problems.count > 8 { break }
    }
    problems += player.world.reports.all + player.journal.unexpected
    #expect(problems.isEmpty, "\(problems.joined(separator: "\n"))")
    await player.world.connection.shutDown()
  }
}

@MainActor private final class ControllerPlayer {
  typealias Run = @MainActor () async throws -> JSONValue

  nonisolated static let kinds: Set = [
    "createDecisionController", "createEmbeddingController", "createEmbeddingIndexController",
    "createHostController", "createInterfaceController",
  ]

  private enum Made {
    case decision(DecisionController)
    case embedding(EmbeddingController)
    case index(EmbeddingIndexController)
    case host(HostController)
    case interface(InterfaceController)
  }

  let world: ScriptedWorld
  let journal = ScenarioJournal()
  private let made: Made
  private var isFollowed = false
  private var isTogether = false
  private var state = JSONObject()

  init(_ scenario: ScenarioFiles.Scenario) throws {
    let make = scenario.fields["make"]?.array ?? []
    let endpoint = scenario.fields["endpoint"]?.string ?? "/api/theorem"
    world = ScriptedWorld(
      endpoint: endpoint, answers: (scenario.fields["answers"]?.object ?? [:]).dictionary)
    let connection = world.connection
    switch make.last?["call"] {
    case "createDecisionController": made = .decision(.init(connection, endpoint: endpoint))
    case "createEmbeddingController": made = .embedding(.init(connection, endpoint: endpoint))
    case "createEmbeddingIndexController": made = .index(.init(connection, endpoint: endpoint))
    case "createInterfaceController": made = .interface(.init(connection, endpoint: endpoint))
    default:
      let tools = make.last?["args"]?[0]?["pageTools"]
      made = .host(
        .init(connection, endpoint: endpoint, pageTools: Self.pageTools(tools, journal)))
    }
  }

  private static func pageTools(_ tools: JSONValue?, _ journal: ScenarioJournal)
    -> [String: PageTool]?
  {
    tools?["$pageTools"]?.object?.dictionary.mapValues { tool in
      let output = tool["output"] ?? .null
      let run: PageTool = { _ in .output(output) }
      return run
    }
  }

  // MARK: The steps

  func play(_ step: JSONValue) async throws {
    isTogether = step["together"] != nil
    if let ms = step["clock"]?.number { return try await world.advance(ms) }
    if let route = step["host"]?.string {
      try world.host.at(route, step["nth"]?.number.map { Int($0) }).send(step)
    } else {
      for act in step["together"]?.array ?? [step] {
        let run = try method(act["do"]?.string ?? "", try (act["args"]?.array ?? []).map(read))
        let (journal, name, key) = (journal, act["do"]?.string ?? "", act["as"]?.string)
        Task { @MainActor in await journal.keep(name, as: key, run) }
      }
    }
    try await world.settle()
  }

  /// An argument, with the id that the state holds in place of its path.
  private func read(_ arg: JSONValue) throws -> JSONValue {
    guard arg["$kept"] == "state.calls.0.id" else { return arg }
    guard case .host(let host) = made, let call = host.state.calls.first else {
      throw Late(what: "a call of the host")
    }
    return .string(call.id)
  }

  private func method(_ name: String, _ args: [JSONValue]) throws -> Run {
    func calls(_ run: @escaping @MainActor () async throws -> Void) -> Run {
      {
        try await run()
        return .null
      }
    }
    let (first, second) = (args.first ?? .null, args.count > 1 ? args[1] : nil)
    if name == "subscribe" { isFollowed = true }
    switch (made, name) {
    case (.decision(let it), "subscribe"): return calls { it.follow() }
    case (.decision(let it), "cancel"): return calls { it.cancel() }
    case (.decision(let it), "decide"):
      let assets: [String: Client.DecisionAsset]? = try second?.read()
      return calls {
        await it.decide(first, assets: assets, input: args.count > 2 ? args[2] : nil)
      }
    case (.embedding(let it), "subscribe"): return calls { it.follow() }
    case (.embedding(let it), "cancel"): return calls { it.cancel() }
    case (.embedding(let it), "embed"):
      let (inputs, options) = (
        try first.read() as [Client.EmbeddingInput], try second?.read() as Client.EmbedOptions?
      )
      return calls { await it.embed(inputs, options) }
    case (.index(let it), "cancel"): return calls { it.cancel() }
    case (.index(let it), "index"):
      let inputs: [Client.EmbeddingInput] = try first.read()
      let rules: Client.EmbeddingRules = try (second ?? .null).read()
      return calls { await it.index(inputs, rules: rules) }
    case (.interface(let it), "subscribe"): return calls { it.follow() }
    case (.host(let it), "subscribe"): return calls { it.follow() }
    case (.host(let it), "update"):
      let tools = Self.pageTools(first["pageTools"], journal)
      return calls { it.pageTools = tools }
    case (.host(let it), "run"):
      let name = first.string ?? ""
      return { .string(try await it.run(name, second ?? .null)) }
    case (.host(let it), "answer"):
      let id = first.string ?? ""
      let answer: GateAnswer =
        switch second?["action"] {
        case "allow": .allow
        case "deny": .deny
        default: .signedIn(secret: second?["secret"]?.string)
        }
      return calls { await it.answer(id, answer) }
    case (.host(let it), "cancel"):
      let id = first.string ?? ""
      return calls { it.cancel(id) }
    case (.host(let it), "cancelAll"): return calls { it.cancelAll() }
    default: throw Late(what: "a way to do \(name)")
    }
  }

  // MARK: What it came to

  func differences(from trace: JSONValue, _ place: String) throws -> [String] {
    for (key, value) in trace["state"]?.object ?? [:] { state[key] = value }
    var got = try journal.changes(world.host, sendsWire: false).object ?? [:]
    // Swift asks what the host has at the first use, not only once a screen follows.
    if !isFollowed {
      let sent = (got["sent"]?.array ?? []).filter { $0["route"] != "describe" }
      got["sent"] = sent.isEmpty ? nil : .array(sent)
    }
    // Two presses at once reach the core one after the other, so the request of the first is sent
    // and stopped in the same step. The web client stops it before it is sent.
    if isTogether, var sent = got["sent"]?.array, let stopped = got["aborted"]?.array,
      stopped.count == sent.count - 1
    {
      sent.removeFirst(stopped.count)
      (got["sent"], got["aborted"]) = (.array(sent), nil)
    }
    got["state"] = .object(try shown())
    var want = JSONObject()
    for key in ["sent", "aborted", "results"] { want[key] = trace[key] }
    want["state"] = .object(state)
    return Self.plain(.object(got)).differences(from: Self.plain(.object(want)), place)
  }

  private func shown() throws -> JSONObject {
    switch made {
    case .decision(let it): JSONObject(try ScenarioFiles.fields(of: it.state))
    case .embedding(let it): JSONObject(try ScenarioFiles.fields(of: it.state))
    case .index(let it): JSONObject(try ScenarioFiles.fields(of: it.state))
    case .host(let it): JSONObject(try ScenarioFiles.fields(of: it.state))
    case .interface(let it): JSONObject(try ScenarioFiles.fields(of: it.state))
    }
  }

  private static func plain(_ value: JSONValue) -> JSONValue {
    value.mapObjects { fields in
      var rest = fields
      rest["errorStack"] = nil
      if var state = fields["state"]?.object, fields["callId"] != nil {
        state["operationId"] = nil
        rest["state"] = .object(state)
      }
      return rest == fields ? nil : plain(.object(rest))
    }.withoutNulls
  }
}
