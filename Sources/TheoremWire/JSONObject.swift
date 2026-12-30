/// The fields of a JSON object, in the order in which they were written. A model reads its input in
/// that order and a form shows it, so it is kept on the way in and on the way out.
///
/// It reads like a dictionary. Two objects with the same fields are equal in any order.
public struct JSONObject: Hashable, Sendable {
  public typealias Element = (key: String, value: JSONValue)

  public private(set) var keys: [String]
  private var fields: [String: JSONValue]

  public init() { (keys, fields) = ([], [:]) }

  /// Of two fields with one key, the last one counts, in the place of the first.
  public init(_ fields: some Sequence<(String, JSONValue)>) {
    self.init()
    for (key, value) in fields { self[key] = value }
  }

  /// A dictionary has no order, so its fields come by name.
  public init(_ fields: [String: JSONValue]) {
    (keys, self.fields) = (fields.keys.sorted(), fields)
  }

  public var dictionary: [String: JSONValue] { fields }
  public var values: [JSONValue] { map(\.value) }

  /// The field `key`. A new one goes to the end, and nil takes one away.
  public subscript(key: String) -> JSONValue? {
    get { fields[key] }
    set {
      if let newValue {
        if fields.updateValue(newValue, forKey: key) == nil { keys.append(key) }
      } else if fields.removeValue(forKey: key) != nil {
        keys.removeAll { $0 == key }
      }
    }
  }

  public subscript(key: String, default value: @autoclosure () -> JSONValue) -> JSONValue {
    get { fields[key] ?? value() }
    set { self[key] = newValue }
  }

  @discardableResult public mutating func removeValue(forKey key: String) -> JSONValue? {
    defer { self[key] = nil }
    return fields[key]
  }

  public func mapValues(
    _ change: (JSONValue) throws -> JSONValue
  ) rethrows -> JSONObject {
    var changed = self
    changed.fields = try fields.mapValues(change)
    return changed
  }

  public func filter(_ isKept: (Element) throws -> Bool) rethrows -> JSONObject {
    var kept = JSONObject()
    for field in self where try isKept(field) { kept[field.key] = field.value }
    return kept
  }

  public static func == (one: JSONObject, other: JSONObject) -> Bool {
    JSONValue.object(one) == .object(other)
  }
  public func hash(into hasher: inout Hasher) { hasher.combine(Set(keys)) }
}

extension JSONObject: RandomAccessCollection {
  public var startIndex: Int { 0 }
  public var endIndex: Int { keys.count }
  public subscript(position: Int) -> Element {
    let key = keys[position]
    return (key, fields[key] ?? .null)
  }
}

extension JSONObject: ExpressibleByDictionaryLiteral {
  public init(dictionaryLiteral fields: (String, JSONValue)...) { self.init(fields) }
}

extension JSONObject: Codable {
  public init(from decoder: any Decoder) throws {
    guard case .object(let fields) = try JSONValue(from: decoder) else {
      throw DecodingError.typeMismatch(
        JSONObject.self,
        .init(codingPath: decoder.codingPath, debugDescription: "This is no JSON object"))
    }
    self = fields
  }

  public func encode(to encoder: any Encoder) throws {
    try JSONValue.object(self).encode(to: encoder)
  }
}
