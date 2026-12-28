import Foundation
import JavaScriptCore
import Testing
import TheoremWire
import os

@testable import Theorem

/// The shims, and then `script`, which sets the global `theorem`.
func scripts(_ script: String) throws -> [URL] {
  let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
  try script.write(to: url, atomically: true, encoding: .utf8)
  return [CoreScripts.all[0], url]
}

/// What happened, from any thread, in order.
final class Heard<Event: Sendable>: Sendable {
  private let events = OSAllocatedUnfairLock(initialState: [Event]())
  var all: [Event] { events.withLock { $0 } }
  func add(_ event: Event) { events.withLock { $0.append(event) } }

  func wait(
    for enough: @Sendable ([Event]) -> Bool, _ limit: Duration = .seconds(10)
  ) async throws -> [Event] {
    var patience = Patience(limit)
    while !enough(all) {
      guard await patience.lasts() else { throw Late(what: "\(all)") }
      try await Task.sleep(for: .milliseconds(2))
    }
    return all
  }
}

struct Late: Error { let what: String }

/// How long a test waits. The tests that draw hold the main thread for many seconds, so a wait is
/// over only when its time is and the main thread has had turns after that.
struct Patience {
  private let end: ContinuousClock.Instant
  private var turnsLeft = 250

  init(_ limit: Duration) { end = .now + limit }

  mutating func lasts() async -> Bool {
    guard ContinuousClock.now >= end else { return true }
    turnsLeft -= 1
    await MainActor.run {}
    return turnsLeft > 0
  }
}

let base = URL(string: "https://app.invalid/")!

func engine(
  _ script: String, network: (any HostNetwork)? = nil, audio: (any HostAudio)? = nil,
  cameras: (any HostCameras)? = nil,
  reports: Heard<String> = Heard()
) throws -> Engine {
  let host = CoreHost(baseURL: base, network: network, audio: audio, cameras: cameras) { report in
    switch report {
    case .log(let level, let text): reports.add("\(level): \(text)")
    case .uncaught(let text): reports.add("uncaught: \(text)")
    }
  }
  return Engine(host, scripts: try scripts(script))
}

struct EngineTests {
  @Test func theWholeCoreLoads() async throws {
    let reports = Heard<String>()
    let engine = Engine(
      CoreHost(baseURL: base) { reports.add("\($0)") })
    await #expect(throws: CoreError.self) { try await engine.call("client") }
    #expect(reports.all.isEmpty)
    await engine.shutDown()
  }

