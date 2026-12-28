import Foundation
import JavaScriptCore
import TheoremWire
import os

@testable import Theorem

/// The world a scenario runs in: a clock that moves only when told, ids in order, and a host that
/// answers as the scenario says. It is what `tests/scenarios/world.ts` is to the web client.
@MainActor final class ScriptedWorld {
  let host: ScriptedNetwork
  let connection: HostConnection
  let reports: Heard<String>
  /// What the core warned the developer of.
  let warnings: Heard<String>
  /// Questions of the core that the app never answers.
  var held = 0

  init(
    endpoint: String, answers: [String: JSONValue] = [:], at address: String = "https://app.test",
    credentials: Client.Credentials = .sameOrigin, headers: [String: String] = [:],
    audio: (any HostAudio)? = nil, cameras: (any HostCameras)? = nil,
    openSocket: ScriptedNetwork.OpenSocket? = nil,
    make: ((CoreHost) -> HostConnection)? = nil
  ) {
    let base = URL(string: address)!
    let (reports, warnings) = (Heard<String>(), Heard<String>())
    let host = ScriptedNetwork(
      base: address, endpoint: endpoint, answers: answers, openSocket: openSocket)
    var ask: (@Sendable () async throws -> [String: String])?
    if !headers.isEmpty { ask = { headers } }
    let core = CoreHost(
      baseURL: base, network: host, audio: audio, cameras: cameras,
      report: { report in
        switch report {
        case .uncaught(let text): reports.add(text)
        case .log(.warn, let text): warnings.add(text)
        case .log: break
        }
      },
      prepare: { context in
        try ScriptFiles.prepare(context)
        context.evaluateScript(Self.clock)
      })
    (self.host, self.reports, self.warnings) = (host, reports, warnings)
    connection =
      make?(core)
      ?? HostConnection(core, credentials: credentials, headers: ask)
    // why: A change waits for the next frame of the screen, and a trace has it in the step that
    // made it. So the wait for a frame, which `flush` ends, is no wait here.
    let engine = connection.engine.core
    engine.queue.async {
      engine.context?.evaluateScript(
        """
        performance.now = () => Date.now();
        (() => {
          const wait = setTimeout;
          globalThis.setTimeout = (run, ms, ...args) =>
            wait(run, run?.name === 'flush' ? 0 : ms, ...args);
        })()
        """)
    }
  }

  private nonisolated static let clock = """
    (() => {
      let time = 1767225600000, alarm = null, ids = 0;
      Object.defineProperty(Date, 'now', { value: () => time, configurable: true });
      Object.assign(theoremHost, {
        now: () => time,
        setAlarm: (ms, ring) => void (alarm = { at: time + Math.max(0, ms), ring }),
        randomBytes: (count) => {
          const bytes = new Uint8Array(count);
          if (count === 16) new DataView(bytes.buffer).setUint32(12, ++ids);
          return bytes.buffer;
        },
      });
      globalThis.scriptedClock = {
        now: () => time,
        fire(until) {
          if (!alarm || alarm.at > until) return false;
          const { at, ring } = alarm;
          alarm = null;
          time = Math.max(time, at);
          ring();
          return true;
        },
        set: (to) => void (time = to),
      };
    })()
    """

  @discardableResult private func run(_ script: String) -> JSONValue {
    let core = connection.engine.core
    return core.queue.sync {
      guard let value = core.context?.evaluateScript(script) else { return .null }
      return value.isBoolean ? .bool(value.toBool()) : .double(value.toDouble())
    }
  }

  /// Milliseconds since 1970 on the scenario's clock.
  var now: Double { run("scriptedClock.now()").number ?? 0 }

  /// Lets all that is under way run on, and each timer that is due now.
  func settle() async throws {
    repeat { try await quiet() } while run("scriptedClock.fire(scriptedClock.now())") == true
  }

  /// Moves the clock on by `ms`, stopping at each timer on the way.
  func advance(_ ms: Double) async throws {
    let end = now + ms
    while run("scriptedClock.fire(\(end))") == true { try await settle() }
    run("scriptedClock.set(\(end))")
    try await settle()
  }

  /// Waits until the core, the main thread and the app's answers have nothing left to do.
  private func quiet() async throws {
    let core = connection.engine.core
    let limit = ContinuousClock.now + .seconds(60)
    var calm = 0
    while calm < 3 {
      await withCheckedContinuation { done in
        core.queue.async { DispatchQueue.main.async { done.resume() } }
      }
      await Task.yield()
      calm = core.queue.sync { core.promises.count } == held ? calm + 1 : 0
      guard ContinuousClock.now < limit else { throw Late(what: "the app's answers") }
    }
  }
}

/// The host of a scenario: each request in order, and how it answers those the scenario does not.
final class ScriptedNetwork: HostNetwork {
  final class Request: Running {
    private struct State {
      var isOpen = true
      var isAborted = false
      var hasHead = false
    }
    let route: String
    let nth: Int
    let path: String
    let sent: HostRequest
    private let tell: @Sendable (ResponseEvent) -> Void
    private let state = OSAllocatedUnfairLock(initialState: State())

    init(
      route: String, nth: Int, path: String, sent: HostRequest,
      tell: @escaping @Sendable (ResponseEvent) -> Void
    ) {
      (self.route, self.nth, self.path, self.sent, self.tell) = (route, nth, path, sent, tell)
    }

