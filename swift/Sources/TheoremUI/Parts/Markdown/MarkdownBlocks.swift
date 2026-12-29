import Foundation

/// One block of parsed Markdown.
indirect enum MarkdownBlock: Hashable, Sendable {
  case heading(level: Int, AttributedString)
  case paragraph(AttributedString)
  case code(language: String?, text: String)
  case quote([MarkdownBlock])
  case list(MarkdownList)
  case table(MarkdownTable)
  case image(url: URL, alt: String)
  case rule
}

extension MarkdownBlock {
  /// The block with a language on each piece of code that had none.
  func naming(_ detect: MarkdownDocument.LanguageDetector) -> MarkdownBlock {
    switch self {
    case .code(nil, let text): return .code(language: detect(text), text: text)
    case .quote(let blocks): return .quote(blocks.map { $0.naming(detect) })
    case .list(var list):
      for index in list.items.indices {
        list.items[index].blocks = list.items[index].blocks.map { $0.naming(detect) }
      }
      return .list(list)
    default: return self
    }
  }

  /// The first words of the block, which say which way it reads.
  var firstWords: AttributedString? {
    switch self {
    case .heading(_, let text), .paragraph(let text): text
    case .quote(let blocks): blocks.lazy.compactMap(\.firstWords).first
    case .list(let list): list.items.lazy.flatMap(\.blocks).compactMap(\.firstWords).first
    case .table(let table): (table.header + table.rows.joined()).first { !$0.characters.isEmpty }
    case .code, .image, .rule: nil
    }
  }
}

struct MarkdownList: Hashable, Sendable {
  struct Item: Hashable, Sendable {
    var number: Int
    /// Whether a task is done, or nil where the item is no task.
    var isDone: Bool?
    var blocks: [MarkdownBlock]
  }

  var isOrdered: Bool
  var items: [Item]
}

struct MarkdownTable: Hashable, Sendable {
  enum Alignment: Hashable, Sendable { case leading, center, trailing }

  var columns: [Alignment]
  var header: [AttributedString]
  var rows: [[AttributedString]]
}

/// Blocks from Foundation's own Markdown reader, which names each run's place but makes no tree.
enum MarkdownReader {
  /// How many quotes, lists and items hold one another. What is deeper joins the last one. Each
  /// level takes stack, of which a phone's main thread has 1 MB, so a few thousand `>` would end
  /// the app.
  static let mostLevels = 16
  /// The same for quotes alone, so that a phone has room left for the words.
  static let mostQuotes = 8

  static func blocks(of source: String) -> [MarkdownBlock] {
    let options = AttributedString.MarkdownParsingOptions(
      interpretedSyntax: .full, failurePolicy: .returnPartiallyParsedIfPossible,
      appliesSourcePositionAttributes: true)
    guard let parsed = try? AttributedString(markdown: source, options: options) else {
      return [.paragraph(AttributedString(source))]
    }
    let text = MarkdownMarks.restored(parsed, from: source)
    let root = Node(kind: nil, identity: 0)
    for (intent, range) in text.runs[\.presentationIntent] {
      guard let intent else {
        // A block of HTML has no place of its own. It shows as the words it is.
        let words = String(text[range].characters).trimmingCharacters(in: .newlines)
        if !words.allSatisfy(\.isWhitespace) {
          root.child(kind: .paragraph, identity: -1 - root.children.count).text =
            AttributedString(words)
        }
        continue
      }
      var node = root
      for part in path(of: intent) {
        node = node.child(kind: part.kind, identity: part.identity)
      }
      node.text.append(text[range])
    }
    return root.children.flatMap { $0.blocks() }
  }

  /// The blocks around a run, outermost first, without those that are too deep.
  private static func path(of intent: PresentationIntent) -> [PresentationIntent.IntentType] {
    var outer: [PresentationIntent.IntentType] = []
    var inner: [PresentationIntent.IntentType] = []
    var quotes = 0
    for part in intent.components.reversed() {
      switch part.kind {
      case .blockQuote:
        quotes += 1
        if quotes <= mostQuotes, outer.count < mostLevels { outer.append(part) }
      case .orderedList, .unorderedList, .listItem:
        if outer.count < mostLevels { outer.append(part) }
      default: inner.append(part)
      }
    }
    return outer + inner
  }

  /// A block being gathered, outermost first.
  private final class Node {
    let kind: PresentationIntent.Kind?
    let identity: Int
    var children: [Node] = []
    var text = AttributedString()

    init(kind: PresentationIntent.Kind?, identity: Int) {
      self.kind = kind
      self.identity = identity
    }

    func child(kind: PresentationIntent.Kind, identity: Int) -> Node {
      // Runs come in reading order, so the one that is open is the last.
      if let last = children.last, last.identity == identity { return last }
      let node = Node(kind: kind, identity: identity)
      children.append(node)
      return node
    }

