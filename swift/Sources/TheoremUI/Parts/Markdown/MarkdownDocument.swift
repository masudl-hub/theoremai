import Foundation

/// Markdown that grows. A finished stretch of it is read once, however often the text grows after.
struct MarkdownDocument: Sendable {
  /// A stretch of the source that reads the same whatever comes after it.
  struct Section: Identifiable, Hashable, Sendable {
    /// Where the section starts, in UTF-8. It never changes while the text only grows.
    let id: Int
    let source: String
    let definitions: String
    /// Every name in brackets, which a definition can turn into a link.
    let labels: Set<String>
    var blocks: [MarkdownBlock]
    /// Whether the section can still grow.
    var isOpen = false
  }

  /// Names the language of code whose fence names none.
  typealias LanguageDetector = @Sendable (String) -> String?

  private(set) var sections: [Section] = []
  /// How many sections have been read, for tests.
  private(set) var readCount = 0
  /// The source of every section that is finished.
  private var settled = ""
  private var settledCount = 0
  private var definitions = LinkDefinitions()

  /// Reads `source`. While it streams, half-written marks at its end are held back or closed.
  mutating func update(
    _ source: String, isStreaming: Bool, detectLanguage: LanguageDetector? = nil
  ) {
    let source = source.withPlainNewlines
    if !source.startsWithBytes(of: settled) {
      settled = ""
      settledCount = 0
      definitions = LinkDefinitions()
    }
    let start = source.utf8.index(source.startIndex, offsetBy: settled.utf8.count)
    let cuts = MarkdownSplitter.sections(of: source[start...])
    let finished = isStreaming ? max(0, cuts.count - 1) : cuts.count
    var added: Set<String> = []
    for (offset, cut) in cuts.enumerated() {
      added.formUnion(definitions.collect(from: cut, isGrowing: offset >= finished))
    }

    var next = Array(sections.prefix(settledCount))
    if !added.isEmpty {
      // A definition can come after the text that uses it.
      for index in next.indices where !next[index].labels.isDisjoint(with: added) {
        next[index] = read(next[index].source, id: next[index].id, labels: next[index].labels)
        if let detectLanguage {
          next[index].blocks = next[index].blocks.map { $0.naming(detectLanguage) }
        }
      }
    }
    var id = settled.utf8.count
    for (offset, cut) in cuts.enumerated() {
      let isTail = isStreaming && offset == cuts.count - 1
      let text = isTail ? MarkdownTail.trimmed(String(cut)) : String(cut)
      let index = settledCount + offset
      let labels = LinkLabel.all(in: text)
      if sections.indices.contains(index), sections[index].id == id,
        sections[index].source == text,
        sections[index].definitions == definitions.text(for: labels)
      {
        next.append(sections[index])
      } else {
        next.append(read(text, id: id, labels: labels))
        next[next.count - 1].isOpen = true
      }
      if !isTail, next[next.count - 1].isOpen {
        next[next.count - 1].isOpen = false
        if let detectLanguage {
          next[next.count - 1].blocks = next[next.count - 1].blocks.map {
            $0.naming(detectLanguage)
          }
        }
      }
      id += cut.utf8.count
    }
    sections = next
    for cut in cuts.prefix(finished) { settled += cut }
    settledCount += finished
  }

  private mutating func read(_ source: String, id: Int, labels: Set<String>) -> Section {
    readCount += 1
    let used = definitions.text(for: labels)
    let blocks: [MarkdownBlock]
    if let fence = MarkdownFence(source) {
      blocks = [.code(language: fence.language, text: fence.body)]
    } else {
      blocks = MarkdownReader.blocks(of: used.isEmpty ? source : source + "\n\n" + used)
    }
    return Section(id: id, source: source, definitions: used, labels: labels, blocks: blocks)
  }
}

extension String {
  /// The text with each line ended by one `\n`, which Swift would else read as part of `\r\n`.
  var withPlainNewlines: String {
    guard utf8.contains(0x0d) else { return self }
    return replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
  }

  /// Whether this starts with `other`, byte for byte.
  func startsWithBytes(of other: String) -> Bool {
    let count = other.utf8.count
    guard utf8.count >= count else { return false }
    let same = utf8.withContiguousStorageIfAvailable { mine in
      other.utf8.withContiguousStorageIfAvailable { theirs in
        count == 0 || memcmp(mine.baseAddress!, theirs.baseAddress!, count) == 0
      }
    }
    return (same ?? nil) ?? utf8.starts(with: other.utf8)
  }
}

/// `[name]: address` lines, which a link anywhere in the text can use. The first of a name counts.
private struct LinkDefinitions: Sendable {
  private var lines: [String: (order: Int, line: String)] = [:]

  /// The lines that define `labels`.
  func text(for labels: Set<String>) -> String {
    guard !lines.isEmpty, !labels.isEmpty else { return "" }
    return labels.compactMap { lines[$0] }.sorted { $0.order < $1.order }.map(\.line)
      .joined(separator: "\n")
  }

