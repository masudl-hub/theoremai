import Foundation
import Observation
import TheoremWire
import os

/// A live call with a profile: sound both ways, the camera, the lines said, and approvals. `state`
/// is what a screen shows. A call goes on until `end()`, or until the controller is let go.
///
/// An app that calls while it is in the background needs the background mode `audio`, and each app
/// needs `NSMicrophoneUsageDescription`, with `NSCameraUsageDescription` for video.
@MainActor @Observable public final class LiveCallController {
  /// What the app does for the call.
  public struct Handlers: Sendable {
    /// Gives what each call opens, such as a relay address with a ticket for this person. Left out,
    /// it is `settings.connection`.
    public var connection: (@Sendable () async throws -> Client.LiveOpening)?
    /// The reason that the end of a call carries, asked as the call ends.
    public var hangUpReason: (@Sendable () -> String?)?
    /// Takes the picture of `snapshot()`. With it, `state.snapshotAvailable` is true.
    public var onSnapshot: (@MainActor @Sendable (Client.LivePicture?) -> Void)?
    /// Every picture that the call sends.
    public var onFrame: (@MainActor @Sendable (Client.LivePicture) -> Void)?
    public var onTurnEvent: (@MainActor @Sendable (Wire.ChatLine) -> Void)?
    /// The provider will end the session soon. It has the time left in ms, when it is known.
    public var onSessionClosing: (@MainActor @Sendable (Double?) -> Void)?
    public var onSessionReady: (@MainActor @Sendable (Client.LiveSessionInfo) -> Void)?
    /// The host's own message from its relay.
    public var onHostMessage: (@MainActor @Sendable (JSONValue) -> Void)?
    /// The call ended, and why. It comes once for each call.
    public var onCallEnded: (@MainActor @Sendable (Client.LiveCallEnding) -> Void)?

    public init() {}

    fileprivate var names: [String] {
      let all: [(String, Bool)] = [
        ("connection", connection != nil), ("hangUpReason", hangUpReason != nil),
        ("onSnapshot", onSnapshot != nil), ("onFrame", onFrame != nil),
        ("onTurnEvent", onTurnEvent != nil), ("onSessionClosing", onSessionClosing != nil),
        ("onSessionReady", onSessionReady != nil), ("onHostMessage", onHostMessage != nil),
        ("onCallEnded", onCallEnded != nil),
      ]
      return all.filter(\.1).map(\.0)
    }
  }

  /// How loud each side is now, from 0 to 1. Apart from `state`, for only a meter needs it.
  @MainActor @Observable public final class Levels {
    public fileprivate(set) var input = 0.0
    public fileprivate(set) var output = 0.0
    nonisolated init() {}
  }

  public let state = Client.LiveCallState()
  public let levels = Levels()

  /// A new value reaches a call that is on, where it can.
  public var settings: Client.LiveCallSettings { didSet { update() } }
  public var handlers: Handlers { didSet { handlersChanged() } }
  public var pageTools: [String: PageTool]? { didSet { tools.tools = pageTools; update() } }

  @ObservationIgnored public var connection: HostConnection { bridge.connection }
  @ObservationIgnored private let bridge: ControllerBridge
  @ObservationIgnored private let tools = PageToolBox()
  @ObservationIgnored private let answers: OSAllocatedUnfairLock<Handlers>
  @ObservationIgnored private var echo = DraftEcho("")

  /// `settings.iface` is the profile as the host describes it. An `InterfaceController` reads it.
  public init(
    _ connection: HostConnection, settings: Client.LiveCallSettings,
    pageTools: [String: PageTool]? = nil, handlers: Handlers = Handlers()
  ) {
    (self.settings, self.pageTools, self.handlers) = (settings, pageTools, handlers)
    bridge = ControllerBridge(connection, kind: "live", follows: false)
    answers = OSAllocatedUnfairLock(initialState: handlers)
    tools.tools = pageTools
  }

  private var has: ControllerBridge.Has { .init(answers: handlers.names, pageTools: tools.names) }

  private func handlersChanged() {
    let handlers = handlers
    answers.withLock { $0 = handlers }
    update()
  }

  private func update() {
    guard bridge.isMade else { return }
    bridge.send("update", .value(ControllerBridge.Merged(settings: settings, has: has)))
  }

  private var core: ControllerBridge {
    if bridge.isMade { return bridge }
    let main = MainHearing(self, connection)
    let (tools, answers) = (tools, answers)
    bridge.make(
      settings, has: has,
      .init(
        tell: { name, value in
          if !tools.hear(name, value) { Self.hear(name, value, main) }
        },
        now: { name, _ in
          guard name == "hangUpReason", let reason = answers.withLock({ $0.hangUpReason })?()
          else { return .undefined }
          return try .value(reason)
        },
        ask: { name, value in
          guard name == "connection" else { return try await tools.answer(value) }
          return try .value(try await answers.withLock { $0.connection }?() ?? Client.LiveOpening())
        }))
    return bridge
  }