    func blocks() -> [MarkdownBlock] {
      switch kind {
      case .header(let level): return [.heading(level: level, cleaned(text))]
      case .codeBlock(let hint): return [.code(language: hint, text: plain(text, trimmed: true))]
      case .blockQuote: return [.quote(children.flatMap { $0.blocks() })]
      case .orderedList: return [.list(list(isOrdered: true))]
      case .unorderedList: return [.list(list(isOrdered: false))]
      case .table(let columns): return [.table(table(columns))]
      case .thematicBreak: return [.rule]
      default: return paragraphs() + children.flatMap { $0.blocks() }
      }
    }

    private func list(isOrdered: Bool) -> MarkdownList {
      let items = children.map { item in
        var number = 1
        if case .listItem(let ordinal) = item.kind { number = ordinal }
        var blocks = item.paragraphs() + item.children.flatMap { $0.blocks() }
        let isDone = takeTaskMark(&blocks)
        return MarkdownList.Item(number: number, isDone: isDone, blocks: blocks)
      }
      return MarkdownList(isOrdered: isOrdered, items: items)
    }

    private func table(_ columns: [PresentationIntent.TableColumn]) -> MarkdownTable {
      func cells(_ row: Node) -> [AttributedString] {
        var cells = Array(repeating: AttributedString(), count: columns.count)
        for cell in row.children {
          if case .tableCell(let column) = cell.kind, cells.indices.contains(column) {
            cells[column] = cleaned(cell.text)
          }
        }
        return cells
      }
      var header: [AttributedString] = []
      var rows: [[AttributedString]] = []
      for row in children {
        if case .tableHeaderRow = row.kind { header = cells(row) } else { rows.append(cells(row)) }
      }
      let alignments = columns.map { column -> MarkdownTable.Alignment in
        switch column.alignment {
        case .center: .center
        case .right: .trailing
        default: .leading
        }
      }
      return MarkdownTable(columns: alignments, header: header, rows: rows)
    }

    /// The text of a paragraph, with each picture as a block of its own.
    func paragraphs() -> [MarkdownBlock] {
      var blocks: [MarkdownBlock] = []
      var words = AttributedString()
      func close() {
        let kept = cleaned(words)
        if !kept.characters.allSatisfy(\.isWhitespace) { blocks.append(.paragraph(kept)) }
        words = AttributedString()
      }
      for (url, range) in text.runs[\.imageURL] {
        guard let url, isSafe(url), namesItsHost(url) else {
          words.append(text[range])
          continue
        }
        close()
        blocks.append(.image(url: url, alt: String(text[range].characters)))
      }
      close()
      return blocks
    }
  }

  /// `[ ]` and `[x]` at the start of an item, which Foundation leaves in its words.
  private static func takeTaskMark(_ blocks: inout [MarkdownBlock]) -> Bool? {
    guard case .paragraph(var text)? = blocks.first else { return nil }
    let start = String(text.characters.prefix(4))
    let isDone: Bool
    if start == "[ ] " {
      isDone = false
    } else if start.lowercased() == "[x] " {
      isDone = true
    } else {
      return nil
    }
    text.removeSubrange(text.startIndex..<text.index(text.startIndex, offsetByCharacters: 4))
    blocks[0] = .paragraph(text)
    return isDone
  }

  private static func plain(_ text: AttributedString, trimmed: Bool) -> String {
    var words = String(text.characters)
    if trimmed, words.hasSuffix("\n") { words.removeLast() }
    return words
  }

  /// Text with only what is drawn: its emphasis, its safe links and its line breaks.
  private static func cleaned(_ text: AttributedString) -> AttributedString {
    var cleaned = AttributedString()
    for run in text.runs {
      let words = String(text[run.range].characters)
      let intent = run.inlinePresentationIntent ?? []
      if intent.contains(.inlineHTML), isLineBreak(words) {
        cleaned.append(AttributedString("\n"))
        continue
      }
      var part = AttributedString(words)
      let drawn = intent.intersection([
        .emphasized, .stronglyEmphasized, .code, .strikethrough,
      ])
      if !drawn.isEmpty { part.inlinePresentationIntent = drawn }
      if let link = run.link, isSafe(link) { part.link = link }
      cleaned.append(part)
    }
    return cleaned
  }

  private static func isLineBreak(_ tag: String) -> Bool {
    ["<br>", "<br/>", "<br />"].contains(tag.lowercased())
  }

  /// `https:a.example/p` has no host here, but the network goes to `a.example` for it.
  static func namesItsHost(_ url: URL) -> Bool {
    guard ["http", "https"].contains(url.scheme?.lowercased()) else { return true }
    return !(url.host() ?? "").isEmpty
  }

  /// No link may run a script or carry its own page.
  static func isSafe(_ url: URL) -> Bool {
    guard let scheme = url.scheme?.lowercased() else { return true }
    return !["javascript", "data", "vbscript", "file"].contains(scheme)
  }
}
