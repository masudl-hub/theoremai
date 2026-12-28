import Foundation
import TheoremWire

@testable import Theorem

/// The shared scenarios, which the web client plays too, with what it did at each step.
enum ScenarioFiles {
  struct Scenario: Sendable, CustomStringConvertible {
    let file: String
    let name: String
    let fields: JSONValue
    /// What the web client did, first before the steps and then at each of them.
    let trace: [JSONValue]
    var description: String { "\(file): \(name)" }
    var steps: [JSONValue] { fields["steps"]?.array ?? [] }
    /// Every call of the scenario, also those made together.
    var calls: [JSONValue] {
      steps.flatMap { [$0] + ($0["together"]?.array ?? []) }.filter { $0["do"] != nil }
    }
  }

  static func read(_ folder: String) throws -> [Scenario] {
    let files = try FileManager.default.contentsOfDirectory(
      at: Fixtures.scenarios.appending(path: folder), includingPropertiesForKeys: nil)
    return try files.filter { $0.pathExtension == "json" }
      .sorted { $0.lastPathComponent < $1.lastPathComponent }
      .flatMap { url in
        let built = Fixtures.scenarios.appending(path: "built/\(folder)/\(url.lastPathComponent)")
        let list = try JSONDecoder().decode([JSONValue].self, from: Data(contentsOf: url))
        let traces = try JSONDecoder().decode(
          [String: [JSONValue]].self, from: Data(contentsOf: built))
        return list.map { one in
          let name = one["name"]?.string ?? ""
          return Scenario(
            file: url.lastPathComponent, name: name, fields: one, trace: traces[name] ?? [])
        }
      }
  }

  static func interfaces() throws -> [String: JSONValue] {
    try JSONDecoder().decode(
      [String: JSONValue].self,
      from: Data(contentsOf: Fixtures.scenarios.appending(path: "interfaces.json")))
  }
}

extension JSONValue {
  static func of(_ value: some Encodable) throws -> JSONValue {
    try CoreCoding.decode(JSONValue.self, from: CoreCoding.encode(value))
  }

  func read<Value: Decodable>(_ type: Value.Type = Value.self) throws -> Value {
    try CoreCoding.decode(type, from: CoreCoding.encode(self))
  }

  /// The value at `path`, whose steps are field names and list places, `-1` being the last.
  func at(_ path: String) -> JSONValue? {
    path.split(separator: ".").reduce(Optional(self)) { value, key in
      guard let list = value?.array, let place = Int(key) else { return value?[String(key)] }
      return value?[place < 0 ? list.count + place : place]
    }
  }

  /// Without the fields that say nothing: Swift leaves out what TypeScript has as null.
  var withoutNulls: JSONValue {
    switch self {
    case .object(let fields): .object(fields.filter { $0.value != .null }.mapValues(\.withoutNulls))
    case .array(let items): .array(items.map(\.withoutNulls))
    default: self
    }
  }

  /// Changes each object that `change` has something else for.
  func mapObjects(_ change: (JSONObject) throws -> JSONValue?) rethrows -> JSONValue {
    switch self {
    case .object(let fields):
      if let changed = try change(fields) { return changed }
      return .object(try fields.mapValues { try $0.mapObjects(change) })
    case .array(let items): return .array(try items.map { try $0.mapObjects(change) })
    default: return self
    }
  }

  private var shown: String {
    let text = (try? CoreCoding.encode(self)).map { String(decoding: $0, as: UTF8.self) }
    return String((text ?? "?").prefix(300))
  }

  /// One line for each place where this is not what `want` is.
  func differences(from want: JSONValue, _ path: String) -> [String] {
    switch (self, want) {
    case (.object(let got), .object(let want)):
      return Set(got.keys).union(want.keys).sorted().flatMap { key in
        switch (got[key], want[key]) {
        case (let got?, let want?): got.differences(from: want, "\(path).\(key)")
        case (let got?, nil): ["\(path).\(key) is \(got.shown), and should not be there"]
        case (nil, let want): ["\(path).\(key) is missing; it is \(want?.shown ?? "")"]
        }
      }
    case (.array(let got), .array(let want)) where got.count == want.count:
      return zip(got, want).enumerated().flatMap { at, pair in
        pair.0.differences(from: pair.1, "\(path).\(at)")
      }
    default:
      if self == want { return [] }
      if let number, number == want.number { return [] }
      return ["\(path) is \(shown), not \(want.shown)"]
    }
  }
}

extension ScenarioFiles {
  /// All that a store publishes, as JSON.
  static func fields(of store: AnyObject) throws -> [String: JSONValue] {
    var fields: [String: JSONValue] = [:]
    for (label, value) in Mirror(reflecting: store).children {
      guard let label, label.hasPrefix("_"), !label.hasPrefix("_$"),
        let value = value as? any Encodable
      else { continue }
      fields[String(label.dropFirst())] = try .of(value)
    }
    return fields
  }
}
