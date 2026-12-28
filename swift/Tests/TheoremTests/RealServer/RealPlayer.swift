import Foundation
import Observation
import TheoremWire

@testable import Theorem

/// Plays a case through the Swift client over its own networking, as an app does. Only the sound of
/// a call is not real, so no microphone starts.
@MainActor final class RealPlayer {
  private let test: RealCase
  private let endpoint: String
  private let host: URL
  private let device = ScriptedDevice(nil)
  private let reports = Heard<String>()
  private let connection: HostConnection
  private var client: any RealClient
  private var states: [JSONValue] = []
  private var streamed: [String] = []

  init(_ test: RealCase, _ url: URL) async throws {
    (self.test, host) = (test, url)
    endpoint = "/swift/\(test.part)"
    let core = CoreHost(
      baseURL: url,
      // A jar of its own, so that each case is another person, as on the web.
      network: URLSessionNetwork(
        baseURL: url, cookies: URLSessionConfiguration.ephemeral.httpCookieStorage),
      audio: RealTimeAudio(device), cameras: device,
      report: { [reports] in if case .uncaught(let text) = $0 { reports.add(text) } },
      prepare: ScriptFiles.prepare)
    connection = HostConnection(core)
    let profile = InterfaceController(connection, endpoint: endpoint)
    switch test.kind {
    case "decision": client = RealDecision(connection, endpoint)
    case "embedding": client = RealEmbedding(connection, endpoint)
    case "host": client = RealHost(connection, endpoint)
    case "live":
      profile.follow()
      try await until("the profile") { profile.state.iface != nil }
      client = try RealCall(connection, .of(profile.state.iface), url, endpoint, device)
    default: client = RealChat(connection, endpoint, test.files)
    }
  }

  /// All that the case came to, in the words of `Played` in `web-client.ts`.
  func play() async throws -> JSONValue {
    try await rest([:])
    for step in test.steps {
      // A step may make a new chat, so each looks again.
      watch()
      let shown = try JSONValue.object(client.shown())
      let args = try (step["args"]?.array ?? []).map { arg in
        guard let path = arg["$from"]?.string else { return arg }
        guard let found = shown.at(path) else { throw Late(what: "a value at \(path)") }
        return found
      }
      try await client.act(step["do"]?.string ?? "", args)
      try await rest(step["until"]?.object ?? [:])
      states.append(.object(try await client.whole()))
    }
    let told = client.told
    await connection.shutDown()
    if let fault = reports.all.first { throw Late(what: "a client without a fault: \(fault)") }
    return [
      "states": .array(states), "streamed": .array(streamed.map { .string($0) }),
      "told": .array(told), "device": .array(device.log),
    ]
  }

  /// Notes every text a reply shows. A look now and then would miss some while other tests keep the
  /// main thread busy.
  private func watch() {
    withObservationTracking {
      _ = client.streamed
    } onChange: { [weak self] in
      // The change is about to come, so this is what was there before it.
      MainActor.assumeIsolated {
        self?.note()
        self?.watch()
      }
    }
  }

  private func note() {
    let text = client.streamed
    if !text.isEmpty, text != streamed.last { streamed.append(text) }
  }

  /// Until nothing has changed for a while, and what the step waits for is there.
  private func rest(_ goal: JSONObject) async throws {
    let began = ContinuousClock.now
    var (changed, last) = (began, JSONObject())
    while true {
      let shown = try client.shown()
      if shown != last { (changed, last) = (.now, shown) }
      let isThere =
        client.isReady && last["streaming"] != true
        && goal.allSatisfy { JSONValue.object(last).at($0.key) ?? .null == $0.value }
      if isThere, .now - changed > .milliseconds(500) { return }
      guard .now - began < .seconds(20) else { throw Late(what: "\(goal) in \(last)") }
      try await Task.sleep(for: .milliseconds(10))
    }
  }
}

/// The scripted device's sound at the speed of a real one: what it plays ends when its time is up.
private struct RealTimeAudio: HostAudio {
  private struct Sound: HostSound {
    let sound: any HostSound
    let began = ContinuousClock.now
    let tell: @Sendable (SoundEvent) -> Void

