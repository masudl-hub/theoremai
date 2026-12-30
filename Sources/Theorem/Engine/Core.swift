import Foundation
import JavaScriptCore
import Security
import os

/// What the core says of itself. Told on the engine's queue.
enum CoreReport: Sendable {
  enum Level: String, Sendable { case debug, info, warn, error }

  case log(Level, String)
  /// An error that nothing caught: of a timer, a listener, a host event, or a call that nobody
  /// waits for.
  case uncaught(String)
}

/// What an engine is made of.
struct CoreHost: Sendable {
  var baseURL: URL
  /// Nil refuses the core any network, as an engine for helper functions does.
  var network: (any HostNetwork)?
  var audio: (any HostAudio)?
  var cameras: (any HostCameras)?
  var report: @Sendable (CoreReport) -> Void = { _ in }
  /// Lets Safari's Web Inspector look into the core.
  var isInspectable = false
  /// Adds to each new context, on the engine's queue, after `theoremHost` and before the scripts.
  var prepare: @Sendable (JSContext) throws -> Void = { _ in }
}

/// The answer that one call waits for. It is given once: a later one is dropped.
final class CoreReply: Sendable {
  private enum State {
    case empty
    case waiting(CheckedContinuation<CoreValue, any Error>)
    case given(Result<CoreValue, any Error>)
  }

  private let state = OSAllocatedUnfairLock(initialState: State.empty)

  var isGiven: Bool {
    state.withLock { if case .given = $0 { true } else { false } }
  }

  func give(_ result: Result<CoreValue, any Error>) {
    let waiting = state.withLock { state -> CheckedContinuation<CoreValue, any Error>? in
      switch state {
      case .given: return nil
      case .empty:
        state = .given(result)
        return nil
      case .waiting(let continuation):
        state = .given(result)
        return continuation
      }
    }
    waiting?.resume(with: result)
  }

  /// The answer, once it is there. A task that is cancelled gets a `CancellationError`.
  func value(isolation: isolated (any Actor)? = #isolation) async throws -> CoreValue {
    try await withTaskCancellationHandler {
      try await withCheckedThrowingContinuation { wait(with: $0) }
    } onCancel: {
      give(.failure(CancellationError()))
    }
  }

  private func wait(with continuation: CheckedContinuation<CoreValue, any Error>) {
    let given = state.withLock { state -> Result<CoreValue, any Error>? in
      if case .given(let result) = state { return result }
      state = .waiting(continuation)
      return nil
    }
    if let given { continuation.resume(with: given) }
  }
}

/// A JavaScriptCore context with the client core in it.
///
/// why unchecked: a `JSContext` is not `Sendable`. Every member runs on `queue`, and each way in
/// checks that it does.
final class Core: @unchecked Sendable {
  let queue: DispatchQueue
  let host: CoreHost
  private(set) var context: JSContext?
  /// What native code runs for the core. Each holds the core's functions, and so the context, until
  /// it ends.
  private var running: [Int: any HostedWork] = [:]
  private var replies: [Int: CoreReply] = [:]
  /// What the core waits for the app to answer.
  private(set) var promises: [Int: (task: Task<Void, Never>, resolve: JSValue, reject: JSValue)] =
    [:]
  private var nextId = 1
  private var alarm: (id: Int, ring: JSValue, task: Task<Void, Never>?)?
  private var thrown: JSValue?
  private var helpers: JSValue?
  /// Why a call is refused when there is no context.
  private var ended = CoreError.shutDown

  init(host: CoreHost, queue: DispatchQueue) {
    self.host = host
    self.queue = queue
  }

  deinit { alarm?.task?.cancel() }

  // MARK: Start and end