  @Test func callsTakeAndGiveJsonAndBytes() async throws {
    let engine = try engine(
      """
      globalThis.theorem = {
        echo: (value) => value,
        later: async (value) => { await new Promise((go) => setTimeout(go, 5)); return value; },
        size: (bytes) => [bytes instanceof ArrayBuffer, bytes.byteLength],
        part: (bytes) => new Uint8Array(bytes, 1, 2),
        nothing() {}, fn: () => () => 1, big: () => ({ a: 1e300, b: -0, c: null, d: undefined }),
        deep: { er: { base: 2, twice(n) { return n * this.base; } } },
      };
      """)
    let value = JSONValue.object(["a": .array([.int(1), .null, .string("é\u{0}\u{1F600}\"\\")])])
    #expect(try await engine.call("echo", .value(value)).decode() == value)
    #expect(try await engine.call("later", .value(value)).decode() == value)
    #expect(
      try await engine.call("size", .bytes(Data([1, 2, 3]))).decode()
        == JSONValue.array([.bool(true), .int(3)]))
    #expect(try await engine.call("part", .bytes(Data([1, 2, 3, 4]))) == .bytes(Data([2, 3])))
    #expect(try await engine.call("echo", .bytes(Data())) == .bytes(Data()))
    // A slice whose first index is not 0.
    #expect(
      try await engine.call("echo", .bytes(Data([9, 8, 7]).dropFirst())) == .bytes(Data([8, 7])))
    #expect(try await engine.call("nothing") == .undefined)
    #expect(try await engine.call("fn") == .undefined)
    #expect(try await engine.call("deep.er.twice", .value(4)).decode() == 8)
    #expect(try await engine.call("big") == .json(Data(#"{"a":1e+300,"b":0,"c":null}"#.utf8)))
    await engine.shutDown()
  }

  @Test func halfSurrogatesAreReplaced() async throws {
    let reports = Heard<String>()
    let engine = try engine(
      #"""
      globalThis.theorem = {
        half: () => ({ a: 'x\ud83dy', b: '\udc00', c: '\\ud800', d: '\ud83d\ude00', 'k\ud800': 1 }),
        log: () => console.log('a\ud800b'),
        fail: () => { throw new Error('bad \udfff'); },
      };
      """#, reports: reports)
    let read: JSONObject = try await engine.call("half").decode()
    #expect(
      read == [
        "a": .string("x\u{FFFD}y"), "b": .string("\u{FFFD}"), "c": .string("\\ud800"),
        "d": .string("\u{1F600}"), "k\u{FFFD}": .int(1),
      ])
    _ = try await engine.call("log")
    #expect(reports.all == ["info: a\u{FFFD}b"])
    let error = await #expect(throws: CoreError.self) { try await engine.call("fail") }
    #expect(error?.message == "bad \u{FFFD}")
    await engine.shutDown()
  }

  @Test func errorsKeepTheirNameAndFields() async throws {
    let engine = try engine(
      """
      class TheoremError extends Error { constructor(k, m) { super(m); this.name = 'TheoremError'; this.kind = k; } }
      const loop = {}; loop.self = loop;
      globalThis.theorem = {
        now() { throw new TheoremError('config', 'no'); },
        async later() { throw new TheoremError('network', 'gone'); },
        text() { throw 'just text'; }, async none() { throw undefined; },
        loop: () => loop, big: () => 1n, notFunction: 3,
        json: () => ({ toJSON() { throw new RangeError('json'); } }),
        thenable: () => ({ then(ok, no) { no(new TypeError('then')); } }),
      };
      """)
    func failure(_ name: String, _ arguments: CoreArgument...) async -> CoreError? {
      await #expect(throws: CoreError.self) {
        try await engine.call(name, arguments.first ?? .undefined)
      }
    }
    for (name, kind) in [("now", "config"), ("later", "network")] {
      let error = await failure(name)
      #expect(error?.name == "TheoremError")
      let fields = try JSONDecoder().decode([String: String].self, from: error?.fields ?? Data())
      #expect(fields["kind"] == kind)
      #expect(error?.stack.isEmpty == false)
    }
    #expect(await failure("text")?.message == "just text")
    #expect(await failure("none")?.message == "undefined")
    #expect(await failure("loop")?.name == "TypeError")
    #expect(await failure("big")?.name == "TypeError")
    #expect(await failure("json")?.name == "RangeError")
    #expect(await failure("thenable")?.message == "then")
    #expect(await failure("missing")?.message == "theorem.missing is not a function")
    #expect(await failure("a.b.c")?.message == "theorem.a.b.c is not a function")
    #expect(await failure("notFunction")?.name == "TypeError")
    #expect(await failure("now", .json(Data("{".utf8)))?.name == "SyntaxError")
    await engine.shutDown()
  }

  @Test func functionsGoIn() async throws {
    let engine = try engine(
      """
      globalThis.theorem = {
        hear(listen) { for (let i = 0; i < 100; i++) listen(i, 'x', new ArrayBuffer(1)); },
        ask: (add) => add(2, 3) + 1,
        wait: async (get) => (await get('q')).a,
        caught: async (get) => { try { await get(); } catch (e) { return [e instanceof Error, e.name, e.message, e.kind]; } },
        caughtNow: (get) => { try { get(); } catch (e) { return [e instanceof Error, e.name, e.message, e.kind]; } },
      };
      """)
    let heard = Heard<[CoreValue]>()
    _ = try await engine.call("hear", .listener { heard.add($0) })
    #expect(heard.all.count == 100)
    #expect(heard.all[7] == [.json(Data("7".utf8)), .json(Data("\"x\"".utf8)), .bytes(Data([0]))])
    let sum = try await engine.call(
      "ask", .function { try .value(try $0[0].decode(Int.self) + $0[1].decode(Int.self)) })
    #expect(try sum.decode() == 6)
    let waited = try await engine.call(
      "wait",
      .asyncFunction { values in
        try await Task.sleep(for: .milliseconds(5))
        return try .value(["a": values[0].decode(String.self)])
      })
    #expect(try waited.decode() == "q")
    let error = CoreError(
      name: "TheoremError", message: "m", fields: Data(#"{"kind":"config"}"#.utf8))
    let want = JSONValue.array([
      .bool(true), .string("TheoremError"), .string("m"), .string("config"),
    ])
    #expect(try await engine.call("caught", .asyncFunction { _ in throw error }).decode() == want)
    #expect(try await engine.call("caughtNow", .function { _ in throw error }).decode() == want)
    await engine.shutDown()
  }

  @Test func whatNobodyCatchesIsReported() async throws {
    let reports = Heard<String>()
    let engine = try engine(
      """
      globalThis.theorem = {
        timer() { setTimeout(() => { throw new Error('in a timer'); }, 1); },
        async later() { throw new Error('nobody waits'); },
        now() { throw new Error('at once'); },
      };
      """, reports: reports)
    engine.send("timer")
    engine.send("later")
    engine.send("now")
    engine.send("missing")
    let all = try await reports.wait(for: { $0.count >= 4 })
    for text in ["in a timer", "nobody waits", "at once", "theorem.missing is not"] {
      #expect(all.contains { $0.hasPrefix("uncaught: ") && $0.contains(text) })
    }
    await engine.shutDown()
  }

  @Test func callsKeepTheirOrder() async throws {
    let engine = try engine(
      "const got = []; globalThis.theorem = { add: (n) => void got.push(n), all: () => got };")
    for n in 0..<200 { engine.send("add", try .value(n)) }
    #expect(try await engine.call("all").decode([Int].self) == Array(0..<200))
    await engine.shutDown()
  }

  @Test func timersKeepTheirOrderAndTime() async throws {
    let engine = try engine(
      """
      globalThis.theorem = { async run() {
        const got = []; const began = performance.now();
        const wait = (ms) => new Promise((go) => setTimeout(() => { got.push(ms); go(); }, ms));
        const dropped = setTimeout(() => got.push('no'), 10); clearTimeout(dropped);
        await Promise.all([wait(40), wait(0), wait(20)]);
        return { got, took: performance.now() - began };
      } };
      """)
    struct Ran: Decodable {
      let got: [Int]
      let took: Double
    }
    let ran: Ran = try await engine.call("run").decode()
    #expect(ran.got == [0, 20, 40])
    #expect(ran.took >= 40 && ran.took < 4000)
    await engine.shutDown()
  }

  @Test func aCancelledCallStopsWaiting() async throws {
    let engine = try engine(
      "globalThis.theorem = { never: () => new Promise(() => {}), one: () => 1 };")
    let call = Task { try await engine.call("never") }
    try await Task.sleep(for: .milliseconds(10))
    call.cancel()
    await #expect(throws: CancellationError.self) { try await call.value }
    #expect(try await engine.call("one").decode() == 1)
    await engine.shutDown()
  }

  @Test func shutdownEndsEveryCall() async throws {
    let engine = try engine(
      """
      globalThis.theorem = {
        never: () => new Promise(() => {}), ask: async (get) => get(),
        tick(hear) { setInterval(() => hear(), 1); },
      };
      """)
    let ticks = Heard<Int>()
    engine.send("tick", .listener { _ in ticks.add(1) })
    _ = try await ticks.wait(for: { $0.count > 2 })
    let cancelled = Heard<Bool>()
    let never = Task { try await engine.call("never") }
    let ask = Task {
      try await engine.call(
        "ask",
        .asyncFunction { _ in
          try? await Task.sleep(for: .seconds(60))
          cancelled.add(Task.isCancelled)
          return .undefined
        })
    }
    try await Task.sleep(for: .milliseconds(20))
    await engine.shutDown()
    await engine.shutDown()
    let count = ticks.all.count
    for call in [never, ask] {
      await #expect(throws: CoreError.shutDown) { try await call.value }
    }
    await #expect(throws: CoreError.shutDown) { try await engine.call("never") }
    engine.send("never")
    #expect(try await cancelled.wait(for: { !$0.isEmpty }) == [true])
    #expect(ticks.all.count == count)
  }

  @Test func aScriptThatThrowsDoesNotStart() async throws {
    let reports = Heard<String>()
    let failed = try engine("throw new RangeError('no start');", reports: reports)
    for _ in 0..<2 {
      let error = await #expect(throws: CoreError.self) { try await failed.call("any") }
      #expect(error?.name == "RangeError")
    }
    #expect(reports.all.count == 1)
    #expect(reports.all.first?.contains("no start") == true)
    let error = await #expect(throws: CoreError.self) {
      try await engine("this is not a script").call("any")
    }
    #expect(error?.name == "SyntaxError")
  }

  @Test func theContextIsLetGo() async throws {
    final class Mark: Sendable {}
    weak var mark: Mark?
    let queue = DispatchQueue(label: "test", autoreleaseFrequency: .workItem)
    let urls = try scripts(
      "const kept = []; globalThis.theorem = { keep: (f) => { kept.push(f); setInterval(f, 1); return new Promise(() => {}); } };"
    )
    weak var context: JSContext?
    weak var core: Core?
    func run() throws {
      let made = Core(host: CoreHost(baseURL: base), queue: queue)
      core = made
      let held = Mark()
      mark = held
      try queue.sync {
        try made.start(urls)
        context = made.context
        made.call("keep", [.listener { _ in _ = held }], reply: CoreReply())
      }
      #expect(context != nil)
      queue.sync { made.shutDown() }
    }
    try autoreleasepool { try run() }
    try await Task.sleep(for: .milliseconds(50))
    queue.sync {}
    #expect(context == nil)
    #expect(core == nil)
    #expect(mark == nil)
  }

  @Test func anEngineThatIsLetGoShutsDown() async throws {
    let ticks = Heard<Int>()
    do {
      let engine = try engine("globalThis.theorem = { tick(f) { setInterval(f, 1); } };")
      engine.send("tick", .listener { _ in ticks.add(1) })
      _ = try await ticks.wait(for: { $0.count > 2 })
    }
    try await Task.sleep(for: .milliseconds(50))
    let count = ticks.all.count
    try await Task.sleep(for: .milliseconds(50))
    #expect(ticks.all.count == count)
  }

  @Test @MainActor func theMainEngineAnswersAtOnce() async throws {
    let reports = Heard<String>()
    let main = try MainEngine(
      scripts: try scripts(
        """
        globalThis.theorem = {
          add: (a, b) => a + b, async later() { throw new Error('lost'); },
          net: () => fetch('/x'), timer(f) { setTimeout(f, 1); },
        };
        """), report: { if case .uncaught(let text) = $0 { reports.add(text) } })
    #expect(try main.call("add", .value(1), .value(2)).decode() == 3)
    #expect(throws: CoreError.self) { try main.call("later") }
    let rang = Heard<Int>()
    _ = try main.call("timer", .listener { _ in rang.add(1) })
    _ = try await rang.wait(for: { !$0.isEmpty })
    #expect(try await reports.wait(for: { !$0.isEmpty })[0].contains("lost"))
  }

  @Test func randomBytesAndIdsWork() async throws {
    let engine = try engine(
      """
      globalThis.theorem = {
        id: () => crypto.randomUUID(),
        many: () => crypto.getRandomValues(new Uint8Array(65536)),
        none: () => theoremHost.randomBytes(0).byteLength,
        bad: () => theoremHost.randomBytes(-1),
      };
      """)
    let ids = try await [engine.call("id"), engine.call("id")]
    #expect(ids[0] != ids[1])
    guard case .bytes(let many) = try await engine.call("many") else { return #expect(Bool(false)) }
    #expect(Set(many).count == 256)
    #expect(try await engine.call("none").decode() == 0)
    await #expect(throws: CoreError.self) { try await engine.call("bad") }
    await engine.shutDown()
  }

  @Test func datesAreThoseOfJavaScript() async throws {
    let engine = try engine(
      "globalThis.theorem = { same: (text) => new Date(text).toISOString() === text, echo: (v) => v };"
    )
    for ms in stride(from: 1_700_000_000_000.0, to: 1_700_000_001_000, by: 1) {
      let date = Date(timeIntervalSince1970: ms / 1000)
      let read = try #require(CoreCoding.date(CoreCoding.text(date)))
      #expect(abs(read.timeIntervalSince(date)) < 0.0001)
    }
    #expect(CoreCoding.text(Date(timeIntervalSince1970: 0.123)) == "1970-01-01T00:00:00.123Z")
    #expect(CoreCoding.text(Date(timeIntervalSince1970: -0.001)) == "1969-12-31T23:59:59.999Z")
    #expect(CoreCoding.date("2026-02-03T04:05:06Z") != nil)
    #expect(CoreCoding.date("2026-02-03T04:05:06.7+02:00") != nil)
    #expect(CoreCoding.date("today") == nil)
    let date = Date(timeIntervalSince1970: 1_700_000_000.123)
    #expect(try await engine.call("same", with: [.value(date)]).decode() == true)
    let back: Date = try await engine.call("echo", with: [.value(date)]).decode()
    #expect(abs(back.timeIntervalSince(date)) < 0.0001)
    await engine.shutDown()
  }

  @Test @MainActor func aContextIsPreparedBeforeItsScripts() async throws {
    let prepare: @Sendable (JSContext) throws -> Void = { context in
      context.setObject(7, forKeyedSubscript: "given" as NSString)
    }
    let urls = try scripts("const at = given; globalThis.theorem = { at: () => at };")
    let engine = Engine(CoreHost(baseURL: base, prepare: prepare), scripts: urls)
    #expect(try await engine.call("at").decode() == 7)
    #expect(try MainEngine(scripts: urls, prepare: prepare).call("at", with: []).decode() == 7)
    let failing = CoreHost(
      baseURL: base, prepare: { _ in throw CoreError(name: "E", message: "m") })
    await #expect(throws: CoreError(name: "E", message: "m")) {
      try await Engine(failing, scripts: urls).call("at")
    }
    await engine.shutDown()
  }
}