    func time() -> Double { (.now - began) / .seconds(1) }
    func play(id: Int, samples: [Float], sampleRate: Double, at: Double) {
      sound.play(id: id, samples: samples, sampleRate: sampleRate, at: at)
      let end = at + Double(samples.count) / sampleRate
      DispatchQueue.global().asyncAfter(deadline: .now() + max(0, end - time())) { [tell] in
        tell(.ended(id: id))
      }
    }
    func stopPlaying(id: Int) { sound.stopPlaying(id: id) }
    func close() { sound.close() }
  }

  let device: ScriptedDevice
  init(_ device: ScriptedDevice) { self.device = device }

  func openSound(tell: @escaping @Sendable (SoundEvent) -> Void) -> any HostSound {
    Sound(sound: device.openSound(tell: tell), tell: tell)
  }
  func openMicrophone(
    _ settings: MicrophoneSettings, tell: @escaping @Sendable (MicrophoneEvent) -> Void
  ) -> any Running { device.openMicrophone(settings, tell: tell) }
  func shutDown() {}
}

/// A controller of the Swift client, driven by the names that the web client's has.
@MainActor private protocol RealClient {
  var told: [JSONValue] { get }
  /// Whether it can be used, as when a chat has asked the host what it is.
  var isReady: Bool { get }
  /// The words of the reply that streams.
  var streamed: String { get }
  func shown() throws -> JSONObject
  /// `shown`, with what a chat gives only when it is asked.
  func whole() async throws -> JSONObject
  func act(_ name: String, _ args: [JSONValue]) async throws
}

extension RealClient {
  var told: [JSONValue] { [] }
  var isReady: Bool { true }
  var streamed: String { "" }
  func whole() async throws -> JSONObject { try shown() }
}

@MainActor private final class RealChat: RealClient {
  private let connection: HostConnection
  private let endpoint: String
  private let files: [ClientFile]
  private var conversation: String?
  private(set) var told: [JSONValue] = []
  private var chat: ChatController!
  var isReady: Bool { chat.state.iface != nil }
  var streamed: String {
    chat.state.streamBlocks.map {
      if case .text(let block) = $0 { block.text } else { "" }
    }.joined()
  }

  init(_ connection: HostConnection, _ endpoint: String, _ files: [ClientFile]) {
    (self.connection, self.endpoint, self.files) = (connection, endpoint, files)
    make(Client.ChatSettings())
  }

  private func make(_ given: Client.ChatSettings) {
    var settings = given
    (settings.endpoint, settings.conversation) = (endpoint, conversation)
    var handlers = ChatController.Handlers()
    handlers.onConversationChange = { [weak self] ref in
      self?.conversation = ref
      self?.told.append(["onConversationChange": ref.map { .string($0) } ?? .null])
    }
    chat = ChatController(connection, settings: settings, handlers: handlers)
    chat.follow()
  }

  func shown() throws -> JSONObject {
    // What only Swift has.
    let own: Set = [
      "rows", "pickers", "described", "describeFailure", "draftVersion", "workingSince",
      "backgroundJobs", "runningTools",
    ]
    return JSONObject(try ScenarioFiles.fields(of: chat.state).filter { !own.contains($0.key) })
  }

  func whole() async throws -> JSONObject {
    let session = try await chat.session()
    var shown = try shown()
    shown["session"] = session
    return shown
  }

  func act(_ name: String, _ args: [JSONValue]) async throws {
    let text = args.first?.string ?? ""
    switch name {
    case "sendText": _ = try await chat.sendText(text)
    case "submit": await chat.submit()
    case "decide": await chat.resolveGate(text == "allow" ? .allow : .deny)
    case "retry": await chat.retry(text)
    case "edit": await chat.edit(text)
    case "branch": await chat.branch(at: Int(args.first?.number ?? 0))
    case "setDraftText": chat.draftText = text
    case "setPendingFiles": chat.setPendingFiles(files)
    case "reload":
      let state = chat.state
      chat.unfollow()
      var settings = Client.ChatSettings()
      settings.initialText = state.draftText
      settings.initialPending = try JSONValue.of(
        Client.keptPending(.init(pendingMessages: state.pendingMessages))
      ).read()
      settings.initialNotSent = try JSONValue.of(
        Client.keptOutgoing(.init(outgoing: state.outgoing))
      ).read()
      make(settings)
    default: throw Late(what: "a way to do \(name)")
    }
  }
}

