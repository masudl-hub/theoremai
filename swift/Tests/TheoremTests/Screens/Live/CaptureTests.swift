import SwiftUI
import Testing
import os

@testable import Theorem
@testable import TheoremUI

/// A host whose session with the other device stands where the test says.
private final class FakeCapture: AnotherDeviceCaptureHost {
  let session: OSAllocatedUnfairLock<Client.AnotherDeviceSession>
  let refusesUntil: Double?
  let fails: Bool
  let log = Heard<String>()

  init(
    _ session: Client.AnotherDeviceSession = .waiting, refusesUntil: Double? = nil,
    fails: Bool = false
  ) {
    self.fails = fails
    self.session = .init(initialState: session)
    self.refusesUntil = refusesUntil
  }

  func start() async throws -> AnotherDeviceStart {
    log.add("start")
    if fails { throw URLError(.cannotConnectToHost) }
    let now = Date.now.timeIntervalSince1970 * 1000
    if let refusesUntil {
      return .refused(
        Client.AnotherDeviceStartRefused(refused: "too_many", retryAt: now + refusesUntil))
    }
    return .started(
      Client.AnotherDeviceSessionStart(
        id: "one", address: "https://app.test/capture#0123456789abcdef0123456789abcdef",
        expiresAt: now + 300_000))
  }
  func read(_ id: String) async throws -> Client.AnotherDeviceSession { session.withLock { $0 } }
  func answer(_ id: String, connect: Bool) async throws { log.add("connect \(connect)") }
  func take(_ id: String, shot: String) async throws -> ClientFile {
    log.add("take \(shot)")
    // Nothing here holds the file after this, as in a host that only downloads it.
    return ClientFile(data: Data([1]), name: "\(shot).jpg", type: "image/jpeg")
  }
  func end(_ id: String) { log.add("end") }
}

@MainActor @Suite(.serialized) struct CaptureTests {
  private func made(
    _ host: FakeCapture, onFile: @escaping @MainActor @Sendable (ClientFile) -> Void = { _ in }
  )
    throws -> AnotherDeviceCaptureSession
  {
    AnotherDeviceCaptureSession(try LiveWorld().call.connection, host: host, onFile: onFile)
  }

  @Test func theCodeShowsAndCancelEnds() async throws {
    let host = FakeCapture()
    let session = try made(host)
    let closed = Heard<String>()
    let screen = Screen(height: 560) {
      AnotherDeviceCaptureSheet(session) { closed.add("closed") }
    }
    defer { screen.close() }
    try await until("the code") { screen.said.contains(words(.captureCode)) }
    #expect(!screen.has(words(.captureConnect)))
    try screen.press(words(.captureCancel))
    #expect(closed.all == ["closed"])
    #expect(session.view == nil)
    try await until("the end") { host.log.all.contains("end") }
  }

  @Test func theAskIsAnswered() async throws {
    let host = FakeCapture(
      .asking(Client.AnotherDeviceSessionAsking(device: "Pixel 9 of a person")))
    let session = try made(host)
    session.start()
    let screen = Screen(height: 560) { AnotherDeviceCaptureSheet(session) {} }
    defer { screen.close() }
    try await screen.waits(for: words(.captureConnect))
    #expect(screen.has(words(.captureDecline)))
    #expect(!screen.has(words(.captureCancel)))
    try screen.press(words(.captureConnect))
    try await until("the yes") { host.log.all.contains("connect true") }
  }

  @Test func aConnectedDeviceOutlivesTheSheet() async throws {
    let host = FakeCapture(
      .connected(Client.AnotherDeviceSessionConnected(device: "Pixel 9", shots: ["a", "b"])))
    let files = Heard<String>()
    let session = try made(host) { files.add($0.name) }
    session.start()
    let closed = Heard<String>()
    let screen = Screen(height: 560) {
      AnotherDeviceCaptureSheet(session) { closed.add("closed") }
    }
    try await screen.waits(for: words(.captureDone))
    try await until("the files") { files.all.count == 2 }
    try await Screen.draw("capture-connected", height: 560) {
      AnotherDeviceCaptureSheet(session) {}
    }
    try screen.press(words(.captureDone))
    #expect(closed.all == ["closed"])
    screen.close()
    #expect(session.isConnected)
    let again = Screen(height: 560) { AnotherDeviceCaptureSheet(session) {} }
    defer { again.close() }
    try await again.waits(for: words(.captureEnd))
    #expect(host.log.all.filter { $0 == "start" }.count == 1)
    try again.press(words(.captureEnd))
    #expect(session.view == nil)
  }

  @Test func anEndedOneGivesANewCode() async throws {
    let host = FakeCapture()
    let session = try made(host)
    let screen = Screen(height: 560) { AnotherDeviceCaptureSheet(session) {} }
    defer { screen.close() }
    try await until("the code") { screen.said.contains(words(.captureCode)) }
    host.session.withLock {
      $0 = .ended(Client.AnotherDeviceSessionEnded(reason: .expired, shots: []))
    }
    try await screen.waits(for: words(.captureNewCode))
    #expect(!screen.said.contains(words(.captureCode)))
    host.session.withLock { $0 = .waiting }
    try screen.press(words(.captureNewCode))
    try await until("the code") { screen.said.contains(words(.captureCode)) }
    #expect(host.log.all.filter { $0 == "start" }.count == 2)
  }

  /// Each picture has its own session, which ends as its sheet closes.
  @Test func eachPhaseIsDrawn() async throws {
    let phases: [(String, FakeCapture, @MainActor (Client.AnotherDeviceCaptureView?) -> Bool)] = [
      ("code", FakeCapture(), { if case .showing = $0 { true } else { false } }),
      (
        "asking", FakeCapture(.asking(.init(device: "Pixel 9"))),
        { if case .asking = $0 { true } else { false } }
      ),
      (
        "ended", FakeCapture(.ended(.init(reason: .expired, shots: []))),
        { if case .ended = $0 { true } else { false } }
      ),
      ("failed", FakeCapture(fails: true), { if case .failed = $0 { true } else { false } }),
    ]
    for (name, host, isThere) in phases {
      for growth in [nil, 2.0] as [CGFloat?] {
        let session = try made(host)
        session.start()
        try await until(name) { isThere(session.view) }
        try await Screen.draw(
          "capture-\(name)\(growth == nil ? "" : "-large")", height: growth == nil ? 600 : 720,
          growth: growth,
          before: {
            guard !isThere(session.view) else { return }
            session.start()
            try await until(name) { isThere(session.view) }
          }
        ) {
          AnotherDeviceCaptureSheet(session) {
          } mark: {
            IconView(.camera, size: 32)
          }
        }
      }
    }
  }

  @Test func aRefusalOnlyCloses() async throws {
    let session = try made(FakeCapture(refusesUntil: 120_000))
    let screen = Screen(height: 560) { AnotherDeviceCaptureSheet(session) {} }
    defer { screen.close() }
    try await until("the refusal") {
      if case .refused = session.view { true } else { false }
    }
    #expect(!screen.has(words(.captureNewCode)) && !screen.has(words(.captureCancel)))
    try await Screen.draw("capture-refused", height: 560, growth: 2) {
      AnotherDeviceCaptureSheet(session) {}
    }
  }
}
