import Foundation
import JavaScriptCore

/// The client core in JavaScriptCore, on a serial queue of its own.
///
/// It shuts down when it is let go. `shutDown()` does so at once and says when it is done.
final class Engine: Sendable {
  let core: Core

  /// Loads the scripts on the engine's queue, before any call. When that fails, the error is
  /// reported as uncaught and each call throws it.
  init(_ host: CoreHost, scripts: [URL] = CoreScripts.all) {
    let queue = DispatchQueue(
      label: "theorem.core", qos: .userInitiated, autoreleaseFrequency: .workItem)
    core = Core(host: host, queue: queue)
    queue.async { [core] in
      do { try core.start(scripts) } catch { core.reportUncaught(error) }
    }
  }

  deinit {
    core.queue.async { [core] in core.shutDown() }
  }

  /// Calls `theorem.<name>`, such as `chat.send`, and gives what it returns: of a promise, what that
  /// comes to. It throws a `CoreError` for what the core throws, and `CoreError.shutDown` when the
  /// engine ends first.
  ///
  /// A task that is cancelled stops waiting with a `CancellationError`; the core's own work goes on.
  func call(
    _ name: String, _ arguments: CoreArgument..., isolation: isolated (any Actor)? = #isolation
  ) async throws -> CoreValue {
    try await call(name, with: arguments)
  }

  func call(
    _ name: String, with arguments: [CoreArgument],
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> CoreValue {
    try Task.checkCancellation()
    return try await start(name, with: arguments).value()
  }

  /// Starts a call whose answer is waited for apart from it. Calls run in the order they are started,
  /// those of `send` among them: this returns once the call has its place, before anything waits.
  func start(_ name: String, with arguments: [CoreArgument]) -> CoreReply {
    let reply = CoreReply()
    core.queue.async { [core] in
      if !reply.isGiven { core.call(name, arguments, reply: reply) }
    }
    return reply
  }

  /// Calls `theorem.<name>` for which nobody waits. What it throws, or its promise is rejected
  /// with, is reported as uncaught.
  func send(_ name: String, _ arguments: CoreArgument...) {
    send(name, with: arguments)
  }

  func send(_ name: String, with arguments: [CoreArgument]) {
    core.queue.async { [core] in core.send(name, arguments) }
  }

  /// Ends every request, socket, sound and call. A call that waits throws `CoreError.shutDown`, as
  /// each later one does. A second shutdown does nothing.
  func shutDown() async {
    await withCheckedContinuation { done in
      core.queue.async { [core] in
        core.shutDown()
        done.resume()
      }
    }
  }
}

/// The client core on the main thread, for helper functions that answer at once. It has no network
/// and no sound.
@MainActor
final class MainEngine {
  private let core: Core

  init(
    baseURL: URL = URL(string: "https://app.invalid/")!, scripts: [URL] = CoreScripts.all,
    report: @escaping @Sendable (CoreReport) -> Void = { _ in },
    prepare: @escaping @Sendable (JSContext) throws -> Void = { _ in }
  ) throws {
    core = Core(host: CoreHost(baseURL: baseURL, report: report, prepare: prepare), queue: .main)
    try core.start(scripts)
  }

  /// Calls `theorem.<name>`. A function that returns a promise is refused with a `CoreError`.
  func call(_ name: String, _ arguments: CoreArgument...) throws -> CoreValue {
    try core.callNow(name, arguments)
  }

  func call(_ name: String, with arguments: [CoreArgument]) throws -> CoreValue {
    try core.callNow(name, arguments)
  }
}
