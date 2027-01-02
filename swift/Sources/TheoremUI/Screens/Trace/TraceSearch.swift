import SwiftUI
import Theorem
import TheoremWire

/// Searches the steps of the open turn: filters, each with an operator and a value.
struct TraceSearch: View {
  let model: TraceModel
  let fields: [Client.TraceSearchField]
  @State private var typed = ""
  @State private var editing: Editing?
  @Environment(\.theoremTheme) private var theme

  enum Editing: Identifiable {
    case new
    case filter(TraceModel.Filter)

    var id: String {
      switch self {
      case .new: "new"
      case .filter(let filter): filter.id.uuidString
      }
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      HStack(spacing: theme.space(2)) {
        EntryField(
          label: words(.panelTraceSearch), text: $typed,
          placeholder: words(.panelTraceSearchPlaceholder)
        )
        .submitLabel(.search)
        .onSubmit(search)
        IconButton(.add, label: words(.astryxPowersearchSheetAddFilter)) { editing = .new }
          .popover(item: $editing) { editing in
            TraceFilterEditor(
              fields: [Self.anyText] + fields, editing: editing,
              onApply: { field, filter, id in
                model.put(field, filter, at: id)
                self.editing = nil
              },
              onRemove: { id in
                model.remove(id)
                self.editing = nil
              },
              onCancel: { self.editing = nil }
            )
            .theoremTheme(theme)
          }
      }
      if !model.filters.isEmpty {
        FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
          ForEach(model.filters) { filter in chip(filter) }
        }
        HStack(spacing: theme.space(2)) {
          if let matches = model.matches {
            Text(
              verbatim: words(.astryxPowersearchResultCount, ["count": .int(matches.count)])
            )
            .typeStyle(theme.type.supporting, tabular: true)
            .foregroundStyle(theme.colors.textSecondary)
          }
          Spacer(minLength: 0)
          Button {
            model.removeFilters()
          } label: {
            Text(verbatim: words(.astryxPowersearchSheetClearAll))
          }
          .buttonStyle(TheoremButtonStyle(.ghost))
        }
        if model.matches?.isEmpty == true {
          Text(verbatim: words(.panelTraceNoMatch))
            .typeStyle(theme.type.body)
            .foregroundStyle(theme.colors.textSecondary)
        }
      }
    }
  }

  /// The field that looks in all the text of a step.
  static var anyText: Client.TraceSearchField {
    Client.TraceSearchField(
      key: shared("text") { try Client.traceTextField }, label: words(.panelTraceSearchText),
      doc: words(.panelTraceSearchTextDescription), kind: .text)
  }

  private func search() {
    let text = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty, let contains = TraceFilterDraft.operators(of: .text).first else { return }
    model.put(
      Self.anyText,
      Client.TraceFilter(
        field: Self.anyText.key, operator: contains,
        value: Client.TraceFilterValue(type: "string", value: .string(text))))
    typed = ""
  }

  private func chip(_ filter: TraceModel.Filter) -> some View {
    let said = TraceFilterDraft.said(filter)
    return HStack(spacing: 0) {
      Button {
        editing = .filter(filter)
      } label: {
        Text(verbatim: said)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.text)
          .lineLimit(1)
          .truncationMode(.middle)
          .padding(.leading, theme.space(2))
          .padding(.vertical, theme.space(1))
      }
      .buttonStyle(PressableRowStyle())
      IconButton(
        .close,
        label: words(
          .astryxPowersearchSheetRemoveFilter, ["field": .string(filter.field.label)]), size: 12
      ) { model.remove(filter.id) }
    }
    .background(
      theme.colors.neutral,
      in: RoundedRectangle(cornerRadius: theme.radius.element, style: .circular))
  }
}

/// What a filter's editor holds before it is applied.
struct TraceFilterDraft {
  let field: Client.TraceSearchField
  var `operator`: String
  var text = ""
  var number: Double?
  var chosen: [String] = []

  init(_ field: Client.TraceSearchField) {
    self.field = field
    self.operator = MainActor.assumeIsolated { Self.operators(of: field.kind).first ?? "" }
  }

  init(_ filter: TraceModel.Filter) {
    field = filter.field
    self.operator = filter.filter.operator
    let value = filter.filter.value.value
    text = value?.string ?? ""
    number = value?.number
    chosen = value?.array?.compactMap(\.string) ?? []
  }

  /// The filter, or nil while its value is missing.
  var filter: Client.TraceFilter? {
    value.map { Client.TraceFilter(field: field.key, operator: self.operator, value: $0) }
  }

