import Foundation
import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

/// A host for the three consoles. It describes one profile and answers each call as a test says.
@MainActor final class ConsoleWorld {
  let connection: HostConnection
  let sent = Heard<String>()
  let reports = Heard<String>()
  private let server: LocalServer

  /// - Parameters:
  ///   - described: the profile's interface, or nil for a host that cannot describe it.
  ///   - answer: gives the status and the body for a call to `path` with `body`. It can wait.
  init(
    _ described: String?,
    _ answer: @escaping @Sendable (_ path: String, _ body: String) async -> (String, String) = {
      _, _ in ("200 OK", "{}")
    }
  ) async throws {
    let sent = sent
    server = try await LocalServer { peer in
      let head = try await peer.head()
      let body = String(decoding: try await peer.body(head), as: UTF8.self)
      let json = ["Content-Type: application/json"]
      if head.method == "GET" {
        guard let described else {
          return try await peer.reply("500 Error", json, #"{"error":"No such profile."}"#)
        }
        return try await peer.reply("200 OK", json, #"{"interface":\#(described)}"#)
      }
      sent.add(body)
      let (status, reply) = await answer(head.path, body)
      let type = reply.hasSuffix("\n") ? "application/x-ndjson" : "application/json"
      try await peer.reply(status, ["Content-Type: \(type)"], reply)
    }
    let reports = reports
    connection = HostConnection(
      baseURL: try #require(URL(string: server.url())),
      headers: { [:] }, report: { if case .uncaught(let text) = $0 { reports.add(text) } })
  }

  var bodies: [JSONValue] { sent.all.compactMap { JSONValue(json: $0) } }
}

/// Holds an answer until a test lets it go.
actor Latch {
  private var isOpen = false
  private var waiting: [CheckedContinuation<Void, Never>] = []
  func wait() async {
    if !isOpen { await withCheckedContinuation { waiting.append($0) } }
  }
  func open() {
    isOpen = true
    waiting.forEach { $0.resume() }
    waiting = []
  }
}

let longWord = String(repeating: "Donaudampfschifffahrtsgesellschaft", count: 4)

/// The four pictures that each state needs: a phone, large text, and a wide window.
@MainActor func drawConsole(
  _ name: String, height: CGFloat = 1_400, isWide: Bool = true, @ViewBuilder _ view: () -> some View
) async throws {
  // The picture is of the finished screen, not of its entrance.
  let view = view().environment(\.drawsStill, true)
  try await Screen.draw(name, height: height) { view }
  try await Screen.draw("\(name)-large", height: height * 1.6, growth: 1.9) { view }
  if isWide { try await Screen.draw("\(name)-wide", width: 1_100, height: 900) { view } }
}

/// Draws the stage as it stands, because a new view would start with no search in it.
@MainActor func drawStage(_ name: String, stage: Stage) async throws {
  guard let folder = ProcessInfo.processInfo.environment["PARTS_IMAGES"] else { return }
  for scheme in [NSAppearance.Name.aqua, .darkAqua] {
    stage.window.appearance = NSAppearance(named: scheme)
    // The view's own tasks and its motion go on only while this one waits.
    try await Task.sleep(for: .seconds(2))
    stage.settle(0.1)
    let image = try #require(stage.host.bitmapImageRepForCachingDisplay(in: stage.host.bounds))
    stage.host.cacheDisplay(in: stage.host.bounds, to: image)
    try image.representation(using: .png, properties: [:])?.write(
      to: URL(filePath: folder)
        .appending(path: "\(name)-\(scheme == .aqua ? "light" : "dark").png"))
  }
}
