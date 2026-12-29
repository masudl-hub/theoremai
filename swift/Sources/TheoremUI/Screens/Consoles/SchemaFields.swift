import SwiftUI
import Theorem
import TheoremWire

/// A JSON Schema as a form: each field has the control that its type asks for. Optional fields that
/// are empty are left out.
struct SchemaFields: View {
  let schema: JSONValue
  let value: JSONObject
  let onChange: (JSONObject) -> Void
  @State private var control = Kept<JSONValue, Client.SchemaControl>()

  var body: some View {
    let control = control(schema) { shared(.json) { try Client.schemaControl(schema) } }
    if case .branches(let choice) = control {
      BranchFields(
        label: words(.decisionShape), branches: choice.branches, isMenu: choice.isMenu,
        value: .object(value)
      ) { onChange($0?.object ?? [:]) }
    } else {
      SchemaObject(schema: schema, value: value, onChange: onChange)
    }
  }
}

/// The fields of one object, short ones side by side.
private struct SchemaObject: View {
  let schema: JSONValue
  let value: JSONObject
  let onChange: (JSONObject) -> Void
  @State private var fields = Kept<JSONValue, [Client.SchemaField]>()
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let fields = fields(schema) { shared([]) { try Client.schemaFields(schema) } }
    FieldFlow(minWidth: 200 * max(1, growth), gap: theme.space(3)) {
      ForEach(fields, id: \.key) { field in
        SchemaFieldView(field: field, value: value[field.key]) { next in
          onChange(edited(field.key, next))
        }
        .fillsRow(!field.isShort)
      }
    }
  }

  private func edited(_ key: String, _ next: JSONValue?) -> JSONObject {
    guard let next else {
      var rest = value
      rest.removeValue(forKey: key)
      return rest
    }
    return shared(value) { try Client.withField(value, key: key, value: next) }
  }
}

extension Client.SchemaField {
  /// Whether a column's width is enough for it.
  fileprivate var isShort: Bool {
    switch control {
    case .number, .switch, .date: true
    case .choice(let choice): choice.isMenu || choice.options.joined().count <= 18
    case .text(let text): !text.isLong
    case .range, .choices, .words, .rows, .group, .branches, .json, .unknown: false
    }
  }

  @MainActor fileprivate var spoken: String { FieldName.spoken(label, isRequired: isRequired) }
}

/// One field, and for a field that takes null, a switch that sends it.
private struct SchemaFieldView: View {
  let field: Client.SchemaField
  let value: JSONValue?
  let onChange: (JSONValue?) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if field.isNullable == true {
      if value == .null {
        FieldGroup(label: field.label, isRequired: field.isRequired, isSetIn: false) { sendsNull }
      } else {
        VStack(alignment: .leading, spacing: theme.space(1)) {
          SchemaInput(field: field, value: value, onChange: onChange)
          sendsNull
        }
      }
    } else {
      SchemaInput(field: field, value: value, onChange: onChange)
    }
  }

  private var sendsNull: some View {
    SwitchField(label: words(.decisionSendNull), isOn: value == .null) {
      onChange($0 ? .null : nil)
    }
  }
}