  private var value: Client.TraceFilterValue? {
    switch field.kind {
    case .options:
      chosen.isEmpty
        ? nil
        : Client.TraceFilterValue(type: "enum_list", value: .array(chosen.map(JSONValue.string)))
    case .number: number.map { Client.TraceFilterValue(type: "float", value: .double($0)) }
    case .flag: Client.TraceFilterValue(type: "empty")
    case .text, .unknown:
      text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        ? nil : Client.TraceFilterValue(type: "string", value: .string(text))
    }
  }

  @MainActor static func operators(of kind: Client.TraceSearchKind) -> [String] {
    shared([]) {
      let all = try Client.traceSearchOperators
      return switch kind {
      case .options: all.options.map(\.rawValue)
      case .number: all.number.map(\.rawValue)
      case .flag: all.flag.map(\.rawValue)
      case .text, .unknown: all.text.map(\.rawValue)
      }
    }
  }

  @MainActor static func name(of operator: String) -> String {
    LabelKey(rawValue: "@astryx.powersearch.operator.\(`operator`)").map { words($0) }
      ?? `operator`
  }

  @MainActor static func unit(of field: Client.TraceSearchField) -> String? {
    switch field.format {
    case .milliseconds: words(.panelTraceUnitMilliseconds)
    case .seconds: words(.panelTraceUnitSeconds)
    case .usd: words(.panelTraceUnitUsd)
    case .number, .boolean, .object, .id, .text, .parts, .tokens, .list, .content, .json, .messages,
      .time, .unknown, nil:
      nil
    }
  }

  /// "Duration: greater than 200 ms".
  @MainActor static func said(_ filter: TraceModel.Filter) -> String {
    let label = words(
      .astryxPowersearchTokenFieldOperator,
      [
        "field": .string(filter.field.label), "operator": .string(name(of: filter.filter.operator)),
      ])
    let draft = TraceFilterDraft(filter)
    let value: String? =
      switch filter.field.kind {
      case .options:
        Formats.list(
          draft.chosen.map { chosen in
            filter.field.options?.first { $0.value == chosen }?.label ?? chosen
          })
      case .number:
        draft.number.map {
          [NumberReader(locale: Formats.locale).text($0), unit(of: filter.field)]
            .compactMap { $0 }.joined(separator: " ")
        }
      case .flag: nil
      case .text, .unknown: draft.text
      }
    return value.map {
      words(.astryxPowersearchTokenLabelValue, ["label": .string(label), "value": .string($0)])
    } ?? label
  }
}

/// Picks a field, then its operator and value.
struct TraceFilterEditor: View {
  let fields: [Client.TraceSearchField]
  let editing: TraceSearch.Editing
  let onApply: (Client.TraceSearchField, Client.TraceFilter, UUID?) -> Void
  let onRemove: (UUID) -> Void
  let onCancel: () -> Void
  @State private var draft: TraceFilterDraft?
  @State private var sought = ""
  @Environment(\.theoremTheme) private var theme

  init(
    fields: [Client.TraceSearchField], editing: TraceSearch.Editing,
    onApply: @escaping (Client.TraceSearchField, Client.TraceFilter, UUID?) -> Void,
    onRemove: @escaping (UUID) -> Void, onCancel: @escaping () -> Void
  ) {
    self.fields = fields
    self.editing = editing
    self.onApply = onApply
    self.onRemove = onRemove
    self.onCancel = onCancel
    if case .filter(let filter) = editing {
      _draft = State(initialValue: TraceFilterDraft(filter))
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) {
      if let draft { form(draft) } else { picker }
    }
    .padding(theme.space(4))
    .frame(minWidth: 300, idealWidth: 340, maxWidth: .infinity, alignment: .topLeading)
    .frame(maxHeight: .infinity, alignment: .top)
    .background(theme.colors.popover)
    .presentationDetents([.medium, .large])
  }