  /// Adds the definitions in `section`, and returns the names that are new. The last line of a
  /// section that still grows waits until it ends: half an address is another address.
  mutating func collect(from section: Substring, isGrowing: Bool) -> Set<String> {
    guard section.contains("]:") else { return [] }
    var found = section.split(separator: "\n", omittingEmptySubsequences: false)
    if let first = found.first, FenceMark(first) != nil { return [] }
    if isGrowing { found.removeLast() }
    var added: Set<String> = []
    for line in found where line.hasPrefix("[") && !line.hasPrefix("[^") {
      guard let (label, end) = LinkLabel.first(in: line), line[end...].first == ":",
        !line[..<end].dropFirst().contains("["),
        lines[label] == nil
      else { continue }
      lines[label] = (lines.count, String(line))
      added.insert(label)
    }
    return added
  }
}

/// The name in a pair of brackets, as a link and its definition share it.
private enum LinkLabel {
  static func all(in text: String) -> Set<String> {
    var labels: Set<String> = []
    var rest = text[...]
    while let (label, end) = first(in: rest) {
      labels.insert(label)
      rest = rest[end...]
    }
    return labels
  }

  /// The first name that holds no bracket of its own, and where its `]` ends.
  static func first(in text: Substring) -> (label: String, end: Substring.Index)? {
    let bytes = text.utf8
    var start: Substring.Index?
    var index = bytes.startIndex
    while index < bytes.endIndex {
      let next = bytes.index(after: index)
      switch bytes[index] {
      case UInt8(ascii: "\\"):
        index = next < bytes.endIndex ? bytes.index(after: next) : next
        continue
      case UInt8(ascii: "["): start = next
      case UInt8(ascii: "]"):
        if let start {
          let words = text[start..<index].split(whereSeparator: \.isWhitespace)
          return (words.joined(separator: " ").lowercased(), next)
        }
      default: break
      }
      index = next
    }
    return nil
  }
}

/// A section that is one fenced block of code, closed or still open.
struct MarkdownFence {
  let language: String?
  let body: String

  init?(_ source: String) {
    guard let end = source.firstIndex(where: \.isNewline) ?? Optional(source.endIndex),
      let fence = FenceMark(source[..<end])
    else { return nil }
    language = fence.info.split(whereSeparator: \.isWhitespace).first.map(String.init)
    guard end < source.endIndex else {
      body = ""
      return
    }
    var lines = source[source.index(after: end)...]
      .split(separator: "\n", omittingEmptySubsequences: false)
    if let close = lines.firstIndex(where: { fence.isClosed(by: $0) }) {
      // Text after the fence closes belongs to no code: let the reader have the whole section.
      if lines[(close + 1)...].contains(where: { !$0.allSatisfy(\.isWhitespace) }) { return nil }
      lines = Array(lines[..<close])
    } else if lines.last?.isEmpty == true {
      lines.removeLast()
    }
    body = lines.map { fence.unindented($0) }.joined(separator: "\n")
  }
}

/// The marks that open a fenced block.
struct FenceMark {
  let mark: Character
  let count: Int
  let indent: Int
  let info: Substring
  /// A fence inside a list can be indented by any amount.
  private let isNested: Bool

  init?(_ line: Substring, isNested: Bool = false) {
    self.isNested = isNested
    let words = line.drop { $0 == " " }
    indent = line.distance(from: line.startIndex, to: words.startIndex)
    guard isNested || indent <= 3, let first = words.first, first == "`" || first == "~" else { return nil }
    let run = words.prefix { $0 == first }
    guard run.count >= 3 else { return nil }
    mark = first
    count = run.count
    info = words[run.endIndex...]
    if first == "`", info.contains("`") { return nil }
  }

  func isClosed(by line: Substring) -> Bool {
    let words = line.drop { $0 == " " }
    guard isNested || line.distance(from: line.startIndex, to: words.startIndex) <= 3 else {
      return false
    }
    let run = words.prefix { $0 == mark }
    return run.count >= count && words[run.endIndex...].allSatisfy(\.isWhitespace)
  }

  func unindented(_ line: Substring) -> Substring {
    var line = line
    for _ in 0..<indent where line.first == " " { line = line.dropFirst() }
    return line
  }
}

