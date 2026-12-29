import Foundation

/// The app's way to its Theorem host. It runs the client core that every controller works in, so an
/// app makes one for each host and gives it to all of its controllers.
///
///     let host = HostConnection(baseURL: URL(string: "https://app.example.com")!) {
///       ["authorization": "Bearer \(try await session.token())"]
///     }
///     let chat = ChatController(host)
@MainActor public final class HostConnection {
  /// Where the host serves each part, from `baseURL`.
  public struct Endpoints: Hashable, Sendable {
    public var profile: String
    public var decision: String
    public var embedding: String
    public var host: String

    public init(
      profile: String = "/api/theorem", decision: String = "/api/decision",
      embedding: String = "/api/embedding", host: String = "/api/host"
    ) {
      (self.profile, self.decision) = (profile, decision)
      (self.embedding, self.host) = (embedding, host)
    }
  }

  /// Something for the developer that no screen shows.
  public enum Report: Hashable, Sendable {
    case debug(String)
    case info(String)
    case warning(String)
    case error(String)
    /// A fault of the app or of Theorem: nobody waited for the call that failed.
    case uncaught(String)
  }

  public nonisolated let baseURL: URL
  public nonisolated let endpoints: Endpoints
  /// What the camera of a live call sees, to draw on the screen.
  public nonisolated let camera: CameraPreview

  nonisolated let engine: Engine
  nonisolated let report: @Sendable (CoreReport) -> Void

  /// - Parameters:
  ///   - credentials: whether requests carry the app's cookies.
  ///   - isInspectable: lets Safari's Web Inspector look into the client core. Leave it off in an
  ///     app that ships.
  ///   - headers: gives the headers of a request, such as the person's token, right before each one.
  ///   - report: hears what no screen shows. Left out, it goes to the system log.
  public convenience init(
    baseURL: URL, endpoints: Endpoints = Endpoints(),
    credentials: Client.Credentials = .sameOrigin, isInspectable: Bool = false,
    headers: (@Sendable () async throws -> [String: String])? = nil,
    report: (@Sendable (Report) -> Void)? = nil
  ) {
    let camera = CameraPreview()
    let tell: @Sendable (CoreReport) -> Void
    if let report { tell = { report(Report($0)) } } else { tell = CoreLog.report }
    self.init(
      CoreHost(
        baseURL: baseURL, network: URLSessionNetwork(baseURL: baseURL), audio: DeviceAudio(),
        cameras: DeviceCameras(preview: camera), report: tell, isInspectable: isInspectable,
        prepare: ScriptFiles.prepare),
      camera: camera, endpoints: endpoints, credentials: credentials, headers: headers)
  }

  /// A connection over other devices, as a test has.
  init(
    _ host: CoreHost, camera: CameraPreview = CameraPreview(), endpoints: Endpoints = Endpoints(),
    credentials: Client.Credentials = .sameOrigin,
    headers: (@Sendable () async throws -> [String: String])? = nil
  ) {
    (baseURL, report, self.camera, self.endpoints) = (host.baseURL, host.report, camera, endpoints)
    engine = Engine(host)
    let settings = Client.ConnectionSettings(
      credentials: credentials, sendWireVersion: true, headers: [:], asksForHeaders: headers != nil)
    TheoremLabels.shared.follow(engine)
    do {
      engine.send(
        "connect", try .value(settings), .listener { _ in }, .listener { _ in },
        .asyncFunction { _ in try .value(try await headers?() ?? [:]) })
    } catch {
      host.report(.uncaught("The connection's settings do not encode: \(error)"))
    }
  }

  /// Ends every request and call at once. The controllers of this connection stop working.
  public func shutDown() async { await engine.shutDown() }
}

extension HostConnection.Report {
  init(_ report: CoreReport) {
    self =
      switch report {
      case .log(.debug, let text): .debug(text)
      case .log(.info, let text): .info(text)
      case .log(.warn, let text): .warning(text)
      case .log(.error, let text): .error(text)
      case .uncaught(let text): .uncaught(text)
      }
  }
}
