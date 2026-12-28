// Plays every shared scenario in the system's JavaScriptCore, on macOS, and compares what the client
// core did with `swift/scenarios/built`. `scripts/swift-core.ts` builds and runs it:
//
//   runner <core.js> <scenarios folder> <shims.json>

import Foundation
import JavaScriptCore
import Security

struct Result: Decodable {
  let name: String
  let problems: [String]
}

func stop(_ message: String) -> Never {
  FileHandle.standardError.write(Data("\(message)\n".utf8))
  exit(2)
}

func text(_ url: URL) -> String {
  do { return try String(contentsOf: url, encoding: .utf8) } catch { stop("\(url.path): \(error)") }
}

/// The engine and a host that has a clock, random bytes and a log. A scenario brings its own
/// network and sound, so to be asked for one of those is a fault.
final class Engine {
  private let context: JSContext
  private var alarm: (due: TimeInterval, ring: JSValue)?
  private var early: [String] = []

  init(script: String) {
    guard let context = JSContext() else { stop("JavaScriptCore gave no context") }
    self.context = context
    context.name = "Theorem core"
    context.exceptionHandler = { [unowned self] _, error in uncaught(Engine.describe(error)) }
    context.setObject(host(), forKeyedSubscript: "theoremHost" as NSString)
    context.evaluateScript(script, withSourceURL: URL(string: "theorem://core/core.js"))
    guard early.isEmpty else { stop("The core did not load: \(early.joined(separator: "\n"))") }
    tellRejections()
  }

  private var runner: JSValue { context.objectForKeyedSubscript("runner") }

  private static func describe(_ error: JSValue?) -> String {
    let stack = error?.objectForKeyedSubscript("stack")?.toString() ?? ""
    return "\(error?.toString() ?? "an unknown error")\n\(stack)"
  }

  private func uncaught(_ message: String) {
    guard runner.isObject else { return early.append(message) }
    runner.invokeMethod("uncaught", withArguments: [message])
  }

  private func host() -> JSValue {
    guard let host = JSValue(newObjectIn: context) else { stop("JavaScriptCore made no object") }
    func set(_ name: String, _ value: Any) {
      host.setObject(value, forKeyedSubscript: name as NSString)
    }
    let now: @convention(block) () -> Double = { ProcessInfo.processInfo.systemUptime * 1000 }
    let setAlarm: @convention(block) (Double, JSValue) -> Void = { [unowned self] ms, ring in
      alarm = (ProcessInfo.processInfo.systemUptime + ms / 1000, ring)
    }
    let randomBytes: @convention(block) (Int) -> JSValue? = { [unowned self] in random($0) }
    let log: @convention(block) (String, String) -> Void = { level, text in
      FileHandle.standardError.write(Data("core \(level): \(text)\n".utf8))
    }
    let uncaught: @convention(block) (String) -> Void = { [unowned self] in self.uncaught($0) }
    set("baseUrl", "https://app.invalid/")
    set("now", now)
    set("setAlarm", setAlarm)
    set("randomBytes", randomBytes)
    set("log", log)
    set("uncaught", uncaught)
    for name in ["fetch", "openSocket", "openSound", "openMicrophone"] {
      let refuse: @convention(block) () -> Void = { [unowned self] in
        self.uncaught("a call of the host's \(name), which no scenario may reach")
      }
      set(name, refuse)
    }
    return host
  }

  private func random(_ count: Int) -> JSValue? {
    let bytes = UnsafeMutableRawPointer.allocate(byteCount: max(count, 1), alignment: 1)
    guard SecRandomCopyBytes(kSecRandomDefault, count, bytes) == errSecSuccess else {
      stop("The system gave no random bytes")
    }
    let free: JSTypedArrayBytesDeallocator = { bytes, _ in bytes?.deallocate() }
    let buffer = JSObjectMakeArrayBufferWithBytesNoCopy(
      context.jsGlobalContextRef, bytes, count, free, nil, nil)
    return JSValue(jsValueRef: buffer, in: context)
  }

