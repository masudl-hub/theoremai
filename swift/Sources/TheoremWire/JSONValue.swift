/// Any JSON value: what a tool takes and returns, and what an app does not know yet.
public enum JSONValue: Codable, Hashable, Sendable {
  case null
  case bool(Bool)
  case int(Int)
  case double(Double)
  case string(String)
  case array([JSONValue])
  case object(JSONObject)

  /// `OrderedJSON` keeps the order of the fields. Any other decoder gives them by name.
  public init(from decoder: any Decoder) throws {
    if let source = decoder.userInfo[OrderedSource.key] as? OrderedSource,
      let read = try source.value(at: decoder.codingPath)
    {
      self = read
      return
    }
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
      self = .object(JSONObject(try value.decode([String: JSONValue].self)))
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
    case .array, .object:
      if let places = encoder.userInfo[OrderedPlaces.key] as? OrderedPlaces {
        try value.encode(places.place(for: self))
      } else if case .object(let read) = self {
        try value.encode(read.dictionary)
      } else {
        try value.encode(array)
      }
    }
  }
}

// Neither calls itself for what a value holds: the stack of a thread other than the main one is too
// small for JSON as deep as a decoder takes.
extension JSONValue {
  public static func == (one: JSONValue, other: JSONValue) -> Bool {
    var pairs = [(one, other)]
    while let pair = pairs.popLast() {
      switch pair {
      case (.null, .null): continue
      case (.bool(let one), .bool(let other)): guard one == other else { return false }
      case (.int(let one), .int(let other)): guard one == other else { return false }
      case (.double(let one), .double(let other)): guard one == other else { return false }
      case (.string(let one), .string(let other)): guard one == other else { return false }
      case (.array(let one), .array(let other)):
        guard one.count == other.count else { return false }
        pairs.append(contentsOf: zip(one, other))
      case (.object(let one), .object(let other)):
        guard one.count == other.count else { return false }
        for field in one {
          guard let match = other[field.key] else { return false }
          pairs.append((field.value, match))
        }
      default: return false
      }
    }
    return true
  }

  /// A list or an object counts by its size and its names, not by all that it holds.
  public func hash(into hasher: inout Hasher) {
    switch self {
    case .null: hasher.combine(0)
    case .bool(let value): hasher.combine(value)
    case .int(let value): hasher.combine(value)
    case .double(let value): hasher.combine(value)
    case .string(let value): hasher.combine(value)
    case .array(let items): hasher.combine(items.count)
    case .object(let fields): fields.hash(into: &hasher)
    }
  }
}

// A nil literal is left out on purpose: `isThere ? value : nil` would then read as `.null`.
extension JSONValue: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral,
  ExpressibleByFloatLiteral, ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral,
  ExpressibleByDictionaryLiteral
{
  public init(stringLiteral value: String) { self = .string(value) }
  public init(integerLiteral value: Int) { self = .int(value) }
  public init(floatLiteral value: Double) { self = .double(value) }
  public init(booleanLiteral value: Bool) { self = .bool(value) }
  public init(arrayLiteral values: JSONValue...) { self = .array(values) }
  public init(dictionaryLiteral fields: (String, JSONValue)...) {
    self = .object(JSONObject(fields))
  }
}

extension JSONValue {
  /// The field `key` of an object. Nil for any other value.
  public subscript(key: String) -> JSONValue? {
    if case .object(let fields) = self { fields[key] } else { nil }
  }

  /// The item at `index` of an array. Nil for any other value.
  public subscript(index: Int) -> JSONValue? {
    if case .array(let items) = self, items.indices.contains(index) { items[index] } else { nil }
  }

  public var string: String? { if case .string(let value) = self { value } else { nil } }
  public var bool: Bool? { if case .bool(let value) = self { value } else { nil } }
  public var number: Double? {
    switch self {
    case .int(let value): Double(value)
    case .double(let value): value
    default: nil
    }
  }
  public var array: [JSONValue]? { if case .array(let value) = self { value } else { nil } }
  public var object: JSONObject? { if case .object(let value) = self { value } else { nil } }
}
