import Foundation

/// What a stretch of code is, which decides its colour.
enum CodeToken: UInt8, Hashable, Sendable {
  case plain, keyword, string, comment, number, function, type, constant, tag, attribute, property
  case punctuation
}

/// How one family of languages writes its words.
struct CodeGrammar: Sendable {
  enum Shape: Sendable { case words, markup, style, data, prose }

  var shape = Shape.words
  var lineComments: [String] = []
  var blockComment: (open: String, close: String)?
  /// What opens and closes a string. One that spans lines comes before a shorter one.
  var strings: [(mark: String, spansLines: Bool)] = [("\"", false), ("'", false)]
  var keywords: Set<String> = []
  var constants: Set<String> = ["true", "false", "null"]
  /// Whether a word that starts with a capital names a type.
  var capitalsAreTypes = true
  var ignoresCase = false
  /// Characters besides letters and digits that a word can hold.
  var wordMarks: Set<Character> = ["_", "$"]

  /// The grammar of a language, by its name or a common short name. Nil draws plain code.
  static func named(_ name: String?) -> CodeGrammar? {
    guard let name = name?.lowercased() else { return nil }
    return byName[aliases[name] ?? name]
  }

  private static let aliases = [
    "javascript": "js", "jsx": "js", "mjs": "js", "cjs": "js", "typescript": "ts", "tsx": "ts",
    "python": "py", "python3": "py", "shell": "bash", "sh": "bash", "zsh": "bash",
    "console": "bash", "jsonc": "json", "json5": "json", "jsonl": "json", "htm": "html",
    "xml": "html", "svg": "html", "vue": "html", "scss": "css", "less": "css", "yml": "yaml",
    "toml": "yaml", "ini": "yaml", "env": "yaml", "markdown": "md", "mdx": "md", "golang": "go",
    "rs": "rust", "rb": "ruby", "kt": "kotlin", "kts": "kotlin", "c++": "c", "cpp": "c",
    "h": "c", "hpp": "c", "cc": "c", "objective-c": "c", "objc": "c", "cs": "csharp",
    "c#": "csharp", "postgres": "sql", "postgresql": "sql", "mysql": "sql", "sqlite": "sql",
    "docker": "dockerfile", "gql": "graphql", "hack": "php", "pwsh": "powershell",
    "ps1": "powershell",
  ]

  private static func words(_ list: String) -> Set<String> {
    Set(list.split(separator: " ").map(String.init))
  }

  private static func braces(
    _ keywords: String, constants: String = "true false null", strings: [(String, Bool)]? = nil
  ) -> CodeGrammar {
    CodeGrammar(
      lineComments: ["//"], blockComment: ("/*", "*/"),
      strings: strings?.map { (mark: $0.0, spansLines: $0.1) } ?? [("\"", false), ("'", false)],
      keywords: words(keywords), constants: words(constants))
  }

  private static func hashes(
    _ keywords: String, constants: String, strings: [(String, Bool)]? = nil
  ) -> CodeGrammar {
    CodeGrammar(
      lineComments: ["#"],
      strings: strings?.map { (mark: $0.0, spansLines: $0.1) } ?? [("\"", false), ("'", false)],
      keywords: words(keywords), constants: words(constants))
  }

  private static let script =
    "async await break case catch class const continue debugger default delete do else export "
    + "extends finally for from function get if import in instanceof let new of return set static "
    + "super switch this throw try typeof var void while with yield"