  private nonisolated static func hear(
    _ name: String, _ value: CoreValue, _ main: MainHearing<LiveCallController>
  ) {
    struct Loudness: Decodable, Sendable { var input, output: Double }
    switch name {
    case "change":
      main.hear(value, as: name) { (call, change: Client.LiveCallChange) in call.apply(change) }
    case "levels":
      main.hear(value, as: name) { (call, now: Loudness) in
        (call.levels.input, call.levels.output) = (now.input, now.output)
      }
    case "onSnapshot":
      main.hear(value, as: name) { (call, picture: Client.LivePicture?) in
        call.handlers.onSnapshot?(picture)
      }
    case "onFrame":
      main.hear(value, as: name) { (call, picture: Client.LivePicture) in
        call.handlers.onFrame?(picture)
      }
    case "onTurnEvent":
      main.hear(value, as: name) { (call, line: Wire.ChatLine) in
        call.handlers.onTurnEvent?(line)
      }
    case "onSessionClosing":
      main.hear(value, as: name) { (call, left: Double?) in
        call.handlers.onSessionClosing?(left)
      }
    case "onSessionReady":
      main.hear(value, as: name) { (call, info: Client.LiveSessionInfo) in
        call.handlers.onSessionReady?(info)
      }
    case "onHostMessage":
      main.hear(value, as: name) { (call, message: JSONValue) in
        call.handlers.onHostMessage?(message)
      }
    case "onCallEnded":
      main.hear(value, as: name) { (call, ending: Client.LiveCallEnding) in
        call.handlers.onCallEnded?(ending)
      }
    default: main.report(.uncaught("The call told \(name), which this app does not know"))
    }
  }

  private func apply(_ change: Client.LiveCallChange) {
    var rest = change
    (rest.textDraft, rest.draftVersion) = (nil, nil)
    state.apply(rest)
    var version: Int?
    if let told = change.draftVersion, case .success(let number) = told.result { version = number }
    let draft = echo.heard(version: version) { change.textDraft?.apply(to: &$0) }
    guard let draft else { return }
    if state.textDraft != draft { state.textDraft = draft }
    state.draftVersion = echo.version
  }

  /// Has `state` say what the profile offers before a call starts. A second call does nothing.
  public func follow() { _ = core }

  /// Opens the sound ahead of `start`, so that the first words are not cut.
  public func prepareAudio() { core.send("prepareAudio") }

  /// Starts a call, with the camera on when `video` is true. A call that is on stays as it is.
  public func start(video: Bool = false) {
    core.send("start", .fields(["video": .value(video)]))
  }
  public func end() { core.send("end") }
  /// Starts a new call. The lines of this one stay in `state.pastCalls`.
  public func restart() async { await core.finish("restart") }
  /// Lets go of all that the call holds. The controller starts no call after this.
  public func close() { if bridge.isMade { bridge.send("close") } }

  /// The words of the typed message. A set shows at once.
  public var textDraft: String {
    get { state.textDraft }
    set {
      guard newValue != state.textDraft else { return }
      let version = echo.typed()
      state.textDraft = newValue
      core.send("setTextDraft", .value(newValue), .value(version))
    }
  }
  /// Sends `text`, or the draft, as a typed message.
  public func sendText(_ text: String? = nil) { core.send("sendText", .value(text)) }

  public func toggleMic() { core.send("toggleMic") }
  public func toggleVideo() async { await core.finish("toggleVideo") }
  public func flipCamera() async { await core.finish("flipCamera") }
  /// The camera's picture now, which is not sent. Nil while the camera is off.
  public func grabFrame() async throws -> Client.LivePicture? { try await core.run("grabFrame") }
  /// Gives `handlers.onSnapshot` the camera's picture.
  public func snapshot() { core.send("snapshot") }

  /// Answers the tool in `state.gatePrompt`.
  public func resolveGate(_ answer: GateAnswer) { core.send("resolveGate", .value(answer)) }
}

extension Client.LiveCallState {
  /// The lines of this call with what it says now.
  public var captions: Client.LiveCaptionState {
    Client.LiveCaptionState(
      turns: captionTurns, interimUser: caption.interimUser, interimAgent: caption.interimAgent,
      working: caption.working, lastFinished: caption.lastFinished, openLines: caption.openLines)
  }
}
