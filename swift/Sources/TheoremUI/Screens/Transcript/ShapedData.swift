import SwiftUI
import TheoremWire

/// Any JSON as a person reads it, with the JSON itself one press away.
struct ShapedData<Lead: View>: View {
  private let value: JSONValue
  private let title: String
  private let ledKeys: [String]
  private let lead: Lead
  @State private var showsJson = false
  @State private var kept = Kept<Asked, Client.ShownPayload>()
  @Environment(\.theoremTheme) private var theme

  private struct Asked: Equatable {
    let value: JSONValue
    let ledKeys: [String]
  }

  /// `lead` is drawn above the data, and `ledKeys` are the top fields that it already shows.
  init(
    _ value: JSONValue, title: String, ledKeys: [String] = [], @ViewBuilder lead: () -> Lead
  ) {
    self.value = value
    self.title = title
    self.ledKeys = ledKeys
    self.lead = lead()
  }

  var body: some View {
    let payload = kept(Asked(value: value, ledKeys: ledKeys)) {
      shared(.init(isStructured: false, json: "", isBroken: true)) {
        try Client.shownPayload(value, ledKeys: ledKeys)
      }
    }
    VStack(alignment: .leading, spacing: theme.space(2)) {
      if let note = payload.largeNote {
        caption(title)
        caption(note)
        JsonText(payload.json)
      } else {
        heading(payload)
        if payload.isBroken == true || (showsJson && payload.isStructured) {
          JsonText(payload.json)
        } else {
          VStack(alignment: .leading, spacing: theme.space(3)) {
            lead
            if let node = payload.node { NodeView(node: node, depth: 0) }
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder private func heading(_ payload: Client.ShownPayload) -> some View {
    let canSwitch = payload.isStructured && payload.isBroken != true
    if canSwitch || !title.isEmpty {
      HStack(spacing: theme.space(2)) {
        caption(title)
        Spacer(minLength: 0)
        if canSwitch {
          IconButton(showsJson ? .viewSource : .viewRendered, label: words(.dataJson)) {
            showsJson.toggle()
          }
          .accessibilityAddTraits(showsJson ? .isSelected : [])
          .help(words(showsJson ? .dataShaped : .dataJson))
        }
      }
    }
  }

  @ViewBuilder private func caption(_ text: String) -> some View {
    if !text.isEmpty {
      Text(verbatim: text).typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
    }
  }
}

extension ShapedData where Lead == EmptyView {
  init(_ value: JSONValue, title: String) { self.init(value, title: title) { EmptyView() } }
}

struct JsonText: View {
  private let text: String

  init(_ text: String) { self.text = text }

  var body: some View {
    CodeBlock(text, language: "json", labels: .screens, size: .small, showsLanguage: false)
  }
}

private struct NodeView: View {
  let node: Client.ShownNode
  let depth: Int
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let shape = VStack(alignment: .leading, spacing: theme.space(1)) {
      content
      if let more = node.more {
        Text(verbatim: more).typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    if depth == 0, arrivesWhole { shape.arrives("data") } else { shape }
  }

  /// Lists and fields ease in one by one. Anything else at the top arrives as one.
  private var arrivesWhole: Bool {
    switch node {
    case .list, .rows, .fields: false
    case .json, .none, .plain, .tokens, .table, .parts, .unknown: true
    }
  }

  @ViewBuilder private var content: some View {
    switch node {
    case .json(let json): JsonText(json.text)
    case .none(let none):
      Text(verbatim: none.text).typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.textSecondary)
    case .plain(let plain): ReadingView(reading: plain.reading)
    case .tokens(let tokens): TokenList(tokens: tokens.tokens)
    case .list(let list):
      Divided(list.rows) { index, row in
        ListRowView(row: row).arrives(atTop: depth, "row:\(index)")
      }
    case .table(let table): DataTable(headers: table.headers, rows: table.rows)
    case .rows(let rows):
      Divided(rows.folds) { _, fold in FoldedView(fold: fold, depth: depth, isSection: false) }
    case .fields(let fields):
      VStack(alignment: .leading, spacing: theme.space(2)) {
        if !fields.leadsWithFolds { FieldList(fields: fields.fields) }
        if !fields.folds.isEmpty {
          Divided(fields.folds) { _, fold in FoldedView(fold: fold, depth: depth, isSection: true) }
        }
        if fields.leadsWithFolds { FieldList(fields: fields.fields).arrives("fields") }
      }
    case .parts(let parts): PartsView(parts: parts.parts)
    case .unknown: EmptyView()
    }
  }
}

extension Client.ShownNode {
  fileprivate var more: String? {
    switch self {
    case .tokens(let shape): shape.more
    case .list(let shape): shape.more
    case .table(let shape): shape.more
    case .rows(let shape): shape.more
    case .parts(let shape): shape.more
    case .json, .none, .plain, .fields, .unknown: nil
    }
  }
}

extension View {
  @ViewBuilder fileprivate func arrives(atTop depth: Int, _ id: String) -> some View {
    if depth == 0 { arrives(id) } else { self }
  }
}

/// Rows with a line between each two.
private struct Divided<Item, Row: View>: View {
  let items: [Item]
  let row: (Int, Item) -> Row
  @Environment(\.theoremTheme) private var theme

  init(_ items: [Item], @ViewBuilder row: @escaping (Int, Item) -> Row) {
    self.items = items
    self.row = row
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        if index > 0 { Rectangle().fill(theme.colors.border).frame(height: 1) }
        row(index, item).padding(.vertical, theme.space(1))
      }
    }
  }
}

private struct TokenList: View {
  let tokens: [String]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
      ForEach(Array(tokens.enumerated()), id: \.offset) { FileToken($1) }
    }
  }
}

/// A plain value. In a table it keeps to one line.
private struct ReadingView: View {
  let reading: Client.ShownReading
  var isOneLine = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch reading.kind {
    case .none_:
      Text(verbatim: reading.text).typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.textSecondary)
    case .prose where !isOneLine:
      MarkdownView(reading.text, density: .compact, headingLevelStart: 4, labels: .screens)
    case .link:
      if let url = URL(string: reading.text) {
        Link(destination: url) { text(reading.text).foregroundStyle(theme.colors.textAccent) }
          .buttonStyle(.plain)
      } else {
        text(reading.text)
      }
    case .text, .prose, .unknown: text(reading.text)
    }
  }

  @ViewBuilder private func text(_ words: String) -> some View {
    let text = Text(verbatim: words).typeStyle(theme.type.body).lineLimit(isOneLine ? 1 : nil)
    if isOneLine {
      text
    } else {
      text.fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
    }
  }
}

