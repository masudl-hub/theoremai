/// Any JSON value: what a tool takes and returns, and what an app does not know yet.
public enum JSONValue: Codable, Hashable, Sendable {
  case null
  case bool(Bool)
  case int(Int)
  case double(Double)
  case string(String)
  case array([JSONValue])
  case object([String: JSONValue])

  public init(from decoder: any Decoder) throws {
    let value = try decoder.singleValueContainer()
    if value.decodeNil() {
      self = .null
    } else if let read = try? value.decode(Bool.self) {
      self = .bool(read)
    } else if let read = try? value.decode(Int.self) {
      self = .int(read)
    } else if let read = try? value.decode(Double.self) {
      self = .double(read)
    } else if let read = try? value.decode(String.self) {
      self = .string(read)
    } else if let read = try? value.decode([JSONValue].self) {
      self = .array(read)
    } else {
      self = .object(try value.decode([String: JSONValue].self))
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var value = encoder.singleValueContainer()
    switch self {
    case .null: try value.encodeNil()
    case .bool(let read): try value.encode(read)
    case .int(let read): try value.encode(read)
    case .double(let read): try value.encode(read)
    case .string(let read): try value.encode(read)
    case .array(let read): try value.encode(read)
    case .object(let read): try value.encode(read)
    }
  }
}