  private static let byName: [String: CodeGrammar] = [
    "js": braces(
      script, constants: "true false null undefined NaN Infinity",
      strings: [("`", true), ("\"", false), ("'", false)]),
    "ts": braces(
      script + " abstract any as asserts boolean declare enum implements infer interface is keyof "
        + "module namespace never number object private protected public readonly satisfies string "
        + "symbol type unique unknown override",
      constants: "true false null undefined NaN Infinity",
      strings: [("`", true), ("\"", false), ("'", false)]),
    "swift": braces(
      "actor any as associatedtype async await break case catch class continue default defer deinit "
        + "do else enum extension fallthrough fileprivate final for func guard if import in indirect "
        + "init inout internal is isolated lazy let mutating nonisolated open operator override "
        + "private protocol public repeat rethrows return self Self some static struct subscript "
        + "super switch throw throws try typealias unowned var weak where while",
      constants: "true false nil", strings: [("\"\"\"", true), ("\"", false)]),
    "java": braces(
      "abstract assert boolean break byte case catch char class continue default do double else enum "
        + "extends final finally float for if implements import instanceof int interface long new "
        + "package private protected public record return short static super switch this throw "
        + "throws try var void volatile while",
      strings: [("\"\"\"", true), ("\"", false), ("'", false)]),
    "kotlin": braces(
      "as break class companion continue data do else enum for fun if import in inline interface "
        + "internal is lateinit object open override package private protected public return sealed "
        + "super suspend this throw try typealias val var when while",
      strings: [("\"\"\"", true), ("\"", false), ("'", false)]),
    "go": braces(
      "break case chan const continue default defer else fallthrough for func go goto if import "
        + "interface map package range return select struct switch type var any bool byte error "
        + "float32 float64 int int32 int64 rune string uint",
      constants: "true false nil iota", strings: [("`", true), ("\"", false), ("'", false)]),
    "rust": braces(
      "as async await break const continue crate dyn else enum extern fn for if impl in let loop "
        + "match mod move mut pub ref return self Self static struct super trait type unsafe use "
        + "where while bool char f32 f64 i32 i64 str u8 u32 u64 usize",
      constants: "true false None Some Ok Err", strings: [("\"", true)]),
    "c": braces(
      "alignas auto bool break case catch char class const constexpr continue default delete do "
        + "double else enum explicit extern float for friend goto if inline int long namespace new "
        + "noexcept operator override private protected public register return short signed sizeof "
        + "static struct switch template this throw try typedef typename union unsigned using "
        + "virtual void volatile while",
      constants: "true false nullptr NULL YES NO nil"),
    "csharp": braces(
      "abstract as async await base bool break byte case catch char class const continue decimal "
        + "default do double else enum event extern finally float for foreach get if in int "
        + "interface internal is lock long namespace new object out override params private "
        + "protected public readonly record ref return sealed set static string struct switch this "
        + "throw try typeof using var virtual void while yield"),
    "php": CodeGrammar(
      lineComments: ["//", "#"], blockComment: ("/*", "*/"),
      keywords: words(
        "abstract as break case catch class const continue default do echo else elseif extends "
          + "final finally fn for foreach function if implements interface match namespace new "
          + "private protected public return static switch throw trait try use while")),
    "py": hashes(
      "and as assert async await break class continue def del elif else except finally for from "
        + "global if import in is lambda match nonlocal not or pass raise return try while with "
        + "yield self",
      constants: "True False None",
      strings: [("\"\"\"", true), ("'''", true), ("\"", false), ("'", false)]),
    "ruby": hashes(
      "alias and begin break case class def do else elsif end ensure for if in module next not or "
        + "redo rescue retry return self super then undef unless until when while yield require",
      constants: "true false nil"),
    "bash": hashes(
      "case do done elif else esac exit export fi for function if in local read return set shift "
        + "source then trap unset until while alias cd echo eval exec printf sudo",
      constants: "true false", strings: [("\"", true), ("'", true)]),
    "powershell": hashes(
      "begin break catch continue do else elseif end exit filter finally for foreach function if "
        + "in param process return switch throw try until while",
      constants: "true false null"),
    "dockerfile": hashes(
      "FROM RUN CMD LABEL EXPOSE ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD "
        + "HEALTHCHECK SHELL AS",
      constants: ""),
    "graphql": hashes(
      "directive enum extend fragment implements input interface mutation on query scalar schema "
        + "subscription type union",
      constants: "true false null", strings: [("\"\"\"", true), ("\"", false)]),
    "lua": CodeGrammar(
      lineComments: ["--"],
      keywords: words(
        "and break do else elseif end for function goto if in local not or repeat return then "
          + "until while"), constants: words("true false nil")),
    "sql": CodeGrammar(
      lineComments: ["--"], blockComment: ("/*", "*/"),
      keywords: words(
        "add all alter and any as asc begin between by case check column commit constraint create "
          + "cross database default delete desc distinct drop else end exists foreign from full "
          + "function group having if in index inner insert into is join key left like limit not "
          + "offset on or order outer over partition policy primary references returning right "
          + "rollback select set table then union unique update using values view when where with "
          + "bigint boolean date int integer jsonb numeric serial text timestamp timestamptz uuid "
          + "varchar"), constants: words("true false null"), capitalsAreTypes: false,
      ignoresCase: true),
    "json": CodeGrammar(
      shape: .data, lineComments: ["//"], blockComment: ("/*", "*/"), strings: [("\"", false)],
      capitalsAreTypes: false),
    "yaml": CodeGrammar(
      shape: .data, lineComments: ["#"], constants: words("true false null yes no on off"),
      capitalsAreTypes: false, wordMarks: ["_", "-", ".", "$", "/"]),
    "css": CodeGrammar(
      shape: .style, blockComment: ("/*", "*/"), constants: [], capitalsAreTypes: false,
      wordMarks: ["_", "-", "$", "@"]),
    "html": CodeGrammar(
      shape: .markup, blockComment: ("<!--", "-->"), strings: [("\"", true), ("'", true)],
      constants: [], capitalsAreTypes: false, wordMarks: ["_", "-", ":", ".", "@"]),
    "md": CodeGrammar(shape: .prose, strings: [], constants: [], capitalsAreTypes: false),
  ]
}

