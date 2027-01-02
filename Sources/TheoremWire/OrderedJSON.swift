import Foundation

/// Reads and writes JSON with the fields of each `JSONObject` in their order, which a plain
/// `JSONDecoder` and `JSONEncoder` lose. Use it where an app saves such values or gets them itself.
public enum OrderedJSON {
  /// `setUp` changes the decoder, as to give it a way to read dates.
  public static func decode<Value: Decodable>(
    _ type: Value.Type = Value.self, from data: Data, setUp: (JSONDecoder) -> Void = { _ in }
  ) throws -> Value {
    let decoder = JSONDecoder()
    setUp(decoder)
    decoder.userInfo[OrderedSource.key] = OrderedSource(data)
    return try decoder.decode(type, from: data)
  }

  /// `setUp` changes the encoder. Fields of Swift types still come in no order.
  public static func encode(
    _ value: some Encodable, setUp: (JSONEncoder) -> Void = { _ in }
  ) throws -> Data {
    let encoder = JSONEncoder()
    setUp(encoder)
    let places = OrderedPlaces()
    encoder.userInfo[OrderedPlaces.key] = places
    return places.filled(try encoder.encode(value))
  }
}

/// The JSON that a decoder reads, read once more with its order when a `JSONValue` first asks.
/// One decoder uses it, on one thread.
final class OrderedSource: @unchecked Sendable {
  static let key = CodingUserInfoKey(rawValue: "theorem.source")!
  private let data: Data
  private var read: Result<JSONValue, any Error>?

  init(_ data: Data) { self.data = data }

  func value(at path: [any CodingKey]) throws -> JSONValue? {
    let whole = read ?? Result { try OrderedReader.read(data) }
    read = whole
    var value = try whole.get()
    for key in path {
      let next: JSONValue?
      switch value {
      case .array: next = key.intValue.flatMap { value[$0] }
      default: next = value[key.stringValue]
      }
      guard let next else { return nil }
      value = next
    }
    return value
  }
}

/// Holds the places of values in JSON that is being written. An encoder orders fields as it likes,
/// so a string stands in for each value until the rest is there. One encoder uses it, on one thread.
final class OrderedPlaces: @unchecked Sendable {
  static let key = CodingUserInfoKey(rawValue: "theorem.places")!
  /// Long and new each time, so that no text of a person holds it.
  private let name = "theorem-\(UUID().uuidString)-"
  private var values: [JSONValue] = []

  func place(for value: JSONValue) -> String {
    values.append(value)
    return "\(name)\(values.count - 1)-"
  }

  func filled(_ data: Data) -> Data {
    guard !values.isEmpty else { return data }
    let mark = Data("\"\(name)".utf8)
    let end = Data("-\"".utf8)
    var filled = Data(capacity: data.count * 2)
    var from = data.startIndex
    while let start = data.range(of: mark, in: from..<data.endIndex),
      let stop = data.range(of: end, in: start.upperBound..<data.endIndex),
      let place = Int(String(decoding: data[start.upperBound..<stop.lowerBound], as: UTF8.self))
    {
      filled.append(data[from..<start.lowerBound])
      var text: [UInt8] = []
      OrderedWriter.write(values[place], to: &text)
      filled.append(contentsOf: text)
      from = stop.upperBound
    }
    filled.append(data[from...])
    return filled
  }
}

enum OrderedWriter {
  /// A list or an object that is half written.
  private struct Level {
    let items: [JSONValue]
    let fields: JSONObject?
    var at = 0
    var count: Int { fields?.count ?? items.count }
  }

