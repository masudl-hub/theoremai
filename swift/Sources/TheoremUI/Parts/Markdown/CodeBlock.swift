import SwiftUI

/// The words a block of code shows.
public struct CodeLabels: Sendable, Hashable {
  public var copy: String
  public var copied: String
  /// What the block is called where its language is not known.
  public var code: String

  public init(copy: String, copied: String, code: String) {
    self.copy = copy
    self.copied = copied
    self.code = code
  }
}

/// Code with its language, coloured words and a copy button. Long lines wrap.
public struct CodeBlock: View {
  public enum Size: Sendable, Hashable {
    case regular
    /// For data beside other text, such as what a tool was given.
    case small
  }

  private let code: String
  private let language: String?
  private let labels: CodeLabels
  private let size: Size
  @State private var isOpen = true
  @State private var pages = CodePages()
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `language` is a fence's word, such as `swift`, or `diff-ts` for a change to a language.
  public init(_ code: String, language: String? = nil, labels: CodeLabels, size: Size = .regular) {
    self.code = code.withPlainNewlines
    self.language = language
    self.labels = labels
    self.size = size
  }

  public var body: some View {
    let name = CodeName(language)
    VStack(alignment: .leading, spacing: 0) {
      header(name)
      if isOpen {
        lines(pages.pages(of: code, name: name))
          .padding(.horizontal, theme.space(4))
          .padding(.bottom, theme.space(3))
          .transition(.opacity)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.syntax.background)
    .clipShape(shape)
    .overlay(shape.strokeBorder(theme.colors.border))
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .contain)
  }

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: theme.radius.container) }

  private func header(_ name: CodeName) -> some View {
    HStack(spacing: theme.space(2)) {
      Button {
        withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) {
          isOpen.toggle()
        }
      } label: {
        HStack(spacing: theme.space(1.5)) {
          IconView(.chevronForward, size: 12)
            .rotationEffect(.degrees(isOpen ? 90 : 0))
          Text(verbatim: name.shown ?? labels.code)
            .typeStyle(codeTitle)
            .lineLimit(1)
        }
        .foregroundStyle(theme.syntax.comment)
        .frame(maxWidth: .infinity, minHeight: 36, alignment: .leading)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityAddTraits(isOpen ? .isSelected : [])
      CopyButton(text: code, label: labels.copy, copiedLabel: labels.copied)
    }
    .padding(.leading, theme.space(4))
    .padding(.trailing, theme.space(2))
    .padding(.vertical, theme.space(0.5))
  }

  private var codeTitle: TypeStyle {
    var style = theme.type.supporting.with(weight: .medium)
    style.isCode = true
    return style
  }

  @ViewBuilder private func lines(_ pages: [CodePage]) -> some View {
    if pages.count > 4 {
      LazyVStack(alignment: .leading, spacing: 0) { rows(pages) }
    } else {
      VStack(alignment: .leading, spacing: 0) { rows(pages) }
    }
  }

  private func rows(_ pages: [CodePage]) -> some View {
    ForEach(pages) {
      CodePageView(page: $0, style: size == .small ? theme.type.codeSmall : theme.type.code)
        .equatable()
    }
  }
}

/// A fence's word, taken apart: `diff-ts` is a change to `ts`.
struct CodeName: Hashable {
  let shown: String?
  let grammar: String?
  let isDiff: Bool

  init(_ word: String?) {
    let word = word?.trimmingCharacters(in: .whitespaces)
    let name = word?.isEmpty == false ? word : nil
    let lower = name?.lowercased() ?? ""
    isDiff = lower == "diff" || lower == "patch" || lower.hasPrefix("diff-")
    shown = name
    grammar = isDiff ? (lower.hasPrefix("diff-") ? String(lower.dropFirst(5)) : nil) : name
  }
}

/// A run of lines that is drawn, and coloured, as one.
struct CodePage: Identifiable, Hashable {
  struct Line: Hashable {
    enum Change: Hashable { case added, removed }
    struct Part: Hashable {
      let token: CodeToken
      let text: String
    }

    let parts: [Part]
    let change: Change?
  }

