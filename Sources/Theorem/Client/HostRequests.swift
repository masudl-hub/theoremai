import Foundation
import TheoremWire

/// The requests to a host themselves, for an app that keeps no controller. A task that is cancelled
/// ends its request.
@MainActor public struct HostRequests {
  public typealias Lines<Line: Sendable> = AsyncThrowingStream<Line, any Error>

  private let connection: HostConnection
  private let traces: TraceFeed?

  /// `traces` takes the trace records that come with the replies.
  public init(_ connection: HostConnection, traces: TraceFeed? = nil) {
    (self.connection, self.traces) = (connection, traces)
  }

  private struct Settings: Encodable, Sendable {
    var to: String
    var endpoint: String
  }
  private enum Part: String { case profile, decision, embedding, host }

  /// A transport of its own for each request, so that letting it go ends that request alone.
  private func open(
    _ part: Part, _ endpoint: String?, line: @escaping @Sendable (CoreValue) -> Void = { _ in }
  ) -> ControllerBridge {
    let bridge = ControllerBridge(connection, kind: "transport", follows: false)
    let known = connection.endpoints
    let usual =
      switch part {
      case .profile: known.profile
      case .decision: known.decision
      case .embedding: known.embedding
      case .host: known.host
      }
    let (traces, report) = (traces, connection.report)
    bridge.make(
      Settings(to: part.rawValue, endpoint: endpoint ?? usual),
      .init(tell: { name, value in
        if name == "line" { return line(value) }
        guard name == "trace", let traces else { return }
        do {
          let record = try value.decode(Wire.TraceRecord.self)
          DispatchQueue.main.async { MainActor.assumeIsolated { traces.push(record) } }
        } catch { report(.uncaught("A trace does not read: \(error)")) }
      }))
    return bridge
  }

  private func ask<Answer: Decodable & Sendable>(
    _ part: Part, _ endpoint: String?, _ method: String, _ arguments: HelperArgument...
  ) async throws -> Answer {
    let bridge = open(part, endpoint)
    // The core answers only once it is done, so the bridge must last until then.
    defer { withExtendedLifetime(bridge) {} }
    return try await bridge.run(method, arguments)
  }

  private func stream<Line: Decodable & Sendable>(
    _ part: Part, _ endpoint: String?, _ method: String, _ request: some Encodable & Sendable
  ) -> Lines<Line> {
    let (lines, to) = Lines<Line>.makeStream()
    let bridge = open(part, endpoint) { value in
      do { to.yield(try value.decode()) } catch { to.finish(throwing: error) }
    }
    let task = Task {
      do {
        let _: JSONValue? = try await bridge.run(method, [.value(request)])
        to.finish()
      } catch { to.finish(throwing: error) }
      withExtendedLifetime(bridge) {}
    }
    to.onTermination = { _ in task.cancel() }
    return lines
  }

  // MARK: A profile