  /// Keeps its own list of levels and does not call itself, as `OrderedReader`.
  static func write(_ value: JSONValue, to text: inout [UInt8]) {
    var levels: [Level] = []
    start(value, &levels, &text)
    while let last = levels.indices.last {
      let level = levels[last]
      guard level.at < level.count else {
        text.append(level.fields == nil ? UInt8(ascii: "]") : UInt8(ascii: "}"))
        levels.removeLast()
        continue
      }
      if level.at > 0 { text.append(UInt8(ascii: ",")) }
      levels[last].at += 1
      if let field = level.fields?[level.at] {
        write(field.key, to: &text)
        text.append(UInt8(ascii: ":"))
        start(field.value, &levels, &text)
      } else {
        start(level.items[level.at], &levels, &text)
      }
    }
  }

  /// Writes a plain value whole, and opens a list or an object.
  private static func start(
    _ value: JSONValue, _ levels: inout [Level], _ text: inout [UInt8]
  ) {
    switch value {
    case .null: text += "null".utf8
    case .bool(let value): text += (value ? "true" : "false").utf8
    case .int(let value): text += String(value).utf8
    case .double(let value): text += "\(value)".utf8
    case .string(let value): write(value, to: &text)
    case .array(let items):
      text.append(UInt8(ascii: "["))
      levels.append(Level(items: items, fields: nil))
    case .object(let fields):
      text.append(UInt8(ascii: "{"))
      levels.append(Level(items: [], fields: fields))
    }
  }

  private static let digits = Array("0123456789abcdef".utf8)

  private static func write(_ string: String, to text: inout [UInt8]) {
    text.append(UInt8(ascii: "\""))
    for byte in string.utf8 {
      switch byte {
      case UInt8(ascii: "\""), UInt8(ascii: "\\"): text += [UInt8(ascii: "\\"), byte]
      case 0x0A: text += #"\n"#.utf8
      case 0x0D: text += #"\r"#.utf8
      case 0x09: text += #"\t"#.utf8
      case 0..<0x20:
        text += "\\u00".utf8
        text += [digits[Int(byte >> 4)], digits[Int(byte & 15)]]
      default: text.append(byte)
      }
    }
    text.append(UInt8(ascii: "\""))
  }
}

/// Reads JSON that a `JSONDecoder` already took as valid.
struct OrderedReader {
  private struct Fault: Error { let place: Int }
  /// As deep as a `JSONDecoder` goes.
  private static let deepest = 512
  private let bytes: UnsafeBufferPointer<UInt8>
  private var at = 0

  static func read(_ data: Data) throws -> JSONValue {
    try Array(data).withUnsafeBufferPointer { bytes in
      var reader = OrderedReader(bytes: bytes)
      if bytes.starts(with: [0xEF, 0xBB, 0xBF]) { reader.at = 3 }
      return try reader.value()
    }
  }

  private init(bytes: UnsafeBufferPointer<UInt8>) { self.bytes = bytes }

  private var fault: Fault { Fault(place: at) }

  /// The next byte that is no space.
  private mutating func next() throws -> UInt8 {
    while at < bytes.count {
      switch bytes[at] {
      case 0x20, 0x09, 0x0A, 0x0D: at += 1
      case let byte: return byte
      }
    }
    throw fault
  }

  private mutating func take(_ byte: Character) throws -> Bool {
    guard try next() == byte.asciiValue else { return false }
    at += 1
    return true
  }

  private mutating func skip(_ word: StaticString, as value: JSONValue) throws -> JSONValue {
    guard at + word.utf8CodeUnitCount <= bytes.count else { throw fault }
    at += word.utf8CodeUnitCount
    return value
  }

  /// A list or an object whose end is not read yet.
  private struct Level {
    /// The name of the field that comes next, for an object.
    var key: String?
    var fields = JSONObject()
    var items: [JSONValue] = []

    mutating func take(_ value: JSONValue) {
      if let key { fields[key] = value } else { items.append(value) }
    }
    var value: JSONValue { key == nil ? .array(items) : .object(fields) }
  }