  func start(_ scripts: [URL]) throws {
    dispatchPrecondition(condition: .onQueue(queue))
    guard let context = JSContext() else {
      throw CoreError(name: "Error", message: "JavaScriptCore gave no context")
    }
    self.context = context
    context.name = "Theorem"
    context.isInspectable = host.isInspectable
    context.exceptionHandler = { [weak self] _, error in self?.thrown = error }
    do {
      let settled = function { core, arguments in
        guard arguments.count == 3 else { return nil }
        core.settled(Int(arguments[0].toInt32()), arguments[1].toBool(), arguments[2])
        return nil
      }
      let make = try evaluate(Core.helperScript, from: URL(string: "theorem:helpers.js"))
      helpers = try invoke(make, with: [settled])
      context.setObject(hostObject(in: context), forKeyedSubscript: "theoremHost" as NSString)
      try host.prepare(context)
      if let error = thrown {
        thrown = nil
        throw read(error: error)
      }
      for url in scripts {
        _ = try evaluate(String(contentsOf: url, encoding: .utf8), from: url)
      }
    } catch {
      let error = Core.coreError(error)
      ended = error
      shutDown()
      throw error
    }
  }

  /// Ends everything the core runs and lets the context go. No event reaches the core after this.
  func shutDown() {
    dispatchPrecondition(condition: .onQueue(queue))
    guard let context else { return }
    self.context = nil
    alarm?.task?.cancel()
    alarm = nil
    let (work, waiting, given) = (running, replies, promises)
    (running, replies, promises) = ([:], [:], [:])
    for one in work.values { one.stop() }
    for one in given.values { one.task.cancel() }
    host.network?.shutDown()
    host.audio?.shutDown()
    host.cameras?.shutDown()
    for reply in waiting.values { reply.give(.failure(CoreError.shutDown)) }
    (helpers, thrown) = (nil, nil)
    context.exceptionHandler = nil
  }

  private func evaluate(_ script: String, from url: URL?) throws -> JSValue {
    guard let context else { throw CoreError.shutDown }
    thrown = nil
    let value = context.evaluateScript(script, withSourceURL: url)
    if let error = thrown {
      thrown = nil
      throw read(error: error)
    }
    guard let value else { throw CoreError(name: "Error", message: "The script gave no value") }
    return value
  }

  // MARK: Calls

  /// Calls `theorem.<name>`, where dots go into objects, and gives what it returns: of a promise,
  /// what that comes to.
  func call(_ name: String, _ arguments: [CoreArgument], reply: CoreReply) {
    dispatchPrecondition(condition: .onQueue(queue))
    guard context != nil else { return reply.give(.failure(ended)) }
    do {
      let value = try call(name, arguments)
      guard isThenable(value) else { return reply.give(.success(try read(value))) }
      let id = takeId()
      replies[id] = reply
      do {
        _ = try invoke(helper("settle"), with: [value, number(id)])
      } catch {
        replies[id] = nil
        throw error
      }
    } catch {
      reply.give(.failure(error))
    }
  }

  /// Calls a function for which nobody waits.
  func send(_ name: String, _ arguments: [CoreArgument]) {
    dispatchPrecondition(condition: .onQueue(queue))
    guard context != nil else { return }
    do {
      let value = try call(name, arguments)
      if isThenable(value) { try invoke(helper("settle"), with: [value, number(0)]) }
    } catch {
      reportUncaught(error)
    }
  }

  /// Calls a function that must not return a promise.
  func callNow(_ name: String, _ arguments: [CoreArgument]) throws -> CoreValue {
    dispatchPrecondition(condition: .onQueue(queue))
    let value = try call(name, arguments)
    guard !isThenable(value) else {
      // why: Nobody waits for this promise, so it must not be lost when it fails.
      _ = try invoke(helper("settle"), with: [value, number(0)])
      throw CoreError(name: "TypeError", message: "theorem.\(name) gives a promise")
    }
    return try read(value)
  }

  private func call(_ name: String, _ arguments: [CoreArgument]) throws -> JSValue {
    guard let context else { throw ended }
    var holder: JSValue = context.globalObject
    var function: JSValue = context.objectForKeyedSubscript("theorem")
    for part in name.split(separator: ".") {
      holder = function
      guard holder.isObject else { break }
      function = holder.objectForKeyedSubscript(String(part))
    }
    guard function.isObject, isFunction(function) else {
      throw CoreError(name: "TypeError", message: "theorem.\(name) is not a function")
    }
    return try invoke(function, on: holder, with: arguments.map { try value(of: $0) })
  }