@MainActor private final class RealDecision: RealClient {
  private let controller: DecisionController
  init(_ connection: HostConnection, _ endpoint: String) {
    controller = DecisionController(connection, endpoint: endpoint)
    controller.follow()
  }
  func shown() throws -> JSONObject { JSONObject(try ScenarioFiles.fields(of: controller.state)) }
  func act(_: String, _ args: [JSONValue]) async throws {
    await controller.decide(args.first ?? .null)
  }
}

@MainActor private final class RealEmbedding: RealClient {
  private let controller: EmbeddingController
  init(_ connection: HostConnection, _ endpoint: String) {
    controller = EmbeddingController(connection, endpoint: endpoint)
    controller.follow()
  }
  func shown() throws -> JSONObject { JSONObject(try ScenarioFiles.fields(of: controller.state)) }
  func act(_: String, _ args: [JSONValue]) async throws {
    await controller.embed(try (args.first ?? .null).read())
  }
}

@MainActor private final class RealHost: RealClient {
  private let controller: HostController
  init(_ connection: HostConnection, _ endpoint: String) {
    controller = HostController(connection, endpoint: endpoint)
    controller.follow()
  }
  func shown() throws -> JSONObject { JSONObject(try ScenarioFiles.fields(of: controller.state)) }
  func act(_ name: String, _ args: [JSONValue]) async throws {
    let (first, second) = (args.first?.string ?? "", args.dropFirst().first ?? .null)
    if name == "run" {
      _ = try await controller.run(first, second)
    } else {
      await controller.answer(first, second == "allow" ? .allow : .deny)
    }
  }
}

@MainActor private final class RealCall: RealClient {
  private let call: LiveCallController
  private let device: ScriptedDevice
  private let heard = Heard<JSONValue>()
  var told: [JSONValue] { heard.all }

  init(
    _ connection: HostConnection, _ iface: JSONValue, _ host: URL, _ endpoint: String,
    _ device: ScriptedDevice
  ) throws {
    let relay = "ws://\(host.host() ?? ""):\(host.port ?? 0)\(endpoint)"
    var handlers = LiveCallController.Handlers()
    handlers.connection = { Client.LiveOpening(relayUrl: relay) }
    handlers.onSessionReady = { [heard] in
      heard.add(["onSessionReady": (try? .of($0)) ?? .null])
    }
    handlers.onCallEnded = { [heard] in heard.add(["onCallEnded": (try? .of($0)) ?? .null]) }
    call = LiveCallController(
      connection, settings: try JSONValue.object(["iface": iface]).read(), handlers: handlers)
    self.device = device
    call.follow()
  }

  func shown() throws -> JSONObject {
    // What only Swift has.
    let own: Set = ["captionTurns", "caption", "rows", "draftVersion", "traces"]
    var shown = JSONObject(
      try ScenarioFiles.fields(of: call.state).filter { !own.contains($0.key) })
    shown["captions"] = try .of(call.state.captions)
    return shown
  }

  func act(_ name: String, _ args: [JSONValue]) async throws {
    switch name {
    case "start": call.start(video: false)
    case "sendText": call.sendText(args.first?.string)
    case "end": call.end()
    case "speak":
      for _ in 0..<Int(args.first?["times"]?.number ?? 0) {
        device.speak(
          level: args.first?["level"]?.number ?? 0,
          samples: Int(args.first?["samples"]?.number ?? 0))
        try await Task.sleep(for: .milliseconds(20))
      }
    default: throw Late(what: "a way to do \(name)")
    }
  }
}
