import Foundation

/// One controller in the core. It is made there at its first use, so an app may make many that it
/// never shows, as SwiftUI does with the first value of a `@State`. It is closed when it is let go.
@MainActor
final class ControllerBridge {
  /// What the core calls, on the engine's queue. See `swift/core/controllers/app.ts`.
  struct Functions: Sendable {
    var tell: @Sendable (_ name: String, _ value: CoreValue) -> Void
    var now: @Sendable (_ name: String, _ value: CoreValue) throws -> CoreArgument = { _, _ in
      .undefined
    }
    var ask: @Sendable (_ name: String, _ value: CoreValue) async throws -> CoreArgument = {
      name, _ in throw CoreError(name: "TypeError", message: "The app has no answer to \(name)")
    }
  }

  /// Which of the app's functions the core may call.
  struct Has: Encodable, Sendable {
    var answers: [String] = []
    var pageTools: [String]?
  }

  /// Settings with what the app has beside them, as one object.
  struct Merged: Encodable, Sendable {
    var settings: any Encodable & Sendable
    var has: Has
    func encode(to encoder: any Encoder) throws {
      try settings.encode(to: encoder)
      try has.encode(to: encoder)
    }
  }

  let connection: HostConnection
  private let engine: Engine
  private let id = UUID().uuidString
  private let kind: String
  private let follows: Bool
  private(set) var isMade = false

  /// `follows`: the core tells of changes only once the method `follow` ran.
  init(_ connection: HostConnection, kind: String, follows: Bool = true) {
    (self.connection, engine) = (connection, connection.engine)
    (self.kind, self.follows) = (kind, follows)
  }

  deinit { if isMade { engine.send("close", .json(Data("\"\(id)\"".utf8))) } }

  /// Makes the controller when it is not made yet.
  func make(
    _ settings: some Encodable & Sendable, has: Has = Has(), _ functions: Functions
  ) {
    guard !isMade else { return }
    isMade = true
    @Sendable func name(_ values: [CoreValue]) throws -> String {
      try (values.first ?? .undefined).decode()
    }
    @Sendable func value(_ values: [CoreValue]) -> CoreValue {
      values.count > 1 ? values[1] : .undefined
    }
    attempt("make") {
      engine.send(
        "make", try .value(kind), try .value(id), try .value(settings), try .value(has),
        .function { values in
          functions.tell(try name(values), value(values))
          return .undefined
        },
        .function { try functions.now(try name($0), value($0)) },
        .asyncFunction { try await functions.ask(try name($0), value($0)) })
    }
    if follows { send("follow") }
  }

  /// Calls a method for which nobody waits.
  func send(_ method: String, _ arguments: HelperArgument...) {
    attempt(method) { engine.send("run", with: try request(method, arguments)) }
  }

  func run<Answer: Decodable & Sendable>(
    _ method: String, _ arguments: HelperArgument...
  ) async throws -> Answer {
    try await run(method, arguments)
  }

  func run<Answer: Decodable & Sendable>(
    _ method: String, _ arguments: [HelperArgument]
  ) async throws -> Answer {
    let reply = try start(method, arguments)
    return try await ClientError.from { try await answer(reply) }.decode()
  }

  /// Runs a method to its end. The state says how it went, so what else goes wrong is reported.
  func finish(_ method: String, _ arguments: HelperArgument...) async {
    do {
      _ = try await answer(try start(method, arguments))
    } catch is CancellationError {
      // The caller waits no longer. The core goes on.
    } catch let error as CoreError where error.isShutDown {
      // The app ended the connection.
    } catch {
      report("\(kind).\(method): \(error.localizedDescription)")
    }
  }

  // why: The core gets the call before anything waits. Two calls that wait first can go on in either
  // order, and of two presses on an approval the first counts.
  private func start(_ method: String, _ arguments: [HelperArgument]) throws -> CoreReply {
    try Task.checkCancellation()
    return engine.start("run", with: try request(method, arguments))
  }

  /// The core's answer, once the main thread has had all that the core told before it.
  private func answer(_ reply: CoreReply) async throws -> CoreValue {
    let result: Result<CoreValue, any Error>
    do {
      result = .success(try await reply.value())
    } catch {
      result = .failure(error)
    }
    // why: The system does not keep the order between a block on the main queue, as in
    // `MainHearing`, and a task that goes on there. Two blocks do keep it.
    await withCheckedContinuation { heard in DispatchQueue.main.async { heard.resume() } }
    return try result.get()
  }

  private func request(
    _ method: String, _ arguments: [HelperArgument]
  ) throws -> [CoreArgument] {
    [try .value(id), try .value(method), .json(try HelperArgument.list(arguments))]
  }

  private func attempt(_ method: String, _ run: () throws -> Void) {
    do { try run() } catch { report("\(kind).\(method) does not encode: \(error)") }
  }

  private func report(_ text: String) { connection.report(.uncaught(text)) }
}

/// Takes what the core tells on the engine's queue to the main thread, in order.
struct MainHearing<Owner: AnyObject & Sendable>: Sendable {
  weak var owner: Owner?
  let report: @Sendable (CoreReport) -> Void

  @MainActor init(_ owner: Owner, _ connection: HostConnection) {
    (self.owner, report) = (owner, connection.report)
  }

  func hear<Value: Decodable & Sendable>(
    _ value: CoreValue, as name: String,
    _ run: @escaping @MainActor @Sendable (Owner, Value) -> Void
  ) {
    do {
      let read = try value.decode(Value.self)
      if let change = read as? any StoreChange {
        for fault in change.faults { report(.uncaught("A change does not read: \(fault)")) }
      }
      DispatchQueue.main.async { [weak owner] in
        MainActor.assumeIsolated { if let owner { run(owner, read) } }
      }
    } catch {
      report(.uncaught("\(name) does not read: \(error)"))
    }
  }
}

/// A value that is set here and shows at once, while the core may change it too. What the core says
/// counts once it has had all that was set.
struct SetEcho<Value: Sendable>: Sendable {
  private var waiting = 0
  private var core: Value

  init(_ value: Value) { core = value }

  mutating func sent() { waiting += 1 }

  /// Takes what the core says, and gives the value to show, or nil while the core is behind.
  mutating func heard(_ change: (inout Value) -> Void) -> Value? {
    change(&core)
    return waiting == 0 ? core : nil
  }

  mutating func settled() -> Value? {
    waiting -= 1
    return waiting == 0 ? core : nil
  }
}

/// A draft that the person types here while the core may change it too. What the person typed last
/// wins over what the core knew before it.
struct DraftEcho<Draft: Equatable & Sendable>: Sendable {
  private(set) var version = 0
  private var core: (draft: Draft, version: Int)

  init(_ draft: Draft) { core = (draft, 0) }

  mutating func typed() -> Int {
    version += 1
    return version
  }

  /// Takes what the core says, and gives the draft to show, or nil while the core is behind.
  mutating func heard(version told: Int?, _ change: (inout Draft) -> Void) -> Draft? {
    change(&core.draft)
    if let told { core.version = told }
    return core.version >= version ? core.draft : nil
  }
}
