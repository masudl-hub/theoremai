import SwiftUI
import TheoremWire

/// Any JSON as a person reads it, with the JSON itself one press away.
struct ShapedData<Lead: View>: View {
  private let value: JSONValue
  private let title: String
  private let ledKeys: [String]
  private let lead: Lead
  @State private var showsJson = false
  @State private var kept = Kept<Asked, ShapedPayload>()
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
      ShapedPayload(value, ledKeys: ledKeys)
    }
    VStack(alignment: .leading, spacing: theme.space(2)) {
      if payload.isTooLarge {
        caption(title)
        caption(words(.dataLarge, ["size": .string(ShapedPayload.mostSize)]))
        JsonText(payload.json)
      } else {
        heading(payload)
        if payload.isBroken || (showsJson && payload.isStructured) {
          JsonText(payload.json)
        } else {
          VStack(alignment: .leading, spacing: theme.space(3)) {
            lead
            if let node = payload.node { NodeView(node: node) }
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder private func heading(_ payload: ShapedPayload) -> some View {
    let canSwitch = payload.isStructured && !payload.isBroken
    if canSwitch || !title.isEmpty {
      HStack(spacing: theme.space(2)) {
        caption(title)
        Spacer(minLength: 0)
        if canSwitch {
          IconButton(showsJson ? .viewCode : .viewRendered, label: words(.dataJson)) {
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

/// A payload worked out once: how it is drawn, and its JSON.
@MainActor struct ShapedPayload {
  /// JSON past this many characters is not laid out in full.
  static let most = 200_000
  static var mostSize: String {
    Measurement(value: Double(most / 1000), unit: UnitInformationStorage.kilobytes)
      .formatted(
        .measurement(
          width: .abbreviated, usage: .asProvided,
          numberFormatStyle: .number.precision(.fractionLength(0))
        ).locale(Formats.locale))
  }

  let isStructured: Bool
  let isTooLarge: Bool
  /// The rules failed on it, so only its JSON shows.
  let isBroken: Bool
  let json: String
  let node: ShapedNode?

  init(_ raw: JSONValue, ledKeys: [String]) {
    let value = (try? Client.unpacked(raw)) ?? raw
    let structured =
      switch value {
      case .array, .object: true
      default: false
      }
    let json = structured ? (try? Client.json(value)) ?? "" : ""
    isStructured = structured
    isTooLarge =
      json.utf16.count > Self.most
      && ((try? Client.layoutChars(value)) ?? .infinity) > Double(Self.most)
    guard !isTooLarge else {
      (self.json, isBroken, node) = (json, false, nil)
      return
    }
    do {
      node = try Self.left(of: value, without: ledKeys).map { try ShapedNode($0, depth: 0) }
      (self.json, isBroken) = (json, false)
    } catch {
      (self.json, isBroken, node) = (structured ? json : (try? Client.json(value)) ?? "", true, nil)
    }
  }

  private static func left(of value: JSONValue, without keys: [String]) -> JSONValue? {
    guard !keys.isEmpty, case .object(let fields) = value else { return value }
    let left = fields.filter { !keys.contains($0.key) }
    return left.isEmpty ? nil : .object(left)
  }
}

struct JsonText: View {
  private let text: String

  init(_ text: String) {
    let isLong = text.utf16.count > ShapedPayload.most
    self.text = isLong ? "\(text.prefix(ShapedPayload.most))\n…" : text
  }

  var body: some View { CodeBlock(text, language: "json", labels: .screens, size: .small) }
}

private struct NodeView: View {
  let node: ShapedNode
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let shape = VStack(alignment: .leading, spacing: theme.space(1)) {
      content
      if node.more > 0 {
        Text(verbatim: words(.dataMore, ["count": .string(String(node.more))]))
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    if node.depth == 0, arrivesWhole { shape.arrives("data") } else { shape }
  }

  /// Lists and fields ease in one by one. Anything else at the top arrives as one.
  private var arrivesWhole: Bool {
    switch node.shape {
    case .list, .rows, .fields: false
    default: true
    }
  }

  @ViewBuilder private var content: some View {
    switch node.shape {
    case .json(let text): JsonText(text)
    case .none:
      Text(verbatim: words(.dataNone)).typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.textSecondary)
    case .plain(let reading): ReadingView(reading: reading)
    case .tokens(let items):
      FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
        ForEach(Array(items.enumerated()), id: \.offset) { FileToken($1) }
      }
    case .list(let rows):
      Divided(rows) { row in ListRowView(shown: row).arrivesAtTop(node, "row:\(row.id)") }
    case .table(let headers, let rows): DataTable(headers: headers, rows: rows)
    case .rows(let rows):
      Divided(rows) { FoldedView(folded: $0, depth: node.depth, opens: false, isSection: false) }
    case .fields(let fields, let sections):
      VStack(alignment: .leading, spacing: theme.space(2)) {
        if node.depth > 0 { FieldList(fields: fields) }
        if !sections.isEmpty {
          Divided(sections) { section in
            // why: The first section of a payload is usually what was asked for.
            FoldedView(
              folded: section, depth: node.depth,
              opens: node.depth == 0 && section.id == sections.first?.id, isSection: true)
          }
        }
        // why: Beside a section, plain fields mostly repeat the request, so the section leads.
        if node.depth == 0 { FieldList(fields: fields).arrives("fields") }
      }
    case .parts(let parts): PartsView(parts: parts)
    }
  }
}

extension View {
  @ViewBuilder fileprivate func arrivesAtTop(_ node: ShapedNode, _ id: String) -> some View {
    if node.depth == 0 { arrives(id) } else { self }
  }
}

/// Rows with a line between each two.
private struct Divided<Item: Identifiable, Row: View>: View {
  let items: [Item]
  let row: (Item) -> Row
  @Environment(\.theoremTheme) private var theme

  init(_ items: [Item], @ViewBuilder row: @escaping (Item) -> Row) {
    self.items = items
    self.row = row
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
        if index > 0 { Rectangle().fill(theme.colors.border).frame(height: 1) }
        row(item).padding(.vertical, theme.space(1))
      }
    }
  }
}

/// A plain value. In a table it keeps to one line.
private struct ReadingView: View {
  let reading: ShownReading
  var isOneLine = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch reading {
    case .none:
      Text(verbatim: "—").typeStyle(theme.type.body).foregroundStyle(theme.colors.textSecondary)
    case .boolean(let isYes): text(words(isYes ? .dataYes : .dataNo))
    case .text(let words): text(words)
    case .prose(let words):
      if isOneLine {
        text(words)
      } else {
        MarkdownView(words, density: .compact, headingLevelStart: 4, labels: .screens)
      }
    case .link(let address):
      if let url = URL(string: address) {
        Link(destination: url) { text(address).foregroundStyle(theme.colors.textAccent) }
          .buttonStyle(.plain)
      } else {
        text(address)
      }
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
  let fields: [ShownField]
  @Environment(\.theoremTheme) private var theme
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    if !fields.isEmpty {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ForEach(fields) { field in
          let isStacked = typeSize.isAccessibilitySize
          let layout =
            isStacked
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: theme.space(0.5)))
            : AnyLayout(LabelledLayout(gap: theme.space(2)))
          layout {
            Text(verbatim: field.label).typeStyle(theme.type.body)
              .foregroundStyle(theme.colors.textSecondary)
              .fixedSize(horizontal: false, vertical: true)
            switch field.value {
            case .reading(let reading): ReadingView(reading: reading)
            case .node(let node): NodeView(node: node)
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
  let field: ShownField

  func body(content: Content) -> some View {
    if case .reading(let reading) = field.value, !reading.isLink {
      content.accessibilityElement(children: .ignore)
        .accessibilityLabel("\(field.label), \(reading.said)")
    } else {
      content.accessibilityElement(children: .contain)
    }
  }
}

extension ShownReading {
  fileprivate var isLink: Bool { if case .link = self { true } else { false } }

  /// Its words on one line.
  @MainActor fileprivate var said: String {
    switch self {
    case .none: "—"
    case .boolean(let isYes): words(isYes ? .dataYes : .dataNo)
    case .text(let text), .prose(let text), .link(let text): text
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
  let shown: ShownListRow
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let href = shown.row.href, let url = URL(string: href) {
      Link(destination: url) { content(isLink: true) }.buttonStyle(PressableRowStyle())
    } else {
      content(isLink: false).accessibilityElement(children: .combine)
    }
  }

  private func content(isLink: Bool) -> some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: shown.row.title).typeStyle(theme.type.label)
        .foregroundStyle(isLink ? theme.colors.textAccent : theme.colors.text)
      Text(verbatim: shown.row.description).typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
      if !shown.extras.isEmpty || !shown.row.tags.isEmpty {
        FlowLayout(gap: theme.space(2), lineGap: theme.space(1)) {
          ForEach(shown.extras) { extra in
            HStack(alignment: .firstTextBaseline, spacing: theme.space(1)) {
              Text(verbatim: extra.label)
              Text(verbatim: said(extra))
            }
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
          }
          ForEach(Array(shown.row.tags.enumerated()), id: \.offset) { FileToken($1) }
        }
      }
    }
    .multilineTextAlignment(.leading)
    .frame(maxWidth: .infinity, alignment: .leading)
    .contentShape(Rectangle())
  }

  private func said(_ field: ShownField) -> String {
    if case .reading(let reading) = field.value { reading.said } else { "" }
  }
}

private struct DataTable: View {
  let headers: [String]
  let rows: [[ShownReading]]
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
  let folded: FoldedNode
  let depth: Int
  let isSection: Bool
  @State private var isOpen: Bool
  @State private var kept = Kept<JSONValue, ShapedNode?>()
  @Environment(\.theoremTheme) private var theme

  init(folded: FoldedNode, depth: Int, opens: Bool, isSection: Bool) {
    self.folded = folded
    self.depth = depth
    self.isSection = isSection
    _isOpen = State(initialValue: opens)
  }

  var body: some View {
    let view = Disclosure(isExpanded: $isOpen) {
      Group {
        if let node = kept(folded.value, { node }) {
          NodeView(node: node)
        } else {
          JsonText((try? Client.json(folded.value)) ?? "")
        }
      }
      .padding(.leading, isSection ? theme.space(3) : 0)
      .padding(.bottom, theme.space(1))
    } header: {
      FlowLayout(gap: theme.space(2), lineGap: theme.space(1)) {
        Text(verbatim: folded.title).multilineTextAlignment(.leading)
          .typeStyle(isSection ? theme.type.label : theme.type.body)
        ForEach(Array(folded.tags.enumerated()), id: \.offset) { FileToken($1) }
      }
    }
    if depth == 0 { view.arrives("fold:\(folded.id)") } else { view }
  }

  private var node: ShapedNode? {
    try? ShapedNode(folded.value, depth: depth + 1, units: folded.units)
  }
}

/// A list of parts in its own order. One viewer walks every picture and video.
private struct PartsView: View {
  let parts: [Wire.HistoryMessagePart]
  @State private var open: Int?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let media = items
    VStack(alignment: .leading, spacing: theme.space(2)) {
      ForEach(Array(parts.enumerated()), id: \.offset) { index, part in
        switch part {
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
    for (index, part) in parts.enumerated() {
      guard case .file(let file) = part, file.type == .image || file.type == .video else {
        continue
      }
      let isImage = file.type == .image
      let name = words(
        isImage ? .dataImage : .dataVideo, ["index": .string(String(items.count + 1))])
      items.append(
        MediaItem(
          id: String(index), kind: isImage ? .image : .video, url: source(file),
          mimeType: file.mimeType, name: name, label: name, fallback: name))
    }
    return items
  }

  private func source(_ part: Wire.HistoryMessagePartFile) -> URL? {
    MediaSource.url(mimeType: part.mimeType, data: part.data, uri: part.uri)
  }
}
