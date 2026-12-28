import Foundation
import TheoremWire

/// How a plain value reads.
enum ShownReading: Equatable {
  case none
  case boolean(Bool)
  case text(String)
  case prose(String)
  case link(String)
}

/// One field: its label, and its value or the short list it holds.
struct ShownField: Identifiable {
  enum Value {
    case reading(ShownReading)
    case node(ShapedNode)
  }
  let id: String
  let label: String
  let value: Value
}

/// A part of the data that opens: it is worked out when it does.
struct FoldedNode: Identifiable {
  let id: String
  let title: String
  var tags: [String] = []
  let value: JSONValue
  var units: JSONValue?
}

struct ShownListRow: Identifiable {
  let id: Int
  let row: Client.ListRow
  let extras: [ShownField]
}

/// One value as the shared rules draw it, with everything the view needs to say.
@MainActor struct ShapedNode {
  enum Shape {
    case json(String)
    case none
    case plain(ShownReading)
    case tokens([String])
    case list([ShownListRow])
    case table(headers: [String], rows: [[ShownReading]])
    case rows([FoldedNode])
    case fields([ShownField], sections: [FoldedNode])
    case parts([Wire.HistoryMessagePart])
  }

  let shape: Shape
  let depth: Int
  /// How many items the shape leaves to the JSON view.
  var more = 0

  init(_ raw: JSONValue, depth: Int, units: JSONValue? = nil) throws {
    let value = try Client.unpacked(raw)
    let most = Int(try Client.maxRows)
    self.depth = depth
    switch try Client.shapeOf(value, depth: Double(depth)) {
    case .none: shape = .none
    case .plain: shape = .plain(try Self.reading(value))
    case .tokens(let tokens):
      shape = .tokens(tokens.items.prefix(most).map(Self.token))
      more = tokens.items.count - most
    case .list(let list):
      shape = .list(
        try list.rows.prefix(most).enumerated().map { index, row in
          ShownListRow(
            id: index, row: row, extras: try row.extras.compactMap { try Self.field($0) })
        })
      more = list.rows.count - most
    case .table(let table):
      let labels = try table.columns.map { try Client.fieldLabel($0, units: units) }
      shape = .table(
        headers: labels.map { label in label.unit.map { "\(label.label) (\($0))" } ?? label.label },
        rows: try table.rows.prefix(most).map { row in
          try table.columns.map { try Self.reading(row[$0] ?? .null) }
        })
      more = table.rows.count - most
    case .rows(let rows):
      shape = .rows(
        try rows.items.prefix(most).enumerated().map { index, item in
          let heading = try Client.rowHeading(item)
          return FoldedNode(
            id: String(index),
            title: heading.title ?? words(.dataItem, ["index": .string(String(index + 1))]),
            tags: heading.tags, value: heading.rest ?? .null)
        })
      more = rows.items.count - most
    case .fields(let fields):
      let split = try Client.splitFields(fields.row ?? value)
      shape = .fields(
        try split.plain.compactMap { try Self.field($0, units: units, listsAt: depth + 1) },
        sections: split.sections.map {
          FoldedNode(id: $0.key, title: $0.title, value: $0.value ?? .null, units: $0.units)
        })
    case .parts(let parts):
      shape = .parts(Array(parts.parts.prefix(most)))
      more = parts.parts.count - most
    case .json, .unknown: shape = .json(try Client.json(value))
    }
  }

  private static func field(
    _ entry: [JSONValue], units: JSONValue? = nil, listsAt depth: Int? = nil
  ) throws -> ShownField? {
    guard entry.count == 2, case .string(let key) = entry[0] else { return nil }
    let said = try Client.fieldReading(key, value: entry[1], units: units)
    if let depth, case .array = try Client.unpacked(entry[1]) {
      return ShownField(
        id: key, label: said.label, value: .node(try ShapedNode(entry[1], depth: depth)))
    }
    return ShownField(
      id: key, label: said.label, value: .reading(try reading(entry[1], unit: said.unit)))
  }

  private static func reading(_ value: JSONValue, unit: String? = nil) throws -> ShownReading {
    switch try Client.plainReading(value, unit: unit) {
    case .none, .unknown: return .none
    case .boolean(let read): return .boolean(read.value)
    case .number(let read): return .text(try Client.withUnit(number(read.value), unit: read.unit))
    case .link(let read): return .link(read.href)
    case .date(let read):
      var style = Date.FormatStyle(date: .abbreviated, time: .omitted).locale(Formats.locale)
      // why: A bare date is a calendar day at midnight UTC: read elsewhere it slips a day.
      style.timeZone = .gmt
      return .text(read.date.formatted(style))
    case .dateTime(let read):
      return .text(
        read.date.formatted(
          Date.FormatStyle(date: .abbreviated, time: .shortened).locale(Formats.locale)))
    case .text(let read):
      return try Client.isProse(.string(read.text)) ? .prose(read.text) : .text(read.text)
    }
  }

  /// A number with no grouping, so that ids and years read as written.
  private static func number(_ value: Double) -> String {
    let style = FloatingPointFormatStyle<Double>.number.grouping(.never).locale(Formats.locale)
    return value == value.rounded()
      ? value.formatted(style.precision(.fractionLength(0)))
      : value.formatted(style.precision(.significantDigits(1...6)))
  }

  private static func token(_ item: JSONValue) -> String {
    switch item {
    case .null: "—"
    case .string(let text): text
    case .int(let number): String(number)
    case .double(let number):
      number == number.rounded() && abs(number) < 1e15
        ? String(Int(number)) : String(number)
    case .bool(let flag): String(flag)
    case .array, .object: ""
    }
  }
}
