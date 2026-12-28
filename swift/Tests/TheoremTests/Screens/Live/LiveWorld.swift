import AppKit
import SwiftUI
import Testing
import TheoremWire
import os

@testable import Theorem
@testable import TheoremUI

/// A call over devices and a relay that a test drives. No microphone, camera or network is used.
@MainActor final class LiveWorld {
  let relay = Relay()
  let sound: FakeSound
  let camera: FakeLiveCamera
  let reports = Heard<String>()
  let call: LiveCallController

  init(
    _ name: String = "liveVideo", microphone: MediaRefusal? = nil,
    camera refusal: MediaRefusal? = nil
  ) throws {
    sound = FakeSound(microphone)
    camera = FakeLiveCamera(refusal)
    // No shared profile takes both sound and pictures.
    let described = try Fixtures.interface(name)
      .replacing(
        #""audio":false"#, with: name == "liveVideo" ? #""audio":true"# : #""audio":false"#)
    let iface = try JSONDecoder().decode(Wire.ProfileInterface.self, from: Data(described.utf8))
    let reports = reports
    let base = URL(string: "https://app.test")!
    let core = CoreHost(
      baseURL: base,
      network: relay,
      audio: sound, cameras: camera,
      report: { if case .uncaught(let text) = $0 { reports.add(text) } },
      prepare: ScriptFiles.prepare)
    call = LiveCallController(
      HostConnection(core),
      settings: Client.LiveCallSettings(
        // The tests that draw can hold the main thread for longer than a call waits to connect.
        iface: iface, finishedStepHoldMs: 60_000, reconnectDelaysMs: [60_000],
        connectTimeoutMs: 600_000,
        connection: Client.LiveOpening(relayUrl: "wss://relay.example/live"),
        video: name == "liveVideo" ? .init(frameIntervalMs: 1000) : nil))
    call.follow()
  }

  /// A call that is on.
  static func connected(_ name: String = "liveVideo", video: Bool = false) async throws -> LiveWorld
  {
    let world = try LiveWorld(name)
    world.call.start(video: video)
    try await world.opens()
    return world
  }

  func opens() async throws {
    try await until("the socket") { self.relay.isAsked }
    relay.tell(.opened(protocol: ""))
    relay.says(#"{"type":"ready"}"#)
    do {
      try await until("the call") {
        self.call.state.sessionActive && self.call.state.connectedAt != nil
      }
    } catch {
      let state = call.state
      throw Late(
        what: "the call: \(state.liveState), \(state.failure?.error ?? "no failure"), "
          + "sent \(relay.sent.all.map { $0.prefix(80) }), closed \(relay.closed.all), "
          + "microphones \(sound.microphones.all), camera \(camera.log.all), \(reports.all)")
    }
  }

  func events(_ events: String) { relay.says(#"{"type":"events","events":[\#(events)]}"#) }

  func heard(_ text: String, from speaker: String) {
    events(
      #"{"type":"evidence","text":"\#(text)","evidence":{"provider":"google","kind":"\#(speaker)_transcription"}}"#
    )
  }

  func tool(_ fields: String, name: String = "search") {
    events(
      #"{"type":"tool","tool":{"callId":"s","operationId":"op-s","name":"\#(name)",\#(fields)}}"#)
  }

  func gate(_ gate: String, name: String = "send", arguments: String = "{}") async throws {
    tool(#""arguments":\#(arguments)"#, name: name)
    try await until("the run of the tool") {
      self.relay.sent.all.contains { $0.contains("executeTool") }
    }
    relay.says(
      #"{"type":"executeToolResult","callId":"s","operationId":"op-s","status":"gated","gate":\#(gate)}"#
    )
    try await until("the gate") { self.call.state.gatePrompt != nil }
  }
}

/// The relay's side of the newest socket. Requests stay open.
final class Relay: HostNetwork {
  private struct Request: Running { func stop() {} }
  private struct Socket: HostSocket {
    let sent: Heard<String>
    let closed: Heard<String>
    func send(_ text: String) { sent.add(text) }
    func send(_ bytes: Data) {}
    func close(code: Int?, reason: String) { closed.add("closed") }
    func drop() { closed.add("dropped") }
  }
  private let teller = OSAllocatedUnfairLock<(@Sendable (SocketEvent) -> Void)?>(initialState: nil)
  let sent = Heard<String>()
  let closed = Heard<String>()

  var isAsked: Bool { teller.withLock { $0 != nil } }
  /// Lets the test wait for the next socket.
  func forget() { teller.withLock { $0 = nil } }
  func fetch(
    _ request: HostRequest, tell: @escaping @Sendable (ResponseEvent) -> Void
  ) -> any Running { Request() }
  func shutDown() {}
  func openSocket(
    url: String, protocols: [String], tell: @escaping @Sendable (SocketEvent) -> Void
  ) -> any HostSocket {
    teller.withLock { $0 = tell }
    return Socket(sent: sent, closed: closed)
  }
  func tell(_ event: SocketEvent) { teller.withLock { $0 }?(event) }
  func says(_ json: String) { tell(.text(json)) }
}

final class FakeSound: HostAudio {
  private struct Sound: HostSound {
    let start = ContinuousClock.now
    func time() -> Double { (ContinuousClock.now - start) / .seconds(1) }
    func play(id: Int, samples: [Float], sampleRate: Double, at: Double) {}
    func stopPlaying(id: Int) {}
    func close() {}
  }
  private struct Stop: Running { func stop() {} }
  private let refusal: MediaRefusal?
  let microphones = Heard<String>()
  init(_ refusal: MediaRefusal?) { self.refusal = refusal }

  func openSound(tell: @escaping @Sendable (SoundEvent) -> Void) -> any HostSound {
    tell(.opened(sampleRate: 24_000))
    return Sound()
  }
  func openMicrophone(
    _ settings: MicrophoneSettings, tell: @escaping @Sendable (MicrophoneEvent) -> Void
  ) -> any Running {
    microphones.add("asked")
    tell(refusal.map { .refused($0) } ?? .opened)
    return Stop()
  }
  func shutDown() {}
}

final class FakeLiveCamera: HostCameras {
  private final class Camera: HostCamera {
    let log: Heard<String>
    let facing: OSAllocatedUnfairLock<CameraFacing>
    init(_ log: Heard<String>, _ facing: CameraFacing) {
      (self.log, self.facing) = (log, .init(initialState: facing))
    }
    func flip(tell: @escaping @Sendable (CameraEvent) -> Void) {
      log.add("flip")
      tell(
        .opened(
          facing.withLock {
            $0 = $0 == .user ? .environment : .user
            return $0
          }))
    }
    func grab() -> CameraPicture? {
      CameraPicture(data: Data([1]), mimeType: "image/jpeg", width: 640, height: 480)
    }
    func stop() { log.add("stop") }
  }
  private let refusal: MediaRefusal?
  let log = Heard<String>()
  init(_ refusal: MediaRefusal?) { self.refusal = refusal }

  func openCamera(
    _ settings: CameraSettings, tell: @escaping @Sendable (CameraEvent) -> Void
  ) -> any HostCamera {
    log.add("open")
    tell(refusal.map { .refused($0) } ?? .opened(settings.facing))
    return Camera(log, settings.facing)
  }
  func shutDown() {}
}

/// A view in a window that is never on the screen: what it draws, and what VoiceOver finds in it.
@MainActor final class Screen {
  private let window: NSWindow
  private let host: NSHostingView<AnyView>

  init(
    width: CGFloat = 390, height: CGFloat = 760, growth: CGFloat? = nil,
    scheme: ColorScheme = .light, @ViewBuilder _ view: () -> some View
  ) {
    _ = Self.reads
    let size = CGSize(width: width, height: height)
    host = NSHostingView(
      rootView: AnyView(
        view().frame(width: width, height: height)
          .theoremTheme(.phone)
          .environment(\.colorScheme, scheme)
          .environment(\.typeGrowth, growth)))
    window = NSWindow(
      contentRect: CGRect(origin: .zero, size: size), styleMask: [.borderless], backing: .buffered,
      defer: false)
    window.isReleasedWhenClosed = false
    window.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
    window.contentView = host
    host.layoutSubtreeIfNeeded()
  }

  /// One thing that VoiceOver can reach. SwiftUI's answers the accessibility messages without the
  /// protocol.
  struct Element {
    let node: NSObject
    private func read(_ name: String) -> Any? {
      node.responds(to: NSSelectorFromString(name))
        ? node.perform(NSSelectorFromString(name))?.takeUnretainedValue() : nil
    }
    var children: [Element] {
      (read("accessibilityChildren") as? [NSObject] ?? []).map(Element.init)
    }
    var label: String? { read("accessibilityLabel") as? String }
    var value: String? { read("accessibilityValue") as? String }
    var isControl: Bool {
      let role = read("accessibilityRole") as? String
      return role == NSAccessibility.Role.button.rawValue
        || role == NSAccessibility.Role.checkBox.rawValue
    }
    var isEnabled: Bool { node.value(forKey: "accessibilityEnabled") as? Bool == true }
    func press() -> Bool { (node as AnyObject).accessibilityPerformPress?() == true }
    var all: [Element] { [self] + children.flatMap(\.all) }
  }

  /// SwiftUI says nothing until something reads the app.
  private static let reads: Void = {
    _ = NSApplication.shared.perform(
      NSSelectorFromString("accessibilitySetValue:forAttribute:"), with: true as NSNumber,
      with: "AXEnhancedUserInterface")
  }()

  private var elements: [Element] {
    host.layoutSubtreeIfNeeded()
    return Element(node: host).all
  }

  /// What VoiceOver says for each element.
  var said: [String] {
    elements.flatMap { [$0.label, $0.value] }.compactMap { $0 }.filter { !$0.isEmpty }
  }

  private func control(_ label: String) -> Element? {
    elements.first { $0.isControl && $0.label == label }
  }

  func has(_ label: String) -> Bool { control(label) != nil }
  func isEnabled(_ label: String) -> Bool { control(label)?.isEnabled == true }

  func press(_ label: String) throws {
    let found = try #require(control(label), "no control \(label) in \(said)")
    #expect(found.press())
  }

  func waits(for label: String) async throws {
    try await until("the control \(label)") { self.has(label) }
  }

  func close() {
    host.rootView = AnyView(EmptyView())
    host.layoutSubtreeIfNeeded()
    window.close()
  }

  private func picture() throws -> NSBitmapImageRep {
    host.layoutSubtreeIfNeeded()
    host.displayIfNeeded()
    let image = try #require(host.bitmapImageRepForCachingDisplay(in: host.bounds))
    host.cacheDisplay(in: host.bounds, to: image)
    return image
  }

  /// Draws a view in light and in dark. With `PARTS_IMAGES` set to a folder, saves both.
  static func draw(
    _ name: String, width: CGFloat = 390, height: CGFloat = 760, growth: CGFloat? = nil,
    before: () async throws -> Void = {}, @ViewBuilder _ view: () -> some View
  ) async throws {
    let view = view()
    for scheme in [ColorScheme.light, .dark] {
      try await before()
      let screen = Screen(width: width, height: height, growth: growth, scheme: scheme) {
        view.frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(Color(nsColor: .windowBackgroundColor))
      }
      defer { screen.close() }
      // The entrance and the first measures take a few frames.
      try await Task.sleep(for: .milliseconds(450))
      var image = try screen.picture()
      // A busy Mac takes longer.
      let end = ContinuousClock.now + .seconds(5)
      while let drawn = image.cgImage, !Snapshot.hasInk(drawn), ContinuousClock.now < end {
        try await Task.sleep(for: .milliseconds(300))
        image = try screen.picture()
      }
      #expect(Snapshot.hasInk(try #require(image.cgImage)), "\(name) is blank")
      guard let folder = ProcessInfo.processInfo.environment["PARTS_IMAGES"] else { continue }
      try image.representation(using: .png, properties: [:])?.write(
        to: URL(filePath: folder).appending(
          path: "\(name)-\(scheme == .dark ? "dark" : "light").png"))
    }
  }
}