    var isOpen: Bool { state.withLock(\.isOpen) }
    var isAborted: Bool { state.withLock(\.isAborted) }

    func stop() {
      state.withLock {
        if $0.isOpen { $0.isAborted = true }
        $0.isOpen = false
      }
    }

    func drop() { state.withLock { $0.isOpen = false } }

    func send(_ answer: JSONValue) throws {
      guard isOpen else { throw Late(what: "an open request to \(path)") }
      let chunks = try Self.chunks(answer)
      let fails = answer["fail"]?.string
      let isWhole = answer["end"] == true || answer["json"] != nil
      let mustOpen = state.withLock { state in
        defer { state.hasHead = true }
        return !state.hasHead
      }
      if mustOpen, fails == nil || !chunks.isEmpty || answer["status"] != nil {
        let headers = answer["headers"]?.object ?? JSONObject()
        tell(
          .head(
            ResponseHead(
              status: Int(answer["status"]?.number ?? 200), statusText: "",
              headers: headers.map { ($0.key, $0.value.string ?? "") }, url: sent.url)))
      }
      for chunk in chunks { tell(.chunk(chunk)) }
      guard fails != nil || isWhole else { return }
      state.withLock { $0.isOpen = false }
      tell(fails.map { .fail($0) } ?? .end)
    }

    private static func chunks(_ answer: JSONValue) throws -> [Data] {
      var chunks = try (answer["lines"]?.array ?? []).map {
        try CoreCoding.encode($0) + Data("\n".utf8)
      }
      if let text = answer["text"]?.string { chunks.append(Data(text.utf8)) }
      if let bytes = answer["bytes"]?.string { chunks.append(Data(base64Encoded: bytes) ?? Data()) }
      if let json = answer["json"] { chunks.append(try CoreCoding.encode(json)) }
      return chunks
    }

    /// The request as the web client's trace has it. The Swift client always says its wire version,
    /// which the web client leaves out unless `sendsWire`.
    func fields(sendsWire: Bool) throws -> JSONValue {
      let headers = sent.headers.filter { sendsWire || $0.name != "x-theorem-wire" }
      var fields: [String: JSONValue] = [
        "route": .string(route), "method": .string(sent.method), "path": .string(path),
        "credentials": .string(sent.credentials.rawValue),
        "headers": .object(JSONObject(headers.map { ($0.name, .string($0.value)) })),
      ]
      if let body = sent.body {
        fields["body"] = try JSONDecoder().decode(JSONValue.self, from: body)
      }
      return .object(JSONObject(fields))
    }
  }

  private struct State {
    var all: [Request] = []
    var answers: [String: JSONValue]
  }
  private let base: String
  private let endpoint: String
  private let state: OSAllocatedUnfairLock<State>
  typealias OpenSocket =
    @Sendable (String, [String], @escaping @Sendable (SocketEvent) -> Void) -> any HostSocket
  private let open: OpenSocket?

  init(
    base: String, endpoint: String, answers: [String: JSONValue],
    openSocket: OpenSocket? = nil
  ) {
    (self.base, self.endpoint, open) = (base, endpoint, openSocket)
    state = OSAllocatedUnfairLock(initialState: State(answers: answers))
  }

  var all: [Request] { state.withLock(\.all) }

  /// Changes how the host answers; null leaves a route's requests open.
  func answer(_ answers: [String: JSONValue]) {
    state.withLock { state in
      for (route, answer) in answers { state.answers[route] = answer == .null ? nil : answer }
    }
  }

  /// The `nth` request of a route, else its last open one.
  func at(_ route: String, _ nth: Int?) throws -> Request {
    let all = all.filter { $0.route == route }
    let found = nth.map { all[$0 < 0 ? all.count + $0 : $0] } ?? all.last(where: \.isOpen)
    guard let found else { throw Late(what: "a request to \(route)") }
    return found
  }

  func fetch(
    _ request: HostRequest, tell: @escaping @Sendable (ResponseEvent) -> Void
  ) -> any Running {
    let path = request.url.hasPrefix(base) ? String(request.url.dropFirst(base.count)) : request.url
    let rest = path.dropFirst(endpoint.count + 1)
    let route = rest.isEmpty ? "describe" : String(rest)
    let (made, answer) = state.withLock { state in
      let nth = state.all.count { $0.route == route }
      let made = Request(route: route, nth: nth, path: path, sent: request, tell: tell)
      state.all.append(made)
      return (made, state.answers[route])
    }
    if let answer { try? made.send(answer) }
    return made
  }

  func openSocket(
    url: String, protocols: [String], tell: @escaping @Sendable (SocketEvent) -> Void
  ) -> any HostSocket {
    guard let open else { preconditionFailure("This scenario opens no socket") }
    return open(url, protocols, tell)
  }

  /// Every request stays open for good, as those of an app that was killed.
  func drop() { for request in all { request.drop() } }

  func shutDown() {}
}

/// Lets a few scenarios run at a time: each starts a core of its own, which takes most of the time.
actor ScenarioTurns {
  static let shared = ScenarioTurns()
  private var free = max(2, ProcessInfo.processInfo.activeProcessorCount / 2)
  private var waiting: [CheckedContinuation<Void, Never>] = []

  func take() async {
    if free > 0 { free -= 1 } else { await withCheckedContinuation { waiting.append($0) } }
  }
  func leave() { if waiting.isEmpty { free += 1 } else { waiting.removeFirst().resume() } }
}
