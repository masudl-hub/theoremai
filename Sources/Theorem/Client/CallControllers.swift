import Foundation
import Observation
import TheoremWire

private struct EndpointSettings: Encodable, Sendable { var endpoint: String }

extension ControllerBridge.Functions {
  /// The functions of a controller that tells only of changes and traces.
  fileprivate static func watching<Owner: AnyObject & Sendable, Change: StoreChange>(
    _ main: MainHearing<Owner>, _ traces: TraceFeed? = nil, _ tools: PageToolBox? = nil,
    _ apply: @escaping @MainActor @Sendable (Owner, Change) -> Void
  ) -> Self {
    .init(
      tell: { name, value in
        if tools?.hear(name, value) == true { return }
        switch name {
        case "change": main.hear(value, as: name, apply)
        case "trace":
          main.hear(value, as: name) { (_, record: Wire.TraceRecord) in traces?.push(record) }
        default: main.report(.uncaught("The core told \(name), which this app does not know"))
        }
      },
      ask: { name, value in
        guard let tools, name == "pageTool" else {
          throw CoreError(name: "TypeError", message: "The app has no answer to \(name)")
        }
        return try await tools.answer(value)
      })
  }
}

/// Reads how the host describes a profile: what it takes, its models and its options.
@MainActor @Observable public final class InterfaceController {
  public let state = Client.InterfaceState()
  @ObservationIgnored private let connection: HostConnection
  @ObservationIgnored private let endpoint: String
  @ObservationIgnored private var bridge: ControllerBridge

  public init(_ connection: HostConnection, endpoint: String? = nil) {
    self.connection = connection
    self.endpoint = endpoint ?? connection.endpoints.profile
    bridge = ControllerBridge(connection, kind: "interface")
  }

  /// Asks the host. A second call does nothing.
  public func follow() {
    guard !bridge.isMade else { return }
    let current = ObjectIdentifier(bridge)
    bridge.make(
      EndpointSettings(endpoint: endpoint),
      .watching(MainHearing(self, connection)) { (one, change: Client.InterfaceChange) in
        // why: A change of the one before `reload` may still be on its way.
        if ObjectIdentifier(one.bridge) == current { one.state.apply(change) }
      })
  }

  /// Asks the host again, as after a failure.
  public func reload() {
    bridge = ControllerBridge(connection, kind: "interface")
    follow()
  }
}

/// Runs a decision and holds its answers.
@MainActor @Observable public final class DecisionController {
  public let state = Client.DecisionState()
  @ObservationIgnored public let traces = TraceFeed()
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let endpoint: String

  public init(_ connection: HostConnection, endpoint: String? = nil) {
    self.endpoint = endpoint ?? connection.endpoints.decision
    bridge = ControllerBridge(connection, kind: "decision")
  }

  private var core: ControllerBridge {
    if !bridge.isMade {
      bridge.make(
        EndpointSettings(endpoint: endpoint),
        .watching(MainHearing(self, bridge.connection), traces) {
          (one, change: Client.DecisionChange) in one.state.apply(change)
        })
    }
    return bridge
  }

  /// Asks the host what the decision takes. A second call does nothing.
  public func follow() { _ = core }

  /// Decides on `state`. `assets` are the images that it names, and `input` is what the host builds
  /// the questions from. It ends with the answers, or with a failure in `state`.
  public func decide(
    _ state: JSONValue, assets: [String: Client.DecisionAsset]? = nil, input: JSONValue? = nil
  ) async {
    await core.finish("decide", .value(state), .optional(assets), .optional(input))
  }
  public func cancel() { core.send("cancel") }
}

/// Turns texts and files into vectors.
@MainActor @Observable public final class EmbeddingController {
  public let state = Client.EmbeddingState()
  @ObservationIgnored public let traces = TraceFeed()
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let endpoint: String

  public init(_ connection: HostConnection, endpoint: String? = nil) {
    self.endpoint = endpoint ?? connection.endpoints.embedding
    bridge = ControllerBridge(connection, kind: "embedding")
  }

  private var core: ControllerBridge {
    if !bridge.isMade {
      bridge.make(
        EndpointSettings(endpoint: endpoint),
        .watching(MainHearing(self, bridge.connection), traces) {
          (one, change: Client.EmbeddingChange) in one.state.apply(change)
        })
    }
    return bridge
  }

  /// Asks the host what it embeds. A second call does nothing.
  public func follow() { _ = core }

  public func embed(
    _ inputs: [Client.EmbeddingInput], _ options: Client.EmbedOptions? = nil
  ) async {
    await core.finish("embed", .value(inputs), .optional(options))
  }
  public func cancel() { core.send("cancel") }
}

/// Embeds a long list in as many requests as it takes, and says how far it is.
@MainActor @Observable public final class EmbeddingIndexController {
  public let state = Client.EmbeddingIndexState()
  @ObservationIgnored public let traces = TraceFeed()
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let endpoint: String

  public init(_ connection: HostConnection, endpoint: String? = nil) {
    self.endpoint = endpoint ?? connection.endpoints.embedding
    bridge = ControllerBridge(connection, kind: "embeddingIndex")
  }

  private var core: ControllerBridge {
    if !bridge.isMade {
      bridge.make(
        EndpointSettings(endpoint: endpoint),
        .watching(MainHearing(self, bridge.connection), traces) {
          (one, change: Client.EmbeddingIndexChange) in one.state.apply(change)
        })
    }
    return bridge
  }