  /// Has the engine tell of each rejection that nothing handled. The function is not in the public
  /// headers, so an app in the App Store cannot do this; a tool on this Mac can.
  private func tellRejections() {
    typealias SetCallback = @convention(c) (
      JSGlobalContextRef?, JSObjectRef?, UnsafeMutablePointer<JSValueRef?>?
    ) -> Void
    let name = "JSGlobalContextSetUnhandledRejectionCallback"
    guard let found = dlsym(UnsafeMutableRawPointer(bitPattern: -2), name) else {
      stop("This system's JavaScriptCore has no \(name)")
    }
    let rejected = runner.objectForKeyedSubscript("rejected")
    unsafeBitCast(found, to: SetCallback.self)(
      context.jsGlobalContextRef, rejected?.jsValueRef, nil)
  }

  /// Calls a method of `runner` and rings the core's alarm until it says that it is done.
  func ask(_ method: String, _ argument: Any) -> [Result] {
    var answer: String?
    let done: @convention(block) (String) -> Void = { answer = $0 }
    let limit = ProcessInfo.processInfo.systemUptime + 60
    runner.invokeMethod(method, withArguments: [argument, unsafeBitCast(done, to: AnyObject.self)])
    while answer == nil {
      let now = ProcessInfo.processInfo.systemUptime
      if now > limit { return [Result(name: "the file", problems: ["not done in 60 seconds"])] }
      guard let (due, ring) = alarm else {
        return [Result(name: "the file", problems: ["it waits for something that never comes"])]
      }
      alarm = nil
      if due > now { Thread.sleep(forTimeInterval: due - now) }
      ring.call(withArguments: [])
    }
    do { return try JSONDecoder().decode([Result].self, from: Data((answer ?? "").utf8)) } catch {
      stop("The core's answer cannot be read: \(error)")
    }
  }
}

func contents(_ folder: URL) -> [URL] {
  let found = try? FileManager.default.contentsOfDirectory(
    at: folder, includingPropertiesForKeys: [.isDirectoryKey], options: .skipsHiddenFiles)
  return (found ?? []).sorted { $0.lastPathComponent < $1.lastPathComponent }
}

func jsonNames(_ folder: URL) -> [String] {
  contents(folder).filter { $0.pathExtension == "json" }.map(\.lastPathComponent)
}

func folders(_ parent: URL) -> Set<String> {
  Set(contents(parent).filter(\.hasDirectoryPath).map(\.lastPathComponent))
}

guard CommandLine.arguments.count == 4 else {
  stop("usage: runner <core.js> <scenarios folder> <shims.json>")
}
let files = CommandLine.arguments.dropFirst().map { URL(fileURLWithPath: $0) }
let (script, scenarios) = (files[0], files[1])
let built = scenarios.appendingPathComponent("built")
let interfaces = text(scenarios.appendingPathComponent("interfaces.json"))
let engine = Engine(script: text(script))

var (played, matched, wrong, fileCount) = (0, 0, 0, 0)

func tell(_ file: String, _ result: Result) {
  wrong += 1
  for problem in result.problems.prefix(5) { print("✗ \(file): \(result.name): \(problem)") }
  if result.problems.count > 5 { print("  and \(result.problems.count - 5) more") }
}

for result in engine.ask("check", text(files[2])) where !result.problems.isEmpty {
  tell("engine", result)
}
for folder in folders(scenarios).union(folders(built)).subtracting(["built"]).sorted() {
  let (from, to) = (scenarios.appendingPathComponent(folder), built.appendingPathComponent(folder))
  let (asked, traced) = (jsonNames(from), jsonNames(to))
  for name in Set(asked).symmetricDifference(traced).sorted() {
    let problem = asked.contains(name) ? "it has no built file" : "only its built file is there"
    tell("\(folder)/\(name)", Result(name: "the file", problems: [problem]))
  }
  for name in asked where traced.contains(name) {
    fileCount += 1
    let texts = [folder, text(from.appendingPathComponent(name)), text(to.appendingPathComponent(name)), interfaces]
    for result in engine.ask("play", texts) {
      played += 1
      if result.problems.isEmpty { matched += 1 } else { tell("\(folder)/\(name)", result) }
    }
  }
}
let system = ProcessInfo.processInfo.operatingSystemVersionString
print("JavaScriptCore, macOS \(system): \(played) scenarios of \(fileCount) files ran, \(matched) matched.")
exit(wrong == 0 && played > 0 ? 0 : 1)