  /// Calls a function of the core and throws what it throws.
  @discardableResult
  func invoke(
    _ function: JSValue, on holder: JSValue? = nil, with arguments: [JSValue]
  ) throws -> JSValue {
    guard let context else { throw CoreError.shutDown }
    var error: JSValueRef?
    let references: [JSValueRef?] = arguments.map(\.jsValueRef)
    let result = JSObjectCallAsFunction(
      context.jsGlobalContextRef, function.jsValueRef, holder?.jsValueRef, references.count,
      references, &error)
    // why: The engine finds what its own stack and heap hold, not what a Swift array holds.
    withExtendedLifetime((arguments, function, holder)) {}
    if let error { throw read(error: JSValue(jsValueRef: error, in: context)) }
    return JSValue(jsValueRef: result, in: context)
  }

  /// Calls a function of the core for which nobody waits.
  func tell(_ function: JSValue?, on holder: JSValue? = nil, with arguments: [JSValue] = []) {
    guard context != nil, let function, isFunction(function) else { return }
    do { try invoke(function, on: holder, with: arguments) } catch { reportUncaught(error) }
  }

  func reportUncaught(_ error: any Error) {
    let error = Core.coreError(error)
    guard !error.isShutDown else { return }
    let head = "\(error.name): \(error.message)"
    host.report(.uncaught(error.stack.isEmpty ? head : "\(head)\n\(error.stack)"))
  }

  // MARK: Values

  private func isFunction(_ value: JSValue) -> Bool {
    guard let context = context?.jsGlobalContextRef, JSValueIsObject(context, value.jsValueRef)
    else { return false }
    return JSObjectIsFunction(context, value.jsValueRef)
  }

  private func isThenable(_ value: JSValue) -> Bool {
    value.isObject && isFunction(value.objectForKeyedSubscript("then"))
  }

  private func helper(_ name: String) throws -> JSValue {
    guard let helpers else { throw CoreError.shutDown }
    return helpers.objectForKeyedSubscript(name)
  }

  func number(_ value: Int) -> JSValue {
    JSValue(double: Double(value), in: context)
  }

  func read(_ value: JSValue) throws -> CoreValue {
    if value.isUndefined { return .undefined }
    if let bytes = ScriptBytes.read(value) { return .bytes(bytes) }
    if isFunction(value) { return .undefined }
    var error: JSValueRef?
    let json = ScriptText.json(of: value, error: &error)
    if let error { throw read(error: JSValue(jsValueRef: error, in: value.context)) }
    return json.map { .json($0) } ?? .undefined
  }

  private func read(error: JSValue) -> CoreError {
    guard error.isObject else {
      return CoreError(name: "Error", message: ScriptText.read(error))
    }
    func text(_ name: String) -> String {
      let value = error.objectForKeyedSubscript(name)
      return value.map { $0.isUndefined ? "" : ScriptText.read($0) } ?? ""
    }
    var failed: JSValueRef?
    let fields = ScriptText.json(of: error, error: &failed)
    let name = text("name")
    thrown = nil
    return CoreError(
      name: name.isEmpty ? "Error" : name, message: text("message"), stack: text("stack"),
      fields: fields)
  }

  func value(of argument: CoreArgument) throws -> JSValue {
    guard let context else { throw CoreError.shutDown }
    switch argument {
    case .undefined: return JSValue(undefinedIn: context)
    case .bytes(let data): return ScriptBytes.value(data, in: context)
    case .json(let data):
      guard let value = ScriptText.parse(data, in: context) else {
        throw CoreError(name: "SyntaxError", message: "What Swift gave the core is not JSON")
      }
      return value
    case .function(let answer):
      return function { core, arguments in
        try core.value(of: try answer(try arguments.map(core.read)))
      }
    case .asyncFunction(let answer):
      return function { core, arguments in
        try core.promise(of: answer, with: try arguments.map(core.read))
      }
    }
  }

  /// A function that the core can call. It holds the core weakly, since the context holds it.
  func function(_ run: @escaping (Core, [JSValue]) throws -> JSValue?) -> JSValue {
    let block: @convention(block) () -> JSValue? = { [weak self] in
      guard let self, let context else { return nil }
      do {
        let arguments = (JSContext.currentArguments() ?? []).compactMap { $0 as? JSValue }
        return try run(self, arguments) ?? JSValue(undefinedIn: context)
      } catch {
        context.exception = scriptError(error)
        return nil
      }
    }
    return JSValue(object: block, in: context)
  }