  /// `rules` are the `inputs` of the host's embedding interface.
  public func index(_ inputs: [Client.EmbeddingInput], rules: Client.EmbeddingRules) async {
    await core.finish("index", .value(inputs), .value(rules))
  }
  public func cancel() { core.send("cancel") }
}

/// Runs a host's tools with no model, side by side.
@MainActor @Observable public final class HostController {
  public let state = Client.HostState()
  @ObservationIgnored public let traces = TraceFeed()
  /// The app's own tools, by name.
  public var pageTools: [String: PageTool]? {
    didSet {
      tools.tools = pageTools
      if bridge.isMade { bridge.send("update", .value(has)) }
    }
  }
  @ObservationIgnored private let tools = PageToolBox()
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let endpoint: String

  public init(
    _ connection: HostConnection, endpoint: String? = nil, pageTools: [String: PageTool]? = nil
  ) {
    self.endpoint = endpoint ?? connection.endpoints.host
    self.pageTools = pageTools
    tools.tools = pageTools
    bridge = ControllerBridge(connection, kind: "host")
  }

  private var has: ControllerBridge.Has { .init(pageTools: tools.names) }

  private var core: ControllerBridge {
    if !bridge.isMade {
      bridge.make(
        EndpointSettings(endpoint: endpoint), has: has,
        .watching(MainHearing(self, bridge.connection), traces, tools) {
          (one, change: Client.HostChange) in one.state.apply(change)
        })
    }
    return bridge
  }

  /// Asks the host which tools it has. A second call does nothing.
  public func follow() { _ = core }

  /// Starts a call of a tool, and gives its id in `state.calls` at once.
  @discardableResult public func run(_ name: String, _ input: JSONValue) async throws -> String {
    try await core.run("run", .value(name), .value(input))
  }
  /// Answers the approval that the call waits on.
  public func answer(_ id: String, _ answer: GateAnswer) async {
    await core.finish("answer", .value(id), .value(answer))
  }
  /// Stops a call. What it streamed stays.
  public func cancel(_ id: String) { core.send("cancel", .value(id)) }
  public func cancelAll() { core.send("cancelAll") }
}

/// The app's side of a session that takes photos and videos on another device.
public protocol AnotherDeviceCaptureHost: Sendable {
  func start() async throws -> AnotherDeviceStart
  /// Where the session stands. Each read also tells the host that this device still waits.
  func read(_ id: String) async throws -> Client.AnotherDeviceSession
  /// The person's answer to the device that opened the code.
  func answer(_ id: String, connect: Bool) async throws
  /// A shot that arrived. The host lets go of its copy.
  func take(_ id: String, shot: String) async throws -> ClientFile
  /// This device is done with the session.
  func end(_ id: String)
}

public enum AnotherDeviceStart: Hashable, Sendable, Encodable {
  case started(Client.AnotherDeviceSessionStart)
  case refused(Client.AnotherDeviceStartRefused)

  public func encode(to encoder: any Encoder) throws {
    switch self {
    case .started(let start): try start.encode(to: encoder)
    case .refused(let refusal): try refusal.encode(to: encoder)
    }
  }
}

/// Photos and videos from another device. The session starts with `follow()`, and ends when this is
/// let go.
@MainActor @Observable public final class AnotherDeviceCapture {
  public let state = Client.CaptureState()
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let host: any AnotherDeviceCaptureHost
  @ObservationIgnored private let readEvery: Duration?
  @ObservationIgnored private let onFile: @MainActor @Sendable (ClientFile) -> Void

  public init(
    _ connection: HostConnection, host: any AnotherDeviceCaptureHost, readEvery: Duration? = nil,
    onFile: @escaping @MainActor @Sendable (ClientFile) -> Void
  ) {
    (self.host, self.readEvery, self.onFile) = (host, readEvery, onFile)
    bridge = ControllerBridge(connection, kind: "capture", follows: false)
  }

  private struct Settings: Encodable, Sendable { var readEveryMs: Double? }
  private struct Asked: Decodable, Sendable {
    var id: String
    var connect: Bool?
    var shot: String?
  }

  private var core: ControllerBridge {
    if bridge.isMade { return bridge }
    let main = MainHearing(self, bridge.connection)
    let host = host
    bridge.make(
      Settings(readEveryMs: readEvery.map { $0 / .milliseconds(1) }),
      .init(
        tell: { name, value in
          switch name {
          case "change":
            main.hear(value, as: name) { (one, change: Client.CaptureChange) in
              one.state.apply(change)
            }
          case "file":
            main.hear(value, as: name) { (one, file: ClientFile) in one.onFile(file) }
          case "end": if let id = try? value.decode(String.self) { host.end(id) }
          default: main.report(.uncaught("The capture told \(name), which this app does not know"))
          }
        },
        ask: { name, value in
          if name == "start" { return try .value(try await host.start()) }
          let asked = try value.decode(Asked.self)
          switch name {
          case "read": return try .value(try await host.read(asked.id))
          case "answer":
            try await host.answer(asked.id, connect: asked.connect ?? false)
            return .undefined
          case "take":
            return try .value(try await host.take(asked.id, shot: asked.shot ?? ""))
          default: throw CoreError(name: "TypeError", message: "The app has no answer to \(name)")
          }
        }))
    return bridge
  }

  public func follow() { _ = core }
  /// Lets the device in `state.view` take photos for this one.
  public func connect() { core.send("connect") }
  public func decline() { core.send("decline") }
}