/// Reads code line by line, so that code that grows is not read again from its start.
struct CodeScanner: Sendable {
  /// What a line starts inside of.
  enum Carry: Hashable, Sendable {
    case none, comment, tag
    case string(String)
  }

  typealias Span = (token: CodeToken, text: Substring)

  let grammar: CodeGrammar

  /// The parts of one line, and what the next line starts inside of.
  func spans(of line: Substring, from carry: Carry) -> (spans: [Span], carry: Carry) {
    if grammar.shape == .prose { return (prose(line), .none) }
    var walk = Walk(rest: line, isInTag: carry == .tag)
    switch carry {
    case .comment:
      if !walk.close(grammar.blockComment?.close, as: .comment, escapes: false) {
        return (walk.spans, .comment)
      }
    case .string(let mark):
      if !walk.close(mark, as: .string, escapes: true) { return (walk.spans, carry) }
    case .none, .tag: break
    }
    while !walk.rest.isEmpty {
      if let next = step(&walk) { return (walk.spans, next) }
    }
    return (walk.spans, walk.isInTag ? .tag : .none)
  }

  /// Takes one part. Returns what is still open where the line ends inside it.
  private func step(_ walk: inout Walk) -> Carry? {
    let rest = walk.rest
    let first = rest.first!
    if first.isWhitespace {
      walk.take(rest.prefix(while: \.isWhitespace), as: .plain)
      return nil
    }
    if let block = grammar.blockComment, rest.hasPrefix(block.open) {
      walk.open(block.open, as: .comment)
      return walk.close(block.close, as: .comment, escapes: false) ? nil : .comment
    }
    if grammar.lineComments.contains(where: { rest.hasPrefix($0) }), startsComment(walk) {
      walk.take(rest, as: .comment)
      return nil
    }
    if grammar.shape != .markup || walk.isInTag,
      let string = grammar.strings.first(where: { rest.hasPrefix($0.mark) })
    {
      return takeString(string, &walk)
    }
    if first.isASCII, first.isNumber {
      let number = rest.prefix { $0.isLetter || $0.isNumber || $0 == "." || $0 == "_" || $0 == "%" }
      walk.take(number, as: .number)
      return nil
    }
    if isWordStart(first) {
      takeWord(&walk)
      return nil
    }
    if grammar.shape == .markup { return takeMarkup(first, &walk) }
    walk.take(rest.prefix(1), as: .punctuation)
    return nil
  }

  private func takeString(_ string: (mark: String, spansLines: Bool), _ walk: inout Walk) -> Carry?
  {
    let from = walk.spans.count
    walk.open(string.mark, as: .string)
    let isClosed = walk.close(string.mark, as: .string, escapes: true)
    if grammar.shape == .data, isClosed, isKey(walk.rest) {
      for index in from..<walk.spans.count { walk.spans[index].token = .property }
    }
    return isClosed || !string.spansLines ? nil : .string(string.mark)
  }