/// Cuts Markdown where nothing after the cut can change what is before it.
enum MarkdownSplitter {
  static func sections(of source: Substring) -> [Substring] {
    var sections: [Substring] = []
    var start = source.startIndex
    var fence: FenceMark?
    var isListOpen = false
    var wasBlank = false
    var hasWords = false
    var index = source.startIndex

    func cut(at end: Substring.Index) {
      if start < end { sections.append(source[start..<end]) }
      start = end
    }

    while index < source.endIndex {
      let end = source.utf8[index...].firstIndex(of: 0x0a)
      let next = end.map { source.utf8.index(after: $0) } ?? source.endIndex
      let line = source[index..<(end ?? source.endIndex)]
      let isBlank = line.utf8.allSatisfy { $0 == 0x20 || $0 == 0x09 || $0 == 0x0d }
      let isIndented = line.first == " " || line.first == "\t"

      if let open = fence {
        if open.isClosed(by: line) {
          fence = nil
          if !isListOpen {
            cut(at: next)
            hasWords = false
          }
        }
      } else if !isBlank {
        let isItem = isListMark(line)
        let opens = FenceMark(line)
        if hasWords, wasBlank, !isIndented, !(isListOpen && isItem) {
          cut(at: index)
          isListOpen = false
          hasWords = false
        } else if hasWords, opens != nil, !isIndented {
          // A fence starts a block of its own, right under a paragraph too.
          cut(at: index)
          isListOpen = false
          hasWords = false
        }
        if !hasWords { isListOpen = isItem }
        fence = opens ?? (isListOpen ? nestedFence(line) : nil)
        hasWords = true
      }
      wasBlank = isBlank
      index = next
    }
    cut(at: source.endIndex)
    return sections
  }

  /// A fence inside a list, at any indent.
  private static func nestedFence(_ line: Substring) -> FenceMark? {
    FenceMark(line, isNested: true)
  }

  private static func isListMark(_ line: Substring) -> Bool {
    let words = line.drop { $0 == " " }
    if let first = words.first, "-*+".contains(first) {
      return words.dropFirst().first?.isWhitespace ?? true
    }
    let digits = words.prefix { $0.isASCII && $0.isNumber }
    guard (1...9).contains(digits.count) else { return false }
    let rest = words[digits.endIndex...]
    guard let mark = rest.first, mark == "." || mark == ")" else { return false }
    return rest.dropFirst().first?.isWhitespace ?? true
  }
}

/// Half-written marks at the end of text that is still coming.
enum MarkdownTail {
  /// Holds back a link, a tick or a tilde that is not closed, and closes emphasis that is open.
  static func trimmed(_ source: String) -> String {
    if let fence = source.split(separator: "\n", maxSplits: 1).first, FenceMark(fence) != nil {
      return source
    }
    let cut = source.lastIndex(of: "\n").map { source.index(after: $0) } ?? source.startIndex
    var tail = String(source[cut...])
    holdLink(&tail)
    holdTicks(&tail)
    if tail.filter({ $0 == "`" }).count % 2 == 0 { closeStars(&tail) }
    closeTildes(&tail)
    return source[..<cut] + tail
  }

  private static func holdLink(_ tail: inout String) {
    guard let bracket = tail.lastIndex(of: "[") else { return }
    let after = tail[bracket...]
    if after.contains("](") ? after.contains(")") : after.contains("] ") || after.hasPrefix("[ ]") {
      return
    }
    if !after.contains("]("), after.contains("]"), !after.hasSuffix("]") { return }
    var end = bracket
    if end > tail.startIndex, tail[tail.index(before: end)] == "!" { end = tail.index(before: end) }
    tail = String(tail[..<end])
  }

  private static func holdTicks(_ tail: inout String) {
    let words = tail.trimmingSuffix("`")
    let count = tail.count - words.count
    guard count > 0, !words.isEmpty else { return }
    if !words.contains(String(repeating: "`", count: count)) { tail = String(words) }
  }

  private static func closeStars(_ tail: inout String) {
    var open: [(start: String.Index, count: Int)] = []
    var index = tail.startIndex
    while let start = tail[index...].firstIndex(of: "*") {
      let run = tail[start...].prefix { $0 == "*" }
      index = run.endIndex
      // A list's own star, and four or more, are no emphasis.
      if run.count > 3 || (start == tail.startIndex && tail[index...].first == " ") { continue }
      if let match = open.lastIndex(where: { $0.count == run.count }) {
        open.remove(at: match)
      } else {
        open.append((start, run.count))
      }
    }
    for mark in open.reversed() {
      let from = tail.index(mark.start, offsetBy: mark.count)
      let words = tail[from...]
      if words.allSatisfy({ $0.isWhitespace || $0 == "*" }) {
        tail = String(tail[..<mark.start])
      } else if words.first?.isWhitespace != true {
        let end = words.lastIndex { !$0.isWhitespace }.map { tail.index(after: $0) }
        tail.insert(
          contentsOf: String(repeating: "*", count: mark.count), at: end ?? tail.endIndex)
      }
    }
  }

  private static func closeTildes(_ tail: inout String) {
    if tail.hasSuffix("~"), !tail.hasSuffix("~~") { tail.removeLast() }
    let count = tail.components(separatedBy: "~~").count - 1
    guard count % 2 == 1 else { return }
    if tail.hasSuffix("~~") { tail.removeLast(2) } else { tail += "~~" }
  }
}

extension String {
  fileprivate func trimmingSuffix(_ mark: Character) -> Substring {
    var words = self[...]
    while words.last == mark { words.removeLast() }
    return words
  }
}