  private func scriptError(_ error: any Error) -> JSValue? {
    guard let context, let helpers else { return nil }
    let error = Core.coreError(error)
    let fields = error.fields.flatMap { ScriptText.parse($0, in: context) }
    return try? invoke(
      helpers.objectForKeyedSubscript("error"),
      with: [
        ScriptText.value(error.name, in: context), ScriptText.value(error.message, in: context),
        fields ?? JSValue(nullIn: context),
      ])
  }

  private static func coreError(_ error: any Error) -> CoreError {
    switch error {
    case let error as CoreError: error
    case let error as MediaRefusal: CoreError(name: error.name, message: error.message)
    case is CancellationError: CoreError(name: "AbortError", message: "The work was cancelled")
    default: CoreError(name: "Error", message: error.localizedDescription)
    }
  }

  private func promise(
    of answer: @escaping @Sendable ([CoreValue]) async throws -> CoreArgument,
    with values: [CoreValue]
  ) throws -> JSValue {
    let made = try invoke(helper("promise"), with: [])
    let id = takeId()
    let task = Task { [weak self] in
      let result: Result<CoreArgument, any Error>
      do { result = .success(try await answer(values)) } catch { result = .failure(error) }
      guard let self else { return }
      queue.async { self.settle(id, result) }
    }
    promises[id] = (
      task, made.objectForKeyedSubscript("resolve"), made.objectForKeyedSubscript("reject")
    )
    return made.objectForKeyedSubscript("promise")
  }

  private func settle(_ id: Int, _ result: Result<CoreArgument, any Error>) {
    guard let (_, resolve, reject) = promises.removeValue(forKey: id) else { return }
    do {
      tell(resolve, with: [try value(of: try result.get())])
    } catch {
      tell(reject, with: scriptError(error).map { [$0] } ?? [])
    }
  }

  // MARK: For the host object

  func takeId() -> Int {
    defer { nextId += 1 }
    return nextId
  }

  func hold(_ work: any HostedWork, as id: Int) { running[id] = work }
  func work(_ id: Int) -> (any HostedWork)? { running[id] }
  func letGo(_ id: Int) { running[id] = nil }

  /// Milliseconds on a clock that goes on while the device sleeps, so a wait that ended meanwhile
  /// is over as soon as the device wakes.
  static func now() -> Double { Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1e6 }

  func setAlarm(after ms: Double, _ ring: JSValue) {
    alarm?.task?.cancel()
    let id = takeId()
    guard ms > 0 else {
      alarm = (id, ring, nil)
      queue.async { [weak self] in self?.ringAlarm(id) }
      return
    }
    let due = ContinuousClock.now + .milliseconds(min(ms, 1e12))
    let task = Task.detached(priority: .userInitiated) { [weak self, queue] in
      guard (try? await Task.sleep(until: due, tolerance: .zero, clock: .continuous)) != nil
      else { return }
      queue.async { [weak self] in self?.ringAlarm(id) }
    }
    alarm = (id, ring, task)
  }

  private func ringAlarm(_ id: Int) {
    guard let alarm, alarm.id == id else { return }
    self.alarm = nil
    tell(alarm.ring)
  }

  /// A promise that a call waits for came to something. The call 0 is one that nobody waits for.
  func settled(_ id: Int, _ fulfilled: Bool, _ value: JSValue) {
    if fulfilled {
      guard let reply = replies.removeValue(forKey: id) else { return }
      reply.give(Result { try read(value) })
    } else if let reply = replies.removeValue(forKey: id) {
      reply.give(.failure(read(error: value)))
    } else {
      reportUncaught(read(error: value))
    }
  }

  private static let helperScript = """
    (settled) => ({
      settle(value, id) {
        Promise.resolve(value).then(
          (value) => settled(id, true, value),
          (error) => settled(id, false, error),
        );
      },
      promise() {
        const made = {};
        made.promise = new Promise((resolve, reject) => Object.assign(made, { resolve, reject }));
        return made;
      },
      error(name, message, fields) {
        const { stack, ...own } = fields ?? {};
        return Object.assign(new Error(message), own, { name });
      },
    })
    """
}
