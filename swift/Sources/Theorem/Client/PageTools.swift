import Foundation
import TheoremWire
import os

/// A call the model made of one of the app's own tools.
public struct PageToolCall: Hashable, Sendable {
  public let name: String
  public let args: [String: JSONValue]
  public let callId: String
  /// The same for each try of one call, so that a tool can keep from doing its work twice.
  public let operationId: String
}

/// What a tool of the app tells the model, and what the app does after that.
public struct PageToolResult: Sendable {
  public enum Answer: Hashable, Sendable {
    case output(JSONValue)
    case failed(Wire.PageFailed)
  }

  public var answer: Answer
  /// Runs once the host has the answer: for what would cut the answer off.
  public var afterDelivered: (@MainActor @Sendable () -> Void)?
  /// Runs in a live call once the model's reply is over and heard: for what would cut the reply
  /// off, such as hanging up after a goodbye.
  public var afterHeard: (@MainActor @Sendable () -> Void)?

  public init(
    _ answer: Answer, afterDelivered: (@MainActor @Sendable () -> Void)? = nil,
    afterHeard: (@MainActor @Sendable () -> Void)? = nil
  ) {
    (self.answer, self.afterDelivered, self.afterHeard) = (answer, afterDelivered, afterHeard)
  }

  public static func output(_ output: JSONValue) -> PageToolResult { .init(.output(output)) }

  /// The app could not do the call. The model reads the `code` and the `message`.
  public static func failed(_ code: String, _ message: String? = nil) -> PageToolResult {
    .init(.failed(Wire.PageFailed(code: code, message: message)))
  }
}

/// A tool that the profile declares with `answeredBy: 'page'` and this app runs.
public typealias PageTool = @MainActor @Sendable (PageToolCall) async throws -> PageToolResult

/// The app's tools, by name, as a controller has them now.
final class PageToolBox: Sendable {
  private struct State: Sendable {
    var tools: [String: PageTool]?
    var waits: [String: PageToolResult] = [:]
  }
  private let state = OSAllocatedUnfairLock(initialState: State())

  var tools: [String: PageTool]? {
    get { state.withLock { $0.tools } }
    set { state.withLock { $0.tools = newValue } }
  }
  var names: [String]? { tools?.keys.sorted() }

  private struct Call: Decodable {
    var name: String
    var args: [String: JSONValue]
    var callId: String
    var operationId: String
  }

  private struct Reply: Encodable {
    enum Key: String, CodingKey { case output, failed, waits }
    var answer: PageToolResult.Answer
    var waits: String?
    func encode(to encoder: any Encoder) throws {
      var fields = encoder.container(keyedBy: Key.self)
      switch answer {
      case .output(let output): try fields.encode(output, forKey: .output)
      case .failed(let failed): try fields.encode(failed, forKey: .failed)
      }
      try fields.encodeIfPresent(waits, forKey: .waits)
    }
  }

  /// Answers `ask('pageTool')`.
  func answer(_ value: CoreValue) async throws -> CoreArgument {
    let call = try value.decode(Call.self)
    guard let tool = tools?[call.name] else {
      throw CoreError(name: "TypeError", message: "The app has no tool \(call.name)")
    }
    let result = try await tool(
      PageToolCall(
        name: call.name, args: call.args, callId: call.callId, operationId: call.operationId))
    var waits: String?
    if result.afterDelivered != nil || result.afterHeard != nil {
      let id = UUID().uuidString
      state.withLock { $0.waits[id] = result }
      waits = id
    }
    return try .value(Reply(answer: result.answer, waits: waits))
  }

  /// Hears `tell('pageToolDelivered' | 'pageToolHeard')`. True when it was one of them.
  func hear(_ name: String, _ value: CoreValue) -> Bool {
    let isHeard = name == "pageToolHeard"
    guard isHeard || name == "pageToolDelivered" else { return false }
    guard let id = try? value.decode(String.self) else { return true }
    let run = state.withLock { state in
      guard let result = state.waits[id] else { return nil as (@MainActor @Sendable () -> Void)? }
      if isHeard || result.afterHeard == nil { state.waits[id] = nil }
      return isHeard ? result.afterHeard : result.afterDelivered
    }
    if let run { DispatchQueue.main.async { MainActor.assumeIsolated { run() } } }
    return true
  }
}

/// The person's answer to a tool that waits for them.
public enum GateAnswer: Hashable, Sendable, Encodable {
  case allow
  case deny
  /// The person signed in. `secret` is a key they typed; after a sign-in on the web there is none.
  case signedIn(secret: String? = nil)

  private enum Key: String, CodingKey { case action, secret }

  public func encode(to encoder: any Encoder) throws {
    var fields = encoder.container(keyedBy: Key.self)
    switch self {
    case .allow: try fields.encode("allow", forKey: .action)
    case .deny: try fields.encode("deny", forKey: .action)
    case .signedIn(let secret):
      try fields.encode("auth", forKey: .action)
      try fields.encodeIfPresent(secret, forKey: .secret)
    }
  }
}
