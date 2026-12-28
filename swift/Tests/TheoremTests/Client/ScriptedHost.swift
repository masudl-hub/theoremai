import Foundation
import TheoremWire
import Testing

@testable import Theorem

/// The interfaces that the shared scenarios describe.
enum Fixtures {
  static let scenarios = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "../../../scenarios").standardizedFileURL

  static func interface(_ name: String) throws -> String {
    let all = try JSONDecoder().decode(
      [String: JSONValue].self,
      from: Data(contentsOf: scenarios.appending(path: "interfaces.json")))
    let one = try #require(all[name])
    return String(decoding: try JSONEncoder().encode(one), as: UTF8.self)
  }
}

/// A host on this machine that describes one profile and answers the rest as the test says.
@MainActor func host(
  _ interface: String, reports: Heard<String> = Heard(),
  _ answer: @escaping @Sendable (Peer, Peer.Head, String) async throws -> Void
) async throws -> (LocalServer, HostConnection) {
  let described = try Fixtures.interface(interface)
  let server = try await LocalServer { peer in
    let head = try await peer.head()
    let body = String(decoding: try await peer.body(head), as: UTF8.self)
    if head.path == "/api/theorem" {
      try await peer.reply("200 OK", ["Content-Type: application/json"], #"{"interface":\#(described)}"#)
    } else {
      try await answer(peer, head, body)
    }
  }
  let connection = HostConnection(
    baseURL: try #require(URL(string: server.url())),
    report: { report in
      if case .uncaught(let text) = report { reports.add(text) }
    }, headers: { ["authorization": "Bearer t"] })
  return (server, connection)
}

/// Waits until the main actor's state reads as asked.
@MainActor func until(
  _ what: String, _ limit: Duration = .seconds(10), _ isTrue: () -> Bool
) async throws {
  let end = ContinuousClock.now + limit
  while !isTrue() {
    guard ContinuousClock.now < end else { throw Late(what: what) }
    try await Task.sleep(for: .milliseconds(2))
  }
}
