import Foundation
import Testing
import TheoremWire

@testable import Theorem

/// The Swift client over its real networking, against a real Theorem host on this machine. In each
/// case it must come to what the web client came to, at every step.
@Suite(
  .serialized,
  .enabled(if: RealServer.isHere, "needs Deno, and tests/real-server from the Theorem repo"))
struct RealServerTests {
  @Test func theWebClientDoesWhatTheCasesSay() async throws {
    let server = try await RealServer.shared.value
    #expect(server.faults.isEmpty, "\(server.faults.joined(separator: "\n"))")
    #expect(Set(server.web.keys) == Set(try RealServer.cases().map(\.name)))
  }

  @Test(arguments: try RealServer.cases())
  @MainActor func comesToWhatTheWebClientDoes(_ test: RealCase) async throws {
    let server = try await RealServer.shared.value
    let web = try #require(server.web[test.name])
    let swift = try await RealPlayer(test, server.url).play()
    #expect(swift["states"]?.array?.count == test.steps.count)
    let problems = Alike.of(swift).differences(from: Alike.of(web), "")
    #expect(problems.isEmpty, "\(problems.joined(separator: "\n"))")
  }
}

/// What a client came to, in words that two runs share.
private enum Alike {
  static func of(_ played: JSONValue) -> JSONValue {
    var fields = plain(played).object ?? [:]
    fields["device"] = byPart(fields["device"]?.array ?? [])
    var names = Names()
    return names.replace(in: .object(fields)).withoutNulls
  }

  /// Both sides in the same words, as `ChatScenarioTests` and `LiveScenarioTests` have them.
  private static func plain(_ value: JSONValue) -> JSONValue {
    value.mapObjects { fields in
      var rest = fields
      for key in ["errorStack", "videoPreview"] { rest[key] = nil }
      // The words for a broken connection are the system's own, and not for people to read. Where a
      // reply breaks between two pieces, the system reports none and the client itself finds it.
      if fields["errorKind"] == "network" { rest["errorInternal"] = "the connection broke" }
      if fields["$theorem"] == "file" {
        return .object(fields.filter { ["name", "type", "size"].contains($0.key) })
      }
      if fields["operationId"] != nil { rest["grantId"] = nil }
      if fields["callId"] != nil, var state = fields["state"]?.object, state["phase"] != nil {
        state["operationId"] = nil
        rest["state"] = .object(state)
      }
      return rest == fields ? nil : plain(.object(rest))
    }
  }

  /// The device's log by part: only the order within a part is sure.
  private static func byPart(_ log: [JSONValue]) -> JSONValue {
    .object(
      JSONObject(
        Dictionary(grouping: log) { $0["microphone"] == nil ? "output" : "microphone" }
          .mapValues { .array($0) }))
  }

  /// Each id becomes its place in the order in which ids are met, so one that stays the same from a
  /// step to the next must do so on both sides. Each time becomes the word for one.
  private struct Names {
    private var met: [String: String] = [:]
    private static let times: Set = [
      "at", "startedAt", "endedAt", "connectedAt", "workedMs", "elapsedMs",
    ]

    mutating func replace(in value: JSONValue) -> JSONValue {
      switch value {
      case .object(let fields):
        var named = JSONObject()
        for key in fields.keys.sorted() {
          guard let item = fields[key] else { continue }
          if Self.times.contains(key), item.number != nil {
            named[key] = "a time"
          } else if key == "callId", let id = item.string {
            named[key] = .string(name(id))
          } else {
            named[key] = replace(in: item)
          }
        }
        return .object(named)
      case .array(let items): return .array(items.map { replace(in: $0) })
      case .string(let text):
        // A reply's block keeps the id it streamed with, or has the host's if the read of the
        // conversation came before it was drawn. That hangs on time, on the web too.
        // A caption's id starts with the time at which its turn began.
        let text = text.replacing(/^turn-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-/, with: "turn-")
          .replacing(/^\d{13}-/, with: "time-")
        let ids = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|00-[0-9a-f]{32}-[0-9a-f]{16}-01/
        return .string(text.replacing(ids) { name(String($0.output.0)) })
      default: return value
      }
    }

    private mutating func name(_ id: String) -> String {
      let name = met[id] ?? "id \(met.count)"
      met[id] = name
      return name
    }
  }
}