private struct FieldList: View {
  let fields: [Client.ShownField]
  @Environment(\.theoremTheme) private var theme
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    if !fields.isEmpty {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ForEach(fields, id: \.key) { field in
          let isStacked = typeSize.isAccessibilitySize
          let layout =
            isStacked
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: theme.space(0.5)))
            : AnyLayout(LabelledLayout(gap: theme.space(2)))
          layout {
            Text(verbatim: field.label).typeStyle(theme.type.body)
              .foregroundStyle(theme.colors.textSecondary)
              .fixedSize(horizontal: false, vertical: true)
            if let tokens = field.tokens {
              TokenList(tokens: tokens)
            } else {
              ReadingView(reading: field.reading)
            }
          }
          .modifier(SpokenField(field: field))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

/// Reads a field as one: its label, then its value. A link keeps its own press.
private struct SpokenField: ViewModifier {
  let field: Client.ShownField

  func body(content: Content) -> some View {
    if field.tokens == nil, field.reading.kind != .link {
      content.accessibilityElement(children: .ignore)
        .accessibilityLabel("\(field.label), \(field.reading.text)")
    } else {
      content.accessibilityElement(children: .contain)
    }
  }
}

/// A label on two fifths of the width, and its value on the rest.
private struct LabelledLayout: Layout {
  let gap: CGFloat

  private func widths(_ whole: CGFloat) -> [CGFloat] {
    let label = whole * 0.4
    return [max(0, label - gap), max(0, whole - label)]
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let whole = proposal.width, whole.isFinite else {
      let sizes = subviews.map { $0.sizeThatFits(.unspecified) }
      return CGSize(
        width: sizes.map(\.width).reduce(gap, +), height: sizes.map(\.height).max() ?? 0)
    }
    let heights = zip(subviews, widths(whole)).map {
      $0.sizeThatFits(ProposedViewSize(width: $1, height: nil)).height
    }
    return CGSize(width: whole, height: heights.max() ?? 0)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) {
    var x = bounds.minX
    for (index, (view, width)) in zip(subviews, widths(bounds.width)).enumerated() {
      view.place(
        at: CGPoint(x: x, y: bounds.minY), proposal: ProposedViewSize(width: width, height: nil))
      x += width + (index == 0 ? gap : 0)
    }
  }
}

private struct ListRowView: View {
  let row: Client.ShownListRow
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let href = row.href, let url = URL(string: href) {
      Link(destination: url) { content(isLink: true) }.buttonStyle(PressableRowStyle())
    } else {
      content(isLink: false).accessibilityElement(children: .combine)
    }
  }