  let id: Int
  let lines: [Line]
}

/// Code in pages of lines. A page that is full is coloured once, however much code follows.
@MainActor final class CodePages {
  static let size = 40

  private var name: CodeName?
  private var full: [(source: Substring, page: CodePage, carry: CodeScanner.Carry)] = []
  private(set) var readCount = 0

  func pages(of code: String, name: CodeName) -> [CodePage] {
    if name != self.name { full = [] }
    self.name = name
    let scanner = CodeGrammar.named(name.grammar).map(CodeScanner.init)
    var pages: [CodePage] = []
    var index = code.startIndex
    var carry = CodeScanner.Carry.none
    var isSame = true
    while true {
      let end = Self.pageEnd(in: code, from: index)
      let source = code[index..<end]
      let number = pages.count
      let isFull = end < code.endIndex
      if isSame, isFull, full.indices.contains(number), full[number].source == source {
        pages.append(full[number].page)
        carry = full[number].carry
      } else {
        if isSame { full.removeSubrange(min(number, full.count)...) }
        isSame = false
        let page = read(source, id: number, scanner: scanner, isDiff: name.isDiff, carry: &carry)
        pages.append(page)
        if isFull { full.append((source, page, carry)) }
      }
      guard isFull else { return pages }
      index = end
    }
  }

  private static func pageEnd(in code: String, from start: String.Index) -> String.Index {
    var index = start
    for _ in 0..<size {
      guard let line = code.utf8[index...].firstIndex(of: 0x0a) else { return code.endIndex }
      index = code.utf8.index(after: line)
    }
    return index
  }

  private func read(
    _ source: Substring, id: Int, scanner: CodeScanner?, isDiff: Bool,
    carry: inout CodeScanner.Carry
  ) -> CodePage {
    readCount += 1
    var lines: [CodePage.Line] = []
    var text = source
    if text.last?.isNewline == true { text.removeLast() }
    for line in text.split(separator: "\n", omittingEmptySubsequences: false) {
      let change: CodePage.Line.Change? =
        !isDiff ? nil : line.hasPrefix("+") ? .added : line.hasPrefix("-") ? .removed : nil
      // One line of a million characters is data, not code to read.
      guard let scanner, line.utf8.count < 5_000 else {
        lines.append(
          CodePage.Line(parts: [.init(token: .plain, text: String(line))], change: change))
        continue
      }
      let read = scanner.spans(of: line, from: carry)
      carry = read.carry
      lines.append(
        CodePage.Line(
          parts: read.spans.map { .init(token: $0.token, text: String($0.text)) }, change: change))
    }
    return CodePage(id: id, lines: lines)
  }
}

private struct CodePageView: View, Equatable {
  let page: CodePage
  let style: TypeStyle
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  nonisolated static func == (one: CodePageView, other: CodePageView) -> Bool {
    one.page == other.page && one.style == other.style
  }

  var body: some View {
    Text(text)
      .typeStyle(style)
      .textSelection(.enabled)
      .frame(maxWidth: .infinity, alignment: .leading)
      .fixedSize(horizontal: false, vertical: true)
      .multilineTextAlignment(.leading)
  }

  private var text: AttributedString {
    var text = AttributedString()
    for (index, line) in page.lines.enumerated() {
      if index > 0 { text.append(AttributedString("\n")) }
      for part in line.parts {
        var words = AttributedString(part.text)
        words.foregroundColor = color(of: part.token)
        if let change = line.change {
          words.backgroundColor =
            (change == .added ? theme.syntax.added : theme.syntax.removed).color(in: scheme)
        }
        text.append(words)
      }
    }
    return text
  }

  private func color(of token: CodeToken) -> Color {
    let colors = theme.syntax
    let color =
      switch token {
      case .plain: colors.variable
      case .keyword: colors.keyword
      case .string: colors.string
      case .comment: colors.comment
      case .number: colors.number
      case .function: colors.function
      case .type: colors.type
      case .constant: colors.constant
      case .tag: colors.tag
      case .attribute: colors.attribute
      case .property: colors.property
      case .punctuation: colors.punctuation
      }
    return color.color(in: scheme)
  }
}