  private func takeMarkup(_ first: Character, _ walk: inout Walk) -> Carry? {
    if first == "<" {
      walk.isInTag = true
      let mark = walk.rest.prefix { "</!?".contains($0) }
      walk.take(mark, as: .punctuation)
      walk.take(walk.rest.prefix { isWord($0) }, as: .tag)
    } else if first == ">" {
      walk.isInTag = false
      walk.take(walk.rest.prefix(1), as: .punctuation)
    } else {
      walk.take(walk.rest.prefix(1), as: walk.isInTag ? .punctuation : .plain)
    }
    return nil
  }

  private func takeWord(_ walk: inout Walk) {
    let word = walk.rest.prefix { isWord($0) }
    let after = walk.rest[word.endIndex...]
    walk.take(word, as: token(of: String(word), after: after, isInTag: walk.isInTag))
  }

  private func token(of word: String, after: Substring, isInTag: Bool) -> CodeToken {
    let known = grammar.ignoresCase ? word.lowercased() : word
    switch grammar.shape {
    case .markup: return isInTag ? .attribute : .plain
    case .style:
      if word.hasPrefix("@") { return .keyword }
      return isKey(after) ? .property : .plain
    case .data:
      if isKey(after) { return .property }
      return grammar.constants.contains(known.lowercased()) ? .constant : .plain
    case .words, .prose: break
    }
    if grammar.keywords.contains(known) { return .keyword }
    if grammar.constants.contains(known) { return .constant }
    if after.first == "(" { return .function }
    if grammar.capitalsAreTypes, word.first?.isUppercase == true { return .type }
    return .plain
  }

  private func isKey(_ after: Substring) -> Bool {
    let rest = after.drop { $0 == " " }
    return rest.first == ":" || (grammar.shape == .data && rest.first == "=")
  }

  /// `#` inside a word, as in `$#` or a colour, starts no comment.
  private func startsComment(_ walk: Walk) -> Bool {
    guard let last = walk.spans.last?.text.last, grammar.lineComments.contains("#") else {
      return true
    }
    return last.isWhitespace || ";({[".contains(last)
  }

  private func isWord(_ character: Character) -> Bool {
    character.isLetter || character.isNumber || grammar.wordMarks.contains(character)
  }

  private func isWordStart(_ character: Character) -> Bool {
    character.isLetter || (grammar.wordMarks.contains(character) && character != ".")
  }

  private func prose(_ line: Substring) -> [Span] {
    if line.hasPrefix("#") { return [(.keyword, line)] }
    if line.hasPrefix(">") { return [(.comment, line)] }
    if line.hasPrefix("```") || line.hasPrefix("~~~") { return [(.string, line)] }
    return [(.plain, line)]
  }

  /// A line being taken apart from its start.
  private struct Walk {
    var rest: Substring
    var isInTag: Bool
    var spans: [Span] = []

    mutating func take(_ part: Substring, as token: CodeToken) {
      guard !part.isEmpty else { return }
      rest = rest[part.endIndex...]
      if let last = spans.last, last.token == token {
        spans[spans.count - 1].text = part.base[last.text.startIndex..<part.endIndex]
      } else {
        spans.append((token, part))
      }
    }

    mutating func open(_ mark: String, as token: CodeToken) {
      take(rest.prefix(mark.count), as: token)
    }

    /// Takes up to and with `mark`. False where the line ends first.
    mutating func close(_ mark: String?, as token: CodeToken, escapes: Bool) -> Bool {
      guard let mark else { return true }
      var index = rest.startIndex
      while index < rest.endIndex {
        if escapes, rest[index] == "\\" {
          index = rest.index(index, offsetBy: 2, limitedBy: rest.endIndex) ?? rest.endIndex
        } else if rest[index...].hasPrefix(mark) {
          take(rest[..<rest.index(index, offsetBy: mark.count)], as: token)
          return true
        } else {
          index = rest.index(after: index)
        }
      }
      take(rest, as: token)
      return false
    }
  }
}
