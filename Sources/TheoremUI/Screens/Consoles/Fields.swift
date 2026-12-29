import SwiftUI
import Theorem
import TheoremWire

/// The name of a field over it. VoiceOver reads it from the field.
struct FieldName: View {
  let label: String
  var isRequired = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: theme.space(1)) {
      Text(verbatim: label)
        .typeStyle(theme.type.label)
        .foregroundStyle(theme.colors.text)
      if isRequired {
        Text(verbatim: "∙ \(words(.astryxFieldRequired))")
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  /// The name as VoiceOver says it.
  static func spoken(_ label: String, isRequired: Bool) -> String {
    isRequired ? "\(label), \(words(.astryxFieldRequired))" : label
  }
}

/// What a field is for. A pointer shows all of it.
struct FieldDetail: View {
  let text: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: text)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .lineLimit(2)
      .fixedSize(horizontal: false, vertical: true)
      .help(text)
  }
}

/// What is wrong with a field.
struct FieldError: View {
  let text: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: text)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textError)
      .fixedSize(horizontal: false, vertical: true)
      .onChange(of: text, initial: true) { AccessibilityNotification.Announcement(text).post() }
  }
}

/// A field under its name.
struct NamedField<Content: View>: View {
  let label: String
  var isRequired = false
  var isLabelHidden = false
  var error: String?
  @ViewBuilder let content: Content
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      if !isLabelHidden {
        FieldName(label: label, isRequired: isRequired).accessibilityHidden(true)
      }
      content
      if let error { FieldError(text: error) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// Several fields under one name. A nested group is set in by a rule.
struct FieldGroup<Content: View>: View {
  let label: String
  var isRequired = false
  var detail: String?
  var isSetIn = true
  @ViewBuilder let content: Content
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      VStack(alignment: .leading, spacing: 0) {
        FieldName(label: label, isRequired: isRequired).accessibilityHidden(true)
        if let detail { FieldDetail(text: detail) }
      }
      if isSetIn {
        content
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.leading, theme.space(3))
          .overlay(alignment: .leading) { Rectangle().fill(theme.colors.border).frame(width: 1) }
      } else {
        content
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(FieldName.spoken(label, isRequired: isRequired))
  }
}

/// Turns something on or off.
struct SwitchField: View {
  let label: String
  let isOn: Bool
  let onChange: (Bool) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Toggle(
      isOn: Binding {
        isOn
      } set: {
        onChange($0)
      }
    ) {
      Text(verbatim: label)
        .typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.text)
        .fixedSize(horizontal: false, vertical: true)
    }
    .toggleStyle(.switch)
    .tint(theme.colors.success)
    #if os(macOS)
      .controlSize(.small)
    #endif
    .frame(minHeight: EntryField.height)
  }
}

/// Words that can be removed, and a field that adds one.
struct TokensField: View {
  let label: String
  let words: [String]
  let onChange: ([String]) -> Void
  @State private var typed = ""
  @FocusState private var isTyping: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      if !words.isEmpty {
        FlowLayout {
          ForEach(Array(words.enumerated()), id: \.offset) { index, word in
            FileToken(word, removeLabel: line(.decisionRemoveItem, ["item": .string(word)])) {
              remove(at: index)
            }
          }
        }
      }
      HStack(spacing: theme.space(1)) {
        EntryField(label: label, text: $typed, placeholder: line(.decisionAddValue))
          .focused($isTyping)
          .submitLabel(.done)
          .onSubmit(add)
        IconButton(.add, label: line(.decisionAddItem, ["field": .string(label)]), action: add)
          .disabled(added.isEmpty || Self.holds(added, in: words))
      }
    }
  }

  private var added: String { typed.trimmingCharacters(in: .whitespacesAndNewlines) }

  /// Whether the list has the word, in any case.
  static func holds(_ word: String, in words: [String]) -> Bool {
    words.contains { $0.trimmingCharacters(in: .whitespaces).lowercased() == word.lowercased() }
  }

  private func add() {
    let word = added
    guard !word.isEmpty, !Self.holds(word, in: words) else { return }
    typed = ""
    isTyping = true
    onChange(words + [word])
    say(.astryxTokenizerTokenAdded, word)
  }

  private func remove(at index: Int) {
    var next = words
    let word = next.remove(at: index)
    onChange(next)
    say(.astryxTokenizerTokenRemoved, word)
  }

  private func say(_ key: LabelKey, _ word: String) {
    AccessibilityNotification.Announcement(line(key, ["label": .string(word)])).post()
  }

  // why: The field's own `words` hides the function of that name.
  private func line(_ key: LabelKey, _ values: JSONObject = [:]) -> String {
    TheoremUI.words(key, values)
  }
}

/// One more row at the end of a list.
struct AddRow: View {
  let field: String
  let onAdd: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Button(action: onAdd) {
      HStack(spacing: theme.space(1.5)) {
        IconView(.add, size: 14).accessibilityHidden(true)
        Text(verbatim: words(.decisionAddItem, ["field": .string(field)]))
      }
    }
    .buttonStyle(TheoremButtonStyle(.ghost))
  }
}

/// Removes a row of a list, named by its place.
struct RemoveRow: View {
  let index: Int
  let onRemove: () -> Void