  @ViewBuilder private var picker: some View {
    HStack {
      title(words(.astryxPowersearchSheetAddFilter))
      Spacer(minLength: 0)
      cancel
    }
    EntryField(
      label: words(.astryxPowersearchSheetSearchFields), text: $sought,
      placeholder: words(.astryxPowersearchSheetSearchFieldsPlaceholder))
    let groups = groups
    if groups.isEmpty {
      Text(verbatim: words(.astryxPowersearchSheetNoMatchingFields))
        .typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.textSecondary)
    }
    Scroller {
      LazyVStack(alignment: .leading, spacing: 0) {
        ForEach(groups, id: \.name) { group in
          Text(verbatim: group.name)
            .typeStyle(theme.type.supporting.with(weight: .medium))
            .foregroundStyle(theme.colors.textSecondary)
            .padding(.top, theme.space(2))
            .accessibilityAddTraits(.isHeader)
          ForEach(group.fields, id: \.key) { field in fieldRow(field) }
        }
      }
    }
    .frame(minHeight: 200, maxHeight: 420)
  }

  private func fieldRow(_ field: Client.TraceSearchField) -> some View {
    Button {
      draft = TraceFilterDraft(field)
    } label: {
      VStack(alignment: .leading, spacing: 0) {
        Text(verbatim: field.label)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.text)
        Text(verbatim: field.doc)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(2)
      }
      .multilineTextAlignment(.leading)
      .padding(.vertical, theme.space(1.5))
      .frame(maxWidth: .infinity, minHeight: EntryField.height, alignment: .leading)
    }
    .buttonStyle(PressableRowStyle())
  }

  @ViewBuilder private func form(_ draft: TraceFilterDraft) -> some View {
    title(draft.field.label)
    Text(verbatim: draft.field.doc)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
    let operators = TraceFilterDraft.operators(of: draft.field.kind)
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: words(.astryxPowersearchEditorOperator)).typeStyle(theme.type.label)
        .accessibilityHidden(true)
      SegmentedChoice(
        label: words(.astryxPowersearchEditorOperator),
        options: operators.map { ($0, TraceFilterDraft.name(of: $0)) }, picked: draft.operator
      ) { self.draft?.operator = $0 }
    }
    value(draft)
    HStack(spacing: theme.space(2)) {
      if case .filter(let filter) = editing {
        Button(role: .destructive) {
          onRemove(filter.id)
        } label: {
          Text(verbatim: words(.astryxPowersearchEditorDelete))
        }
        .buttonStyle(TheoremButtonStyle(.ghost))
      }
      Spacer(minLength: 0)
      cancel
      Button {
        apply()
      } label: {
        Text(verbatim: words(.astryxPowersearchEditorApply))
      }
      .buttonStyle(TheoremButtonStyle(.primary))
      .disabled(draft.filter == nil)
      .keyboardShortcut(.defaultAction)
    }
  }

  @ViewBuilder private func value(_ draft: TraceFilterDraft) -> some View {
    switch draft.field.kind {
    case .options:
      Scroller {
        VStack(alignment: .leading, spacing: 0) {
          ForEach(draft.field.options ?? [], id: \.value) { option in
            CheckRow(
              label: option.label, detail: option.doc, isOn: draft.chosen.contains(option.value)
            ) {
              if let at = self.draft?.chosen.firstIndex(of: option.value) {
                self.draft?.chosen.remove(at: at)
              } else {
                self.draft?.chosen.append(option.value)
              }
            }
          }
        }
      }
      .frame(maxHeight: 320)
      .accessibilityLabel(words(.astryxPowersearchValueEditorValues))
    case .number:
      NumberEntry(
        label: words(.astryxPowersearchValueEditorValue),
        number: Binding {
          self.draft?.number
        } set: {
          self.draft?.number = $0
        },
        placeholder: words(.astryxPowersearchValueEditorEnterNumberPlaceholder),
        suffix: TraceFilterDraft.unit(of: draft.field)
      )
      .onSubmit(apply)
    case .flag: EmptyView()
    case .text, .unknown:
      EntryField(
        label: words(.astryxPowersearchValueEditorValue),
        text: Binding {
          self.draft?.text ?? ""
        } set: {
          self.draft?.text = $0
        },
        placeholder: words(.astryxPowersearchValueEditorEnterValuePlaceholder)
      )
      .onSubmit(apply)
    }
  }

  private func apply() {
    guard let draft, let filter = draft.filter else { return }
    let id: UUID? = if case .filter(let old) = editing { old.id } else { nil }
    onApply(draft.field, filter, id)
  }

  private var cancel: some View {
    Button(action: onCancel) { Text(verbatim: words(.astryxPowersearchEditorCancel)) }
      .buttonStyle(TheoremButtonStyle(.ghost))
      .keyboardShortcut(.cancelAction)
  }

  private func title(_ text: String) -> some View {
    Text(verbatim: text)
      .typeStyle(theme.type.body.with(weight: .semibold))
      .foregroundStyle(theme.colors.text)
      .accessibilityAddTraits(.isHeader)
  }

  private struct Group {
    let name: String
    var fields: [Client.TraceSearchField]
  }

  private var groups: [Group] {
    var groups: [Group] = []
    let sought = sought.trimmingCharacters(in: .whitespacesAndNewlines)
    for field in fields
    where sought.isEmpty || field.label.localizedStandardContains(sought)
      || field.doc.localizedStandardContains(sought)
    {
      let name = field.group ?? words(.astryxPowersearchSheetUngroupedFields)
      if let at = groups.firstIndex(where: { $0.name == name }) {
        groups[at].fields.append(field)
      } else {
        groups.append(Group(name: name, fields: [field]))
      }
    }
    return groups
  }
}