  /// Keeps its own list of levels and does not call itself: the stack of a thread other than the
  /// main one is too small for JSON as deep as a decoder takes.
  private mutating func value() throws -> JSONValue {
    var levels: [Level] = []
    while true {
      var value: JSONValue
      switch try next() {
      case UInt8(ascii: "{"):
        try open(levels.count)
        if try !take("}") {
          levels.append(Level(key: try key()))
          continue
        }
        value = .object(JSONObject())
      case UInt8(ascii: "["):
        try open(levels.count)
        if try !take("]") {
          levels.append(Level())
          continue
        }
        value = .array([])
      case UInt8(ascii: "\""): value = .string(try string())
      case UInt8(ascii: "t"): value = try skip("true", as: .bool(true))
      case UInt8(ascii: "f"): value = try skip("false", as: .bool(false))
      case UInt8(ascii: "n"): value = try skip("null", as: .null)
      default: value = try number()
      }
      // The value is whole, and so is each level that ends with it.
      while true {
        guard let last = levels.indices.last else { return value }
        levels[last].take(value)
        let isObject = levels[last].key != nil
        if try take(",") {
          if isObject { levels[last].key = try key() }
          break
        }
        guard try take(isObject ? "}" : "]") else { throw fault }
        value = levels.removeLast().value
      }
    }
  }

  private mutating func open(_ depth: Int) throws {
    guard depth < Self.deepest else { throw fault }
    at += 1
  }

  private mutating func key() throws -> String {
    guard try next() == UInt8(ascii: "\"") else { throw fault }
    let key = try string()
    guard try take(":") else { throw fault }
    return key
  }

  private mutating func number() throws -> JSONValue {
    let start = at
    var isWhole = true
    loop: while at < bytes.count {
      switch bytes[at] {
      case UInt8(ascii: "0")...UInt8(ascii: "9"), UInt8(ascii: "-"), UInt8(ascii: "+"): break
      case UInt8(ascii: "."), UInt8(ascii: "e"), UInt8(ascii: "E"): isWhole = false
      default: break loop
      }
      at += 1
    }
    let text = String(decoding: bytes[start..<at], as: UTF8.self)
    if isWhole, let whole = Int(text) { return .int(whole) }
    guard let number = Double(text), number.isFinite else { throw fault }
    if let whole = Int(exactly: number) { return .int(whole) }
    return .double(number)
  }

  /// Reads from the opening quote to past the closing one.
  private mutating func string() throws -> String {
    at += 1
    let start = at
    while at < bytes.count, bytes[at] != UInt8(ascii: "\""), bytes[at] != UInt8(ascii: "\\") {
      at += 1
    }
    var text = Array(bytes[start..<at])
    while at < bytes.count {
      let byte = bytes[at]
      at += 1
      if byte == UInt8(ascii: "\"") { return String(decoding: text, as: UTF8.self) }
      if byte == UInt8(ascii: "\\") { try escape(into: &text) } else { text.append(byte) }
    }
    throw fault
  }

  private mutating func escape(into text: inout [UInt8]) throws {
    guard at < bytes.count else { throw fault }
    let byte = bytes[at]
    at += 1
    switch byte {
    case UInt8(ascii: "b"): text.append(0x08)
    case UInt8(ascii: "f"): text.append(0x0C)
    case UInt8(ascii: "n"): text.append(0x0A)
    case UInt8(ascii: "r"): text.append(0x0D)
    case UInt8(ascii: "t"): text.append(0x09)
    case UInt8(ascii: "u"):
      var units = [try unit()]
      if UTF16.isLeadSurrogate(units[0]), at + 1 < bytes.count, bytes[at] == UInt8(ascii: "\\"),
        bytes[at + 1] == UInt8(ascii: "u")
      {
        at += 2
        units.append(try unit())
      }
      text += String(decoding: units, as: UTF16.self).utf8
    default: text.append(byte)
    }
  }

  private mutating func unit() throws -> UInt16 {
    guard at + 4 <= bytes.count,
      let unit = UInt16(String(decoding: bytes[at..<at + 4], as: UTF8.self), radix: 16)
    else { throw fault }
    at += 4
    return unit
  }
}