  var body: some View {
    IconButton(
      .remove,
      label: words(
        .decisionRemoveItem, ["item": .string(words(.dataItem, ["index": .int(index + 1)]))]),
      size: 14, action: onRemove
    )
    .frame(minHeight: EntryField.height)
  }
}

/// Keys that stay with the rows of a list as others go.
@MainActor final class RowKeys {
  private var keys: [Int] = []
  private var next = 0

  func callAsFunction(_ count: Int) -> [Int] {
    while keys.count < count {
      keys.append(next)
      next += 1
    }
    keys.removeLast(keys.count - count)
    return keys
  }

  func drop(_ index: Int) { if keys.indices.contains(index) { keys.remove(at: index) } }
}

/// Why something failed, or what to know about it.
struct FailureBanner: View {
  let title: String
  var message: String?
  var isWarning = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
      IconView(isWarning ? .warning : .error, size: 16)
        .foregroundStyle(isWarning ? theme.colors.textWarning : theme.colors.textError)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: theme.space(1)) {
        Text(verbatim: title).typeStyle(theme.type.label)
        if let message, !message.isEmpty { Text(verbatim: message).typeStyle(theme.type.body) }
      }
      .foregroundStyle(theme.colors.text)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      .textSelection(.enabled)
    }
    .padding(theme.space(3))
    .background(
      isWarning ? theme.colors.warningMuted : theme.colors.errorMuted,
      in: RoundedRectangle(cornerRadius: theme.radius.container)
    )
    // why: Text that can be selected has no words for a parent to combine on the Mac.
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(said)
    .onChange(of: said, initial: true) { AccessibilityNotification.Announcement(said).post() }
  }

  private var said: String {
    [title, message ?? ""].filter { !$0.isEmpty }.joined(separator: ". ")
  }
}

/// Fields side by side in columns of one width, each at the top of its row. A field marked with
/// `fillsRow` takes a row of its own.
struct FieldFlow: Layout {
  var minWidth: CGFloat = 200
  let gap: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? minWidth
    let rows = rows(width: width, subviews)
    return CGSize(width: width, height: rows.last.map { $0.y + $0.height } ?? 0)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) {
    for row in rows(width: bounds.width, subviews) {
      for (place, index) in row.items.enumerated() {
        subviews[index].place(
          at: CGPoint(
            x: bounds.minX + CGFloat(place) * (row.width + gap), y: bounds.minY + row.y),
          proposal: ProposedViewSize(width: row.width, height: nil))
      }
    }
  }

  private struct Row {
    var items: [Int]
    var width: CGFloat
    var y: CGFloat
    var height: CGFloat
  }

  private func rows(width: CGFloat, _ subviews: Subviews) -> [Row] {
    let columns = max(1, Int((width + gap) / (minWidth + gap)))
    let column = (width - gap * CGFloat(columns - 1)) / CGFloat(columns)
    var rows: [Row] = []
    var y: CGFloat = 0
    var index = subviews.startIndex
    while index < subviews.endIndex {
      var items = [index]
      let isWide = subviews[index][FillsRow.self]
      index += 1
      while !isWide, items.count < columns, index < subviews.endIndex,
        !subviews[index][FillsRow.self]
      {
        items.append(index)
        index += 1
      }
      let each = isWide ? width : column
      let height =
        items.map { subviews[$0].sizeThatFits(ProposedViewSize(width: each, height: nil)).height }
        .max() ?? 0
      rows.append(Row(items: items, width: each, y: y, height: height))
      y += height + gap
    }
    return rows
  }
}

private struct FillsRow: LayoutValueKey { static let defaultValue = false }

extension View {
  func fillsRow(_ fills: Bool) -> some View { layoutValue(key: FillsRow.self, value: fills) }
}

/// A console's request and response. Until there is a response, the request has the room.
struct ConsolePage<Request: View, Response: View>: View {
  let requestLabel: String
  let hasResponse: Bool
  let hasColumns: Bool
  @ViewBuilder let request: Request
  @ViewBuilder let response: Response
  @State private var isWide = false

  var body: some View {
    Group {
      // why: On a narrow screen one frame serves both, so what is being typed keeps the keyboard.
      if hasResponse || !isWide || !hasColumns {
        ConsoleFrame(
          resizeLabel: words(.panelResize, ["name": .string(requestLabel)]), hasColumns: hasColumns
        ) {
          request
        } response: {
          if hasResponse { response }
        }
      } else {
        ConsoleFrame { request }
      }
    }
    .onGeometryChange(for: Bool.self) {
      $0.size.width >= 768
    } action: {
      isWide = $0
    }
  }
}

extension JSONValue {
  /// A number as JSON writes it: whole when it is.
  init(number: Double) {
    if let whole = Int(exactly: number) { self = .int(whole) } else { self = .double(number) }
  }

  /// The JSON in `text`, its fields in order, or nil when it is not JSON.
  init?(json text: String) {
    guard let value = try? OrderedJSON.decode(JSONValue.self, from: Data(text.utf8)) else {
      return nil
    }
    self = value
  }

  /// The size of this as JSON on one line, in bytes.
  var byteCount: Int {
    let data = try? OrderedJSON.encode(self) { $0.outputFormatting = .withoutEscapingSlashes }
    return data?.count ?? 0
  }
}