private struct SchemaInput: View {
  let field: Client.SchemaField
  let value: JSONValue?
  let onChange: (JSONValue?) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch field.control {
    case .rows(let list):
      group {
        SchemaRows(
          field: field, item: list.item ?? .object([:]), rows: value?.array ?? [],
          onChange: onChange)
      }
    case .group(let inner):
      group {
        SchemaObject(schema: inner.schema ?? .object([:]), value: value?.object ?? [:]) {
          onChange(.object($0))
        }
      }
    case .branches(let choice):
      group {
        BranchFields(
          label: field.label, branches: choice.branches, isMenu: choice.isMenu, value: value,
          onChange: onChange)
      }
    case .choice, .range, .number, .switch, .date, .text, .choices, .words, .json, .unknown:
      VStack(alignment: .leading, spacing: theme.space(1)) {
        input
        if let detail = field.description, !detail.isEmpty { FieldDetail(text: detail) }
      }
    }
  }

  private func group(@ViewBuilder _ content: () -> some View) -> some View {
    FieldGroup(
      label: field.label, isRequired: field.isRequired,
      detail: field.description.flatMap { $0.isEmpty ? nil : $0 }, content: content)
  }

  private func named(@ViewBuilder _ content: () -> some View) -> some View {
    NamedField(label: field.label, isRequired: field.isRequired, content: content)
  }

  @ViewBuilder private var input: some View {
    switch field.control {
    case .choice(let choice):
      named {
        ChoiceInput(
          label: field.spoken, options: choice.options, isMenu: choice.isMenu,
          picked: value?.string
        ) { onChange(.string($0)) }
      }
    case .range(let range):
      RangeInput(field: field, range: range.min...max(range.min, range.max), value: value?.number) {
        onChange(JSONValue(number: $0))
      }
    case .number(let number):
      named {
        NumberEntry(
          label: field.spoken,
          number: Binding {
            value?.number
          } set: {
            onChange($0.map(JSONValue.init(number:)))
          },
          isInteger: number.isInteger, minimum: number.min, maximum: number.max)
      }
    case .switch:
      SwitchField(label: field.label, isOn: value == .bool(true)) { onChange(.bool($0)) }
    case .date:
      named {
        DateInput(label: field.spoken, day: value?.string) { onChange($0.map(JSONValue.string)) }
      }
    case .text(let text):
      named {
        EntryField(
          label: field.spoken,
          text: Binding {
            value?.string ?? ""
          } set: {
            onChange(.string($0))
          },
          lines: text.isLong ? 3...8 : 1...1
        )
        .modifier(TextKeyboard(isEmail: text.type == .email))
      }
    case .choices(let choices):
      FieldGroup(label: field.label, isRequired: field.isRequired, isSetIn: false) {
        let picked = value?.array?.compactMap(\.string) ?? []
        VStack(alignment: .leading, spacing: 0) {
          ForEach(choices.options, id: \.self) { option in
            CheckRow(label: option, isOn: picked.contains(option)) {
              let next =
                picked.contains(option)
                ? picked.filter { $0 != option } : picked + [option]
              onChange(.array(next.map(JSONValue.string)))
            }
          }
        }
      }
    case .words:
      named {
        let held = value?.array ?? []
        TokensField(label: field.spoken, words: held.map(Self.word)) { next in
          onChange(.array(next.map { Self.entry($0, areNumbers: held.first?.number != nil) }))
        }
      }
    case .rows, .group, .branches, .json, .unknown:
      JsonInput(field: field, value: value, onChange: onChange)
    }
  }

  private static func word(_ value: JSONValue) -> String {
    value.string ?? shared("") { try Client.json(value) }
  }

  /// A list of numbers stays one.
  private static func entry(_ word: String, areNumbers: Bool) -> JSONValue {
    guard areNumbers,
      let number = Double(word).flatMap({ $0.isFinite ? $0 : nil })
        ?? NumberReader(locale: Formats.locale).number(word)
    else { return .string(word) }
    return JSONValue(number: number)
  }
}

/// A few short options as segments, more as a menu.
private struct ChoiceInput: View {
  let label: String
  let options: [String]
  let isMenu: Bool
  let picked: String?
  let onPick: (String) -> Void

  var body: some View {
    if isMenu {
      MenuChoice(
        label: label, options: options.map { MenuOption(id: $0, name: $0) }, picked: picked,
        hasSearch: options.count > 10, onPick: onPick)
    } else {
      SegmentedChoice(
        label: label, options: options.map { ($0, $0) }, picked: picked, onPick: onPick)
    }
  }
}

private struct RangeInput: View {
  let field: Client.SchemaField
  let range: ClosedRange<Double>
  let value: Double?
  let onChange: (Double) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let shown = min(max(value ?? range.lowerBound, range.lowerBound), range.upperBound)
    VStack(alignment: .leading, spacing: theme.space(1)) {
      HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
        FieldName(label: field.label, isRequired: field.isRequired)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(verbatim: Formats.number(shown))
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
      }
      .accessibilityHidden(true)
      // why: A slider with no room to move stops the app.
      if range.upperBound - range.lowerBound >= 1 {
        Slider(
          value: Binding {
            shown
          } set: {
            onChange($0)
          }, in: range, step: 1
        ) {
          Text(verbatim: field.spoken)
        }
        .labelsHidden()
        .tint(theme.colors.accent)
        .accessibilityValue(Formats.number(shown))
        .frame(minHeight: EntryField.height)
      }
    }
  }
}

/// A day as `2026-02-28`.
private struct DateInput: View {
  let label: String
  let day: String?
  let onChange: (String?) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: theme.space(1)) {
      if let date = day.flatMap(Self.date) {
        DatePicker(
          selection: Binding {
            date
          } set: {
            onChange(Self.text($0))
          }, displayedComponents: .date
        ) { Text(verbatim: label) }
        .labelsHidden()
        IconButton(.close, label: words(.astryxDateInputClear, ["label": .string(label)]), size: 14)
        {
          onChange(nil)
        }
      } else {
        Button {
          onChange(Self.text(.now))
        } label: {
          Text(verbatim: words(.astryxDateInputPlaceholder))
        }
        .buttonStyle(TheoremButtonStyle(.secondary))
        .accessibilityLabel("\(label), \(words(.astryxDateInputPlaceholder))")
      }
    }
    .frame(minHeight: EntryField.height)
  }

  private static let calendar = Calendar(identifier: .gregorian)

  static func date(_ day: String) -> Date? {
    let parts = day.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    // At noon the day is the same one where clocks change.
    let asked = DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)
    guard let date = calendar.date(from: asked),
      calendar.component(.day, from: date) == parts[2]
    else { return nil }
    return date
  }

  static func text(_ date: Date) -> String { Formats.wire(date, in: calendar) }
}