  /// How the host describes the profile.
  public func profile(endpoint: String? = nil) async throws -> Wire.ProfileInterface {
    try await ask(.profile, endpoint, "describe")
  }
  /// Sends a message, and gives the lines of the reply.
  public func turn(
    _ request: Client.TheoremTurnRequest, endpoint: String? = nil
  ) -> Lines<Wire.ChatLine> {
    stream(.profile, endpoint, "turn", request)
  }
  /// Answers a tool that a reply waits on, and gives the lines of what follows.
  public func invoke(
    _ request: Client.TheoremInvokeRequest, endpoint: String? = nil
  ) -> Lines<Wire.ChatLine> {
    stream(.profile, endpoint, "invoke", request)
  }
  /// The lines of the reply that runs on a conversation now. None when no reply runs.
  public func follow(
    _ request: Wire.FollowRequest, endpoint: String? = nil
  ) -> Lines<Wire.ChatLine> {
    stream(.profile, endpoint, "follow", request)
  }
  /// Has the model take up the results of background calls. No lines when none wait.
  public func wake(_ request: Wire.WakeRequest, endpoint: String? = nil) -> Lines<Wire.ChatLine> {
    stream(.profile, endpoint, "wake", request)
  }
  /// One item each time that something in the session changed.
  public func notify(_ request: Wire.NotifyRequest, endpoint: String? = nil) -> Lines<Void> {
    let changes: Lines<JSONValue> = stream(.profile, endpoint, "notify", request)
    let (lines, to) = Lines<Void>.makeStream()
    let task = Task {
      do {
        for try await _ in changes { to.yield() }
        to.finish()
      } catch { to.finish(throwing: error) }
    }
    to.onTermination = { _ in task.cancel() }
    return lines
  }
  /// Adds a message to the reply that runs.
  @discardableResult public func steer(
    _ request: Client.TheoremSteerRequest, endpoint: String? = nil
  ) async throws -> Wire.SteerReply {
    try await ask(.profile, endpoint, "steer", .value(request))
  }
  public func stop(_ request: Wire.StopRequest, endpoint: String? = nil) async throws {
    let _: JSONValue? = try await ask(.profile, endpoint, "stop", .value(request))
  }
  /// The newest page of a conversation.
  public func conversation(
    _ conversation: String, endpoint: String? = nil
  ) async throws -> Wire.ConversationView {
    try await ask(
      .profile, endpoint, "conversation", .fields(["conversation": .value(conversation)]))
  }
  /// The page before `before`, which the view or an earlier page gave.
  public func earlier(
    _ conversation: String, before: String, endpoint: String? = nil
  ) async throws -> Client.TheoremEarlierPage {
    try await ask(
      .profile, endpoint, "earlier",
      .fields(["conversation": .value(conversation), "before": .value(before)]))
  }
  /// Cuts a conversation after a block. Nil cuts all of it.
  public func rewind(
    _ conversation: String, after: String?, endpoint: String? = nil
  ) async throws -> Client.TheoremRewound {
    try await ask(
      .profile, endpoint, "rewind",
      .fields(["conversation": .value(conversation), "after": .value(after)]))
  }
  /// Gives the host what a tool of the app came to.
  public func pageResult(
    _ result: Client.PageDispatchResult, endpoint: String? = nil
  ) async throws {
    let _: JSONValue? = try await ask(.profile, endpoint, "pageResult", .value(result))
  }

  // MARK: A decision and an embedding

  public func decision(endpoint: String? = nil) async throws -> Client.DecisionInterface {
    try await ask(.decision, endpoint, "describe")
  }
  public func decide(
    _ state: JSONValue, assets: [String: Client.DecisionAsset]? = nil, input: JSONValue? = nil,
    endpoint: String? = nil
  ) async throws -> Client.DecisionReply {
    try await ask(
      .decision, endpoint, "decide", .value(state), .optional(assets), .optional(input))
  }
  public func embedding(endpoint: String? = nil) async throws -> Client.EmbeddingInterface {
    try await ask(.embedding, endpoint, "describe")
  }
  public func embed(
    _ inputs: [Client.EmbeddingInput], _ options: Client.EmbedOptions? = nil,
    endpoint: String? = nil
  ) async throws -> Client.EmbeddingReply {
    try await ask(.embedding, endpoint, "embed", .value(inputs), .optional(options))
  }

  // MARK: A host's tools

  public func host(endpoint: String? = nil) async throws -> Client.HostInterface {
    try await ask(.host, endpoint, "describe")
  }
  /// Runs one tool, and gives its events.
  public func call(
    _ request: Client.TheoremHostCallRequest, endpoint: String? = nil
  ) -> Lines<Wire.ChatLine> {
    stream(.host, endpoint, "call", request)
  }
  /// Answers a tool that waits on the person.
  public func invokeHost(
    _ request: Client.TheoremInvokeRequest, endpoint: String? = nil
  ) -> Lines<Wire.ChatLine> {
    stream(.host, endpoint, "invoke", request)
  }
}