  private func content(isLink: Bool) -> some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: row.title).typeStyle(theme.type.label)
        .foregroundStyle(isLink ? theme.colors.textAccent : theme.colors.text)
      Text(verbatim: row.description).typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
      if !row.extras.isEmpty || !row.tags.isEmpty {
        FlowLayout(gap: theme.space(2), lineGap: theme.space(1)) {
          ForEach(row.extras, id: \.key) { extra in
            HStack(alignment: .firstTextBaseline, spacing: theme.space(1)) {
              Text(verbatim: extra.label)
              Text(verbatim: extra.reading.text)
            }
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
          }
          ForEach(Array(row.tags.enumerated()), id: \.offset) { FileToken($1) }
        }
      }
    }
    .multilineTextAlignment(.leading)
    .frame(maxWidth: .infinity, alignment: .leading)
    .contentShape(Rectangle())
  }
}

private struct DataTable: View {
  let headers: [String]
  let rows: [[Client.ShownReading]]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Scroller(axes: .horizontal) {
      Grid(alignment: .leading, horizontalSpacing: theme.space(4), verticalSpacing: 0) {
        GridRow {
          ForEach(Array(headers.enumerated()), id: \.offset) { _, header in
            Text(verbatim: header).typeStyle(theme.type.label).lineLimit(1)
              .foregroundStyle(theme.colors.textSecondary)
              .padding(.vertical, theme.space(1.5))
              .accessibilityAddTraits(.isHeader)
          }
        }
        ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
          Rectangle().fill(theme.colors.border).frame(height: 1)
            .gridCellUnsizedAxes(.horizontal)
            .accessibilityHidden(true)
          GridRow {
            ForEach(Array(row.enumerated()), id: \.offset) { column, reading in
              AtMost(width: 240) { ReadingView(reading: reading, isOneLine: true) }
                .padding(.vertical, theme.space(1.5))
                .accessibilityElement(children: .combine)
                .accessibilityHint(headers.indices.contains(column) ? headers[column] : "")
            }
          }
        }
      }
    }
  }
}

/// A row or a section that opens on more of the data.
private struct FoldedView: View {
  let fold: Client.ShownFold
  let depth: Int
  let isSection: Bool
  @State private var isOpen: Bool
  @State private var kept = Kept<Client.ShownFold, Client.ShownNode?>()
  @Environment(\.theoremTheme) private var theme

  init(fold: Client.ShownFold, depth: Int, isSection: Bool) {
    self.fold = fold
    self.depth = depth
    self.isSection = isSection
    _isOpen = State(initialValue: fold.startsOpen)
  }

  var body: some View {
    let view = Disclosure(isExpanded: $isOpen) {
      Group {
        if let node = kept(fold, { node }) { NodeView(node: node, depth: depth + 1) }
      }
      .padding(.leading, isSection ? theme.space(3) : 0)
      .padding(.bottom, theme.space(1))
    } header: {
      FlowLayout(gap: theme.space(2), lineGap: theme.space(1)) {
        Text(verbatim: fold.title).multilineTextAlignment(.leading)
          .typeStyle(isSection ? theme.type.label : theme.type.body)
        ForEach(Array(fold.tags.enumerated()), id: \.offset) { FileToken($1) }
      }
    }
    view.arrives(atTop: depth, "fold:\(fold.key)")
  }

  private var node: Client.ShownNode? {
    shared(nil) {
      try Client.shownNode(fold.value ?? .null, depth: Double(depth + 1), units: fold.units)
    }
  }
}

/// A list of parts in its own order. One viewer walks every picture and video.
private struct PartsView: View {
  let parts: [Client.ShownPart]
  @State private var open: Int?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let media = items
    VStack(alignment: .leading, spacing: theme.space(2)) {
      ForEach(Array(parts.enumerated()), id: \.offset) { index, shown in
        switch shown.part {
        case .text(let part):
          MarkdownView(part.text, density: .compact, headingLevelStart: 4, labels: .screens)
        case .file(let part):
          if let slide = media.firstIndex(where: { $0.id == String(index) }) {
            let item = media[slide]
            FileTile(
              name: item.label, label: part.mimeType, mimeType: part.mimeType,
              url: part.type == .image ? item.url : nil, onOpen: { open = slide })
          } else if part.type == .audio {
            VoicePart(url: source(part), mimeType: part.mimeType, from: .assistant)
          } else {
            FileToken(part.mimeType)
          }
        case .unknown: EmptyView()
        }
      }
    }
    .screenMediaViewer(media, index: $open)
  }

  private var items: [MediaItem] {
    var items: [MediaItem] = []
    for (index, shown) in parts.enumerated() {
      guard case .file(let file) = shown.part, let name = shown.name else { continue }
      items.append(
        MediaItem(
          id: String(index), kind: file.type == .image ? .image : .video, url: source(file),
          mimeType: file.mimeType, name: name, label: name, fallback: name))
    }
    return items
  }

  private func source(_ part: Wire.HistoryMessagePartFile) -> URL? {
    MediaSource.url(mimeType: part.mimeType, data: part.data, uri: part.uri)
  }
}
