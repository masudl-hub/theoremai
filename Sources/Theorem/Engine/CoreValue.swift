import Foundation
import TheoremWire

/// A value that came out of the core.
enum CoreValue: Equatable, Sendable {
  /// Also a function, a symbol and all else that has no JSON.
  case undefined
  /// JSON in UTF-8, in which every surrogate has its pair.
  case json(Data)
  case bytes(Data)

  func decode<Value: Decodable>(_ type: Value.Type = Value.self) throws -> Value {
    switch self {
    case .json(let data): return try CoreCoding.decode(type, from: data)
    case .undefined: return try CoreCoding.decode(type, from: Data("null".utf8))
    case .bytes(let data):
      guard let bytes = data as? Value else {
        throw CoreError(name: "TypeError", message: "The core gave bytes, not a \(type)")
      }
      return bytes
    }
  }
}

/// A value that goes into the core. The functions run on the engine's queue, in the order the core
/// calls them, and hold it up until they return.
enum CoreArgument: Sendable {
  case undefined
  /// JSON in UTF-8.
  case json(Data)
  /// Reaches the core as an `ArrayBuffer`.
  case bytes(Data)
  /// A function that answers at once. What it throws is thrown in the core.
  case function(@Sendable ([CoreValue]) throws -> CoreArgument)
  /// A function that gives the core a promise. Its task is cancelled when the engine shuts down.
  case asyncFunction(@Sendable ([CoreValue]) async throws -> CoreArgument)

  static func value(_ value: some Encodable) throws -> CoreArgument {
    .json(try CoreCoding.encode(value))
  }

  /// A function that only listens.
  static func listener(_ hear: @escaping @Sendable ([CoreValue]) -> Void) -> CoreArgument {
    .function { values in
      hear(values)
      return .undefined
    }
  }
}

/// What the core threw, or why it could not be asked.
struct CoreError: Error, Equatable, Sendable, LocalizedError {
  var name: String
  var message: String
  var stack = ""
  /// The error's own fields as a JSON object, such as the `kind` of a `TheoremError`.
  var fields: Data?

  var errorDescription: String? { message }

  /// The engine was shut down, before the call or while it waited.
  static let shutDown = CoreError(name: "AbortError", message: "The client core was shut down")
  var isShutDown: Bool { self == .shutDown }
}

/// JSON as the core writes it: a date is what `Date.toISOString` gives.
enum CoreCoding {
  static func decode<Value: Decodable>(
    _ type: Value.Type = Value.self, from data: Data
  ) throws -> Value {
    try OrderedJSON.decode(type, from: data) { decoder in
      decoder.dateDecodingStrategy = .custom { decoder in
        let value = try decoder.singleValueContainer()
        let text = try value.decode(String.self)
        guard let date = date(text) else {
          throw DecodingError.dataCorruptedError(
            in: value, debugDescription: "\(text) is no ISO 8601 date")
        }
        return date
      }
    }
  }

  static func encode(_ value: some Encodable) throws -> Data {
    try OrderedJSON.encode(value) { encoder in
      encoder.dateEncodingStrategy = .custom { date, encoder in
        var value = encoder.singleValueContainer()
        try value.encode(text(date))
      }
    }
  }

  private static let withFraction = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
  private static let withoutFraction = Date.ISO8601FormatStyle()

  static func date(_ text: String) -> Date? {
    (try? withFraction.parse(text)) ?? (try? withoutFraction.parse(text))
  }

  static func text(_ date: Date) -> String {
    // why: The style cuts the fraction off, and most milliseconds have no exact Double.
    let ms = (date.timeIntervalSince1970 * 1000).rounded()
    return withFraction.format(Date(timeIntervalSince1970: (ms + 0.25) / 1000))
  }
}