private struct TextKeyboard: ViewModifier {
  let isEmail: Bool

  func body(content: Content) -> some View {
    #if os(iOS)
      content
        .keyboardType(isEmail ? .emailAddress : .default)
        .textInputAutocapitalization(isEmail ? .never : nil)
        .autocorrectionDisabled(isEmail)
    #else
      content.autocorrectionDisabled(isEmail)
    #endif
  }
}

/// A field that the schema gives no shape, as its JSON.
private struct JsonInput: View {
  let field: Client.SchemaField
  let onChange: (JSONValue?) -> Void
  @State private var text: String
  @State private var isInvalid = false

  init(field: Client.SchemaField, value: JSONValue?, onChange: @escaping (JSONValue?) -> Void) {
    self.field = field
    self.onChange = onChange
    _text = State(initialValue: value.map { value in shared("") { try Client.json(value) } } ?? "")
  }

  var body: some View {
    NamedField(
      label: field.label, isRequired: field.isRequired,
      error: isInvalid ? words(.decisionInvalidJson) : nil
    ) {
      EntryField(
        label: field.spoken,
        text: Binding {
          text
        } set: {
          edit($0)
        }, isInvalid: isInvalid,
        lines: 3...12, isCode: true)
    }
  }

  private func edit(_ next: String) {
    guard next != text else { return }
    text = next
    if next.allSatisfy(\.isWhitespace) {
      isInvalid = false
      onChange(nil)
    } else if let value = JSONValue(json: next) {
      isInvalid = false
      onChange(value)
    } else {
      isInvalid = true
    }
  }
}

/// A list of objects, each with its own fields.
private struct SchemaRows: View {
  let field: Client.SchemaField
  let item: JSONValue
  let rows: [JSONValue]
  let onChange: (JSONValue?) -> Void
  @State private var keys = RowKeys()
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) {
      ForEach(Array(keys(rows.count).enumerated()), id: \.element) { index, _ in
        HStack(alignment: .top, spacing: theme.space(2)) {
          SchemaObject(schema: item, value: rows[index].object ?? [:]) { next in
            var all = rows
            all[index] = .object(next)
            onChange(.array(all))
          }
          RemoveRow(index: index) {
            keys.drop(index)
            var rest = rows
            rest.remove(at: index)
            onChange(.array(rest))
          }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(words(.dataItem, ["index": .int(index + 1)]))
      }
      AddRow(field: field.label) {
        onChange(.array(rows + [.object(shared([:]) { try Client.blankRow(item) })]))
      }
    }
  }
}

/// Which shape a value has, then what that shape asks for.
private struct BranchFields: View {
  let label: String
  let branches: [Client.SchemaBranch]
  let isMenu: Bool
  let value: JSONValue?
  let onChange: (JSONValue?) -> Void
  /// The shape whose only field the person emptied. An empty object cannot say which it is in.
  @State private var emptied: String?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let chosen =
      shared(nil) { try Client.chosenBranch(branches, value: value ?? .null) }
      ?? (value == .object([:]) ? branches.first { $0.label == emptied } : nil)
    VStack(alignment: .leading, spacing: theme.space(3)) {
      ChoiceInput(
        label: label, options: branches.map(\.label), isMenu: isMenu, picked: chosen?.label
      ) { name in
        guard name != chosen?.label, let next = branches.first(where: { $0.label == name }) else {
          return
        }
        onChange(.object(shared([:]) { try Client.branchSample(next) }))
      }
      if let chosen {
        BranchBody(branch: chosen, value: value) { next in
          emptied = chosen.label
          onChange(next)
        }
        .id(chosen.label)
      }
    }
  }
}

private struct BranchBody: View {
  let branch: Client.SchemaBranch
  let value: JSONValue?
  let onChange: (JSONValue?) -> Void
  @State private var field = Kept<Client.SchemaBranch, Client.SchemaField?>()

  var body: some View {
    let field = field(branch) { shared(nil) { try Client.branchField(branch) } }
    let current = shared(JSONValue.null) {
      try Client.branchValue(branch, value: value ?? .null)
    }
    if let field {
      // why: The picker already names the shape, so its fields have no second heading.
      if case .group(let inner) = field.control {
        SchemaObject(schema: inner.schema ?? .object([:]), value: current.object ?? [:]) {
          edit(.object($0))
        }
      } else {
        SchemaFieldView(field: field, value: current) { next in
          // why: A null would be sent as an answer. A field that is left out was not given.
          if let next { edit(next) } else { onChange(.object([:])) }
        }
      }
    }
  }

  private func edit(_ body: JSONValue) {
    onChange(.object(shared([:]) { try Client.inBranch(branch, body: body) }))
  }
}
