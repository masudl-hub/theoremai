import Foundation

/// What the core says changed in a state, as `swift/core/controllers/emitter.ts` tells it.
protocol StoreChange: Decodable, Sendable {
  /// Why a field could not be read. The field keeps what it had.
  var faults: [any Error] { get }
}

/// A new value for one field.
struct FieldChange<Value: Decodable & Sendable>: Decodable, Sendable {
  private enum Key: String, CodingKey { case value = "v" }
  let result: Result<Value, any Error>

  /// It never throws: one field that this app cannot read must not lose the others.
  init(from decoder: any Decoder) {
    result = Result {
      try decoder.container(keyedBy: Key.self).decode(Value.self, forKey: .value)
    }
  }

  var fault: (any Error)? { if case .failure(let error) = result { error } else { nil } }

  func apply(to field: inout Value) {
    if case .success(let value) = result { field = value }
  }
}

/// A new list, or new items in place of some.
struct ListChange<Item: Decodable & Sendable>: Decodable, Sendable {
  private enum Key: String, CodingKey {
    case value = "v"
    case from, to, items
  }
  private struct Splice: Sendable {
    /// Nil for the whole list.
    var range: (from: Int, to: Int)?
    var items: [Item]
  }
  private let result: Result<Splice, any Error>

  init(from decoder: any Decoder) {
    result = Result {
      let fields = try decoder.container(keyedBy: Key.self)
      if fields.contains(.value) {
        return Splice(items: try fields.decode([Item].self, forKey: .value))
      }
      let range = (
        from: try fields.decode(Int.self, forKey: .from), to: try fields.decode(Int.self, forKey: .to)
      )
      return Splice(range: range, items: try fields.decode([Item].self, forKey: .items))
    }
  }

  var fault: (any Error)? { if case .failure(let error) = result { error } else { nil } }

  func apply(to list: inout [Item]) {
    guard case .success(let splice) = result else { return }
    guard let range = splice.range else {
      list = splice.items
      return
    }
    // why: After a change that could not be read, the list may be shorter than the core's.
    let from = min(max(range.from, 0), list.count)
    let to = min(max(range.to, from), list.count)
    list.replaceSubrange(from..<to, with: splice.items)
  }
}

enum StoreStart {
  /// What a field holds before the core says anything. The JSON is generated with the field.
  static func read<Value: Decodable>(_ json: String) -> Value {
    do {
      return try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    } catch {
      preconditionFailure("\(json) is no \(Value.self): \(error)")
    }
  }
}
