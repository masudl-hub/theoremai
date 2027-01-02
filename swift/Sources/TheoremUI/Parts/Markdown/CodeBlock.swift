import SwiftUI

/// The words a block of code shows.
public struct CodeLabels: Sendable, Hashable {
  public var copy: String
  public var copied: String
  /// What VoiceOver calls a block whose language is not known.
  public var code: String
  /// The title of a change to code. `{language}` stands for the language.
  public var diff: String

  public init(copy: String, copied: String, code: String, diff: String = "{language} diff") {
    self.copy = copy
    self.copied = copied
    self.code = code
    self.diff = diff
  }
}

/// Code with its language, coloured words and a copy button.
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
  private let showsLanguage: Bool
  private let wraps: Bool
  private let folds: Bool
  @State private var isOpen = true
  @State private var pages = CodePages()
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `language` is a fence's word, such as `swift`, or `diff-ts` for a change to a language. It
  /// colours the code even where `showsLanguage` is off. Long lines scroll sideways, unless they
  /// wrap. With `folds`, a press on the language folds code of ten lines or more.
  public init(
    _ code: String, language: String? = nil, labels: CodeLabels, size: Size = .regular,
    showsLanguage: Bool = true, wraps: Bool = false, folds: Bool = false
  ) {
    self.code = code.withPlainNewlines
    self.language = language
    self.labels = labels
    self.size = size
    self.showsLanguage = showsLanguage
    self.wraps = wraps
    self.folds = folds
  }

  public var body: some View {
    let name = CodeName(language)
    let title = showsLanguage ? name.title(labels) : nil
    let folds = self.folds && title != nil && Self.isLong(code)
    VStack(alignment: .leading, spacing: 0) {
      if let title {
        header(title, folds: folds)
        if isOpen || !folds {
          content(name).padding(.bottom, theme.space(3)).transition(.opacity)
        }
      } else {
        HStack(alignment: .top, spacing: 0) {
          content(name).padding(.vertical, theme.syntax.inset)
          // The button's middle is the middle of the first line with its room.
          copy.frame(height: firstLine).padding(.trailing, theme.space(2))
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.syntax.background)
    .clipShape(shape)
    .overlay {
      if let outline = theme.syntax.outline { shape.strokeBorder(outline) }
    }
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(title ?? labels.code)
  }

  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
  }

  /// Whether there is enough code to fold: ten lines or more.
  static func isLong(_ code: String) -> Bool {
    code.utf8.dropLast(code.hasSuffix("\n") ? 1 : 0).lazy.filter { $0 == 0x0a }.prefix(9).count == 9
  }

  private var firstLine: CGFloat {
    theme.type.code.size * growth * theme.type.code.leading + theme.space(6)
  }

  private var copy: some View {
    CopyButton(
      text: code, label: labels.copy, copiedLabel: labels.copied, icon: .copyCode, doneIcon: .check,
      size: 16, side: 28)
  }

  @ViewBuilder private func content(_ name: CodeName) -> some View {
    let pages = pages.pages(of: code, name: name)
    if wraps {
      lines(pages).padding(.horizontal, theme.space(4))
    } else {
      Scroller(axes: .horizontal) { lines(pages).padding(.horizontal, theme.space(4)) }
        .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private func header(_ title: String, folds: Bool) -> some View {
    HStack(spacing: theme.space(2)) {
      if folds {
        Button {
          withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) {
            isOpen.toggle()
          }
        } label: {
          HStack(spacing: theme.space(1.5)) {
            IconView(.chevronForward, size: 12)
              .rotationEffect(.degrees(isOpen ? 90 : 0))
            face(title)
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOpen ? .isSelected : [])
      } else {
        face(title)
      }
      copy
    }
    .padding(.leading, theme.space(4))
    .padding(.trailing, theme.space(2))
  }

  private func face(_ title: String) -> some View {
    Text(verbatim: title)
      .typeStyle(codeTitle)
      .lineLimit(1)
      .foregroundStyle(theme.syntax.comment)
      .frame(maxWidth: .infinity, minHeight: 28, alignment: .leading)
      .padding(.vertical, theme.space(2))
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
    isDiff = lower == "diff" || lower.hasPrefix("diff-")
    shown = name
    grammar = isDiff ? (lower.hasPrefix("diff-") ? String(lower.dropFirst(5)) : nil) : name
  }

  /// What stands over the code, or nil where the fence names no language.
  func title(_ labels: CodeLabels) -> String? {
    guard let shown, shown.lowercased() != "plaintext" else { return nil }
    guard isDiff, let grammar, !grammar.isEmpty else { return isDiff ? "diff" : shown }
    return labels.diff.replacingOccurrences(of: "{language}", with: grammar)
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
