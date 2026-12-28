import Foundation
import Testing
import TheoremWire

@testable import Theorem

/// Traces for the inspector's tests, made from the one that the studio ships.
enum TraceFixtures {
  static let trace = "116311c5d01f463a33bdee5d8b6ff197"
  static let research = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "../../../../../studio/cookbooks/fixtures/research.trace.json")
    .standardizedFileURL

  static func records() throws -> [Wire.TraceRecord] { try read([try record()]) }

  /// The trace `turns` times over, each a turn of its own that starts a minute after the last.
  static func conversation(_ turns: Int) throws -> [Wire.TraceRecord] {
    let record = try record()
    return try read(
      (0..<turns).map { turn in
        changed(record) { span in
          span["traceId"] = .string(String(format: "%032x", turn + 1))
          for key in ["startTimeUnixNano", "endTimeUnixNano"] {
            span[key] = later(span[key], by: turn)
          }
          span["events"] = .array(
            (span["events"]?.array ?? []).map { event in
              var event = event.object ?? [:]
              event["timeUnixNano"] = later(event["timeUnixNano"], by: turn)
              return .object(event)
            })
        }
      })
  }

  /// One turn of `count` spans: the turn, then model and tool calls one after another.
  static func long(_ count: Int) throws -> [Wire.TraceRecord] {
    var record = try record()
    let spans = record["spans"]?.array ?? []
    let root = try #require(spans.first)
    let start = 1_792_999_806_131_067_292
    record["spans"] = .array(
      [root]
        + (1..<count).map { at in
          var span = spans[1 + at % (spans.count - 1)].object ?? [:]
          span["spanId"] = .string(String(format: "%016x", at))
          span["parentSpanId"] = root["spanId"]
          span["startTimeUnixNano"] = .string(String(start + at * 60_000_000))
          span["endTimeUnixNano"] = .string(String(start + at * 60_000_000 + 50_000_000))
          return .object(span)
        })
    return try read([record])
  }

  /// The trace with each of its spans changed.
  static func changed(
    _ record: JSONObject, _ change: (inout JSONObject) -> Void
  ) -> JSONObject {
    var record = record
    record["spans"] = .array(
      (record["spans"]?.array ?? []).map { span in
        var span = span.object ?? [:]
        change(&span)
        return .object(span)
      })
    return record
  }

  static func record() throws -> JSONObject {
    let all = try JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: research))
    return try #require(all[0]?.object)
  }

  static func read(_ records: [JSONObject]) throws -> [Wire.TraceRecord] {
    try JSONDecoder().decode([Wire.TraceRecord].self, from: JSONEncoder().encode(records))
  }

  private static func later(_ time: JSONValue?, by turns: Int) -> JSONValue? {
    time?.string.flatMap(Int.init).map { .string(String($0 + turns * 60_000_000_000)) }
  }
}
