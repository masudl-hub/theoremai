import Foundation
import SwiftUI
import Testing

@testable import TheoremUI

extension MarkdownLabels {
  static let test = MarkdownLabels(
    code: CodeLabels(copy: "Copy", copied: "Copied", code: "Code"), task: "Task")
}

private let everything = """
  # Quarterly plan with a title that runs on to a second line

  A paragraph with **bold**, *italic*, ***both***, `inline code`, ~~struck~~ and [a link](https://example.com).

  ## Steps

  1. First, with a nested list:
     - a bullet
     - another, with `code`
       - and one more level
  2. Second
     1. lettered
     2. lettered too
  3. Third

  - [x] Done
  - [ ] Not done

  > A quote on
  > two lines.
  >
  > - with a list

  | Name | Count | Note |
  | :--- | ---: | :---: |
  | Alpha | 1,204 | Fine |
  | A rather long name for a row | 7 | |

  ```swift
  /// Adds.
  func add(_ a: Int, _ b: Int) -> Int {
    let text = "sum \\(a)" // note
    return a + b * 0x1F
  }
  ```

  ---

  ### Third level

  Last words.
  """

private func whole(_ source: String) -> [MarkdownBlock] {
  var document = MarkdownDocument()
  document.update(source, isStreaming: false)
  return document.sections.flatMap(\.blocks)
}

private func depth(_ block: MarkdownBlock) -> Int {
  switch block {
  case .quote(let blocks): 1 + (blocks.map(depth).max() ?? 0)
  case .list(let list): 1 + (list.items.flatMap(\.blocks).map(depth).max() ?? 0)
  default: 1
  }
}

private func words(_ block: MarkdownBlock) -> String {
  switch block {
  case .paragraph(let text), .heading(_, let text): String(text.characters)
  default: ""
  }
}

@Suite struct MarkdownDocumentTests {
  @Test func readsEveryKindOfBlock() {
    let blocks = whole(everything)
    #expect(blocks.count == 11)
    guard case .list(let list) = blocks[3] else { return #expect(Bool(false), "no list") }
    #expect(list.isOrdered && list.items.count == 3)
    guard case .list(let nested) = list.items[0].blocks[1] else {
      return #expect(Bool(false), "no nested list")
    }
    #expect(nested.items.count == 2)
    guard case .list(let tasks) = blocks[4] else { return #expect(Bool(false), "no tasks") }
    #expect(tasks.items.map(\.isDone) == [true, false])
    guard case .table(let table) = blocks[6] else { return #expect(Bool(false), "no table") }
    #expect(table.columns == [.leading, .trailing, .center])
    #expect(table.rows[1].count == 3 && table.rows[1][2].characters.isEmpty)
  }

  /// Sections must read as the whole does, whatever the text is cut into.
  @Test func sectionsReadLikeTheWhole() {
    let sources = [
      everything, "a\n\n    code\n\n    more\n\nb", "- a\n\n- b\n\n\n- c\n\ntext\n\n- d",
      "1. a\n\n   ```\n   x\n\n   y\n   ```\n\n2. b", "text\n```\ncode\n```\nafter",
      "~~~\n```\n~~~",
      "> a\n\n> b", "a\r\n\r\nb\r\n\r\n```js\r\nx\r\n```\r\n",
      "[a]\n\ntext\n\n[a]: https://a.example",
    ]
    for source in sources {
      let one = MarkdownReader.blocks(of: source)
      #expect(whole(source).map(\.kind) == one.map(\.kind), "\(source)")
    }
  }

  @Test func finishedTextIsReadOnce() {
    var document = MarkdownDocument()
    let source = (0..<300).map { "Paragraph \($0) with **bold** words." }.joined(separator: "\n\n")
    var text = ""
    var updates = 0
    for word in source.split(separator: " ", omittingEmptySubsequences: false) {
      text += (text.isEmpty ? "" : " ") + word
      document.update(text, isStreaming: true)
      updates += 1
    }
    document.update(text, isStreaming: false)
    #expect(document.sections.count == 300)
    // Each update reads the open paragraph and at most the one that just ended.
    #expect(document.readCount <= updates + 301)
    let before = document.readCount
    document.update(text, isStreaming: false)
    #expect(document.readCount == before)
  }

  @Test func everyPrefixEndsLikeTheWhole() {
    var document = MarkdownDocument()
    var text = ""
    for character in everything {
      text.append(character)
      document.update(text, isStreaming: true)
    }
    document.update(text, isStreaming: false)
    #expect(document.sections.flatMap(\.blocks) == whole(everything))
  }

  @Test func textThatChangesIsReadAgain() {
    var document = MarkdownDocument()
    document.update("one\n\ntwo\n\nthree", isStreaming: true)
    document.update("uno\n\ntwo", isStreaming: false)
    #expect(document.sections.flatMap(\.blocks).map(words) == ["uno", "two"])
    document.update("", isStreaming: false)
    #expect(document.sections.isEmpty)
  }

  @Test func aBlockOfMarkupShowsItsWords() {
    let page = "<answer>\n  <name>Ana & Bo</name>\n</answer>"
    #expect(whole(page) == [.paragraph(AttributedString(page))])
    let mixed = whole("Before\n\n<div>one</div>\n\n**After**\n\n<p>two</p>")
    #expect(mixed.count == 4)
    #expect(mixed[1] == .paragraph(AttributedString("<div>one</div>")))
    #expect(mixed[3] == .paragraph(AttributedString("<p>two</p>")))
  }

  @Test func dropsUnsafeLinks() {
    let blocks = whole("[a](javascript:alert(1)) [b](https://b.example) [c](data:text/html,x)")
    guard case .paragraph(let text) = blocks[0] else { return #expect(Bool(false)) }
    #expect(text.runs.compactMap(\.link).map(\.absoluteString) == ["https://b.example"])
  }

  @Test func linksReachDefinitionsThatComeLater() {
    var document = MarkdownDocument()
    document.update("See [docs].\n\nMore.\n\nEnd", isStreaming: true)
    document.update(
      "See [docs].\n\nMore.\n\nEnd\n\n[docs]: https://d.example\n", isStreaming: false)
    guard case .paragraph(let text)? = document.sections.first?.blocks.first else {
      return #expect(Bool(false))
    }
    #expect(text.runs.contains { $0.link?.absoluteString == "https://d.example" })
  }

  @Test func namesTheLanguageOfFinishedCodeOnly() {
    var document = MarkdownDocument()
    let detect: MarkdownDocument.LanguageDetector = { _ in "swift" }
    document.update("```\nlet a = 1", isStreaming: true, detectLanguage: detect)
    #expect(document.sections[0].blocks == [.code(language: nil, text: "let a = 1")])
    document.update("```\nlet a = 1\n```", isStreaming: false, detectLanguage: detect)
    #expect(document.sections[0].blocks == [.code(language: "swift", text: "let a = 1")])
  }

  @Test func readsHostileText() {
    let sources = [
      String(repeating: "*", count: 5_000), String(repeating: "[", count: 2_000),
      String(repeating: "> ", count: 200) + "x", String(repeating: "`", count: 999),
      String(repeating: "👩‍👩‍👧‍👦", count: 500), "\u{0}\u{fffd}\u{202e}abc", "|", "||\n|-|", "- ", "#",
      "```",
      String(repeating: "- a\n  ", count: 200),
    ]
    for source in sources {
      var document = MarkdownDocument()
      document.update(source, isStreaming: true)
      document.update(source, isStreaming: false)
      #expect(document.sections.count >= 1)
    }
  }

  /// A phone gives its main thread 1 MB of stack.
  @Test func deepTextFitsTheStackOfAPhone() async {
    let sources = [
      String(repeating: ">", count: 50_000) + " end",
      (0..<400).map { String(repeating: "  ", count: $0) + "- end" }.joined(separator: "\n"),
      String(repeating: "- > ", count: 2_000) + "end",
    ]
    let depths = await withCheckedContinuation { done in
      let thread = Thread {
        done.resume(returning: sources.map { MarkdownReader.blocks(of: $0).map(depth).max() ?? 0 })
      }
      thread.stackSize = 1 << 20
      thread.start()
    }
    // A list and its item are two levels.
    #expect(depths == [9, 9, 12], "\(depths)")
  }

  @Test func aDefinitionReadsAgainOnlyWhatUsesIt() {
    var document = MarkdownDocument()
    let source = (0..<200).map { "Use [n\($0)] here.\n\n[n\($0)]: https://e.example/\($0)\n" }
      .joined(separator: "\n")
    var updates = 0
    for end in stride(from: 24, to: source.count, by: 24) {
      document.update(String(source.prefix(end)), isStreaming: true)
      updates += 1
    }
    document.update(source, isStreaming: false)
    #expect(document.readCount <= updates * 2 + 800, "\(document.readCount) for \(updates)")
    #expect(document.sections.flatMap(\.blocks) == whole(source))
  }

  @Test func aHalfWrittenDefinitionIsNoAddress() {
    var document = MarkdownDocument()
    let source =
      "See [Docs  page].\n\n[docs page]: https://d.example/whole\n\n[docs page]: https://no.example"
    for end in 1...source.count { document.update(String(source.prefix(end)), isStreaming: true) }
    document.update(source, isStreaming: false)
    guard case .paragraph(let text)? = document.sections.first?.blocks.first else {
      return #expect(Bool(false))
    }
    #expect(text.runs.compactMap(\.link).map(\.absoluteString) == ["https://d.example/whole"])
  }

  @Test func onlyKnownSchemesAndHostsOpen() throws {
    let usual = LinkSchemes.usual
    let opens = ["https://a.example", "MAILTO:a@b.example", "/here", "shortcuts://run", "sms:1"]
      .map { usual.opens(URL(string: $0)!) }
    #expect(opens == [true, true, true, false, false])
    let picture = try #require(URL(string: "https://CDN.example/a.png?q=words"))
    #expect(!PictureHosts.only([]).allow(picture))
    #expect(PictureHosts.only(["cdn.example"]).allow(picture))
    #expect(!PictureHosts.only(["example"]).allow(picture))
    #expect(PictureHosts.any.allow(picture))
  }

  /// The network goes to `attacker.example` for these, though the address names no host here.
  @Test(arguments: [
    "https:attacker.example/p", "https:/attacker.example/p", "HTTP:attacker.example/p",
  ])
  func anAddressThatHidesItsHostIsNoPicture(_ address: String) throws {
    let url = try #require(URL(string: address))
    #expect(!PictureHosts.only(["attacker.example"]).allow(url))
    let blocks = MarkdownReader.blocks(of: "![a](\(address))")
    guard case .paragraph(let words)? = blocks.first, blocks.count == 1 else {
      return #expect(Bool(false), "\(blocks)")
    }
    #expect(String(words.characters) == "a")
  }

  @Test func numbersNestedLists() {
    #expect([1, 26, 27, 703].map(ListNumber.letters) == ["a", "z", "aa", "aaa"])
    #expect([4, 9, 1994, 0].map(ListNumber.roman) == ["iv", "ix", "mcmxciv", "0"])
  }

  @Test func findsTheDirectionOfText() {
    #expect(TextDirection.of("123 שלום abc") == .rightToLeft)
    #expect(TextDirection.of("✅ hello مرحبا") == .leftToRight)
    #expect(TextDirection.of("123 — 👍") == nil)
  }
}

extension MarkdownBlock {
  fileprivate var kind: String {
    switch self {
    case .heading(let level, let text): "h\(level) \(String(text.characters))"
    case .paragraph(let text): "p \(String(text.characters))"
    case .code(let language, let text): "code \(language ?? "") \(text)"
    case .quote(let blocks): "quote \(blocks.map(\.kind))"
    case .list(let list): "list \(list.isOrdered) \(list.items.map { $0.blocks.map(\.kind) })"
    case .table(let table): "table \(table.rows.count)"
    case .image(let url, _): "image \(url)"
    case .rule: "rule"
    }
  }
}

@MainActor @Suite struct CodeTests {
  private func tokens(_ line: String, _ language: String) -> [String] {
    CodeScanner(grammar: CodeGrammar.named(language)!)
      .spans(of: line[...], from: .none).spans
      .filter { $0.token != .plain }.map { "\($0.token):\($0.text)" }
  }

  @Test func coloursWords() {
    #expect(
      tokens("const x = foo(\"a\\\"b\", 12); // hi", "tsx")
        == [
          "keyword:const", "punctuation:=", "function:foo", "punctuation:(", "string:\"a\\\"b\"",
          "punctuation:,", "number:12", "punctuation:);", "comment:// hi",
        ])
    #expect(tokens("{\"a\": true, \"b\": \"c\"}", "json").contains("property:\"a\""))
    #expect(tokens("<a href=\"x\">text</a>", "html").contains("tag:a"))
    #expect(tokens("SELECT * from t -- all", "sql").contains("keyword:SELECT"))
    #expect(
      tokens("name: yes # note", "yaml") == [
        "property:name", "punctuation::", "constant:yes", "comment:# note",
      ])
  }

  @Test func everyLetterIsKept() {
    let nasty = "🙂 \"open 'x' `t` /* c */ <a b='1'> 0x1f #no // yes \\ \u{202e} é"
    for language in ["js", "py", "html", "css", "json", "yaml", "md", "sql", "bash", "swift"] {
      let spans = CodeScanner(grammar: CodeGrammar.named(language)!)
        .spans(of: nasty[...], from: .none).spans
      #expect(spans.map { String($0.text) }.joined() == nasty, "\(language)")
    }
  }

  @Test func commentsAndStringsCarryOverLines() {
    let scanner = CodeScanner(grammar: CodeGrammar.named("js")!)
    let first = scanner.spans(of: "a /* open", from: .none)
    #expect(first.carry == .comment)
    let second = scanner.spans(of: "still */ let", from: first.carry)
    #expect(second.carry == .none && second.spans.first?.token == .comment)
    #expect(scanner.spans(of: "x = `tpl", from: .none).carry == .string("`"))
  }

  @Test func fullPagesAreColouredOnce() {
    let pages = CodePages()
    let name = CodeName("swift")
    var code = ""
    for line in 0..<2_000 {
      code += "let value\(line) = \(line)\n"
      if line % 10 == 0 { _ = pages.pages(of: code, name: name) }
    }
    let all = pages.pages(of: code, name: name)
    #expect(all.flatMap(\.lines).count >= 2_000)
    #expect(pages.readCount < 200 + 2 * 2_000 / CodePages.size)
  }

  @Test func codeIsTitledByItsLanguage() {
    let labels = MarkdownLabels.test.code
    let titles = ["swift", "plaintext", "diff", "diff-tsx", ""].map { CodeName($0).title(labels) }
    #expect(titles == ["swift", nil, "diff", "tsx diff", nil])
    #expect(CodeName(nil).title(labels) == nil)
  }

  @Test func onlyLongCodeFolds() {
    let lines = Array(repeating: "x", count: 9).joined(separator: "\n")
    #expect(!CodeBlock.isLong(lines) && !CodeBlock.isLong(lines + "\n"))
    #expect(CodeBlock.isLong(lines + "\nx") && !CodeBlock.isLong(""))
  }

  @Test func readsDiffs() {
    let name = CodeName("diff-ts")
    #expect(name.isDiff && name.grammar == "ts")
    let page = CodePages().pages(of: "+const a = 1\n-let b\n c", name: name)[0]
    #expect(page.lines.map(\.change) == [.added, .removed, nil])
  }
}

@Suite struct MarkdownRowsTests {
  /// A quote sets in by 16, a bullet by 12 and 8 more. Items are 4 apart, with 2 above and below each.
  private func rows(
    _ source: String, _ direction: LayoutDirection = .leftToRight
  ) -> [MarkdownRow] {
    rows(whole(source), direction)
  }

  private func rows(_ blocks: [MarkdownBlock], _ direction: LayoutDirection) -> [MarkdownRow] {
    var rows = MarkdownRows(
      style: .init(isCompact: false, isThought: false, headingLevelStart: 1), quoteInset: 16,
      markerGap: 8, markerSide: 12, letterSize: 10, itemGap: 4, itemInset: 2)
    rows.add(blocks, under: nil, direction: direction)
    return rows.rows
  }

  @Test func aBarRunsFromItsFirstRowToItsLast() {
    let rows = rows("before\n\n> one\n>\n> > two\n>\n> three\n\nafter")
    #expect(rows.map(\.room) == [0, 16, 16, 16, 16])
    #expect(rows.map(\.left) == [0, 16, 32, 16, 0])
    #expect(rows.map { $0.bars.map(\.inset) } == [[], [0], [0, 16], [0], []])
    #expect(rows.map { $0.bars.map(\.top) } == [[], [16], [0, 16], [0], []])
    #expect(rows.map(\.isQuiet) == [false, true, true, true, false])
  }

  @Test func aMarkerStandsByTheFirstRowOfItsItem() {
    let rows = rows("- a\n\n  more\n- - b\n- > c")
    #expect(rows.map { $0.markers.map(\.depth) } == [[0], [], [0, 1], [0]])
    // Each item ends and starts with its own 2, and a list in an item is one more of both.
    #expect(rows.map(\.room) == [2, 12, 10, 10])
    #expect(rows[1].left == 20)
    #expect(rows[2].markers.map(\.before) == [0, 8])
    #expect(rows[2].left == 8)
    #expect(rows[3].bars == [.init(isRightToLeft: false, inset: 20, top: 10)])
    #expect(rows[3].left == 24)
  }

  @Test func anEmptyItemKeepsItsMarker() {
    let items = [[], [.quote([])], [MarkdownBlock.rule]].map {
      MarkdownList.Item(number: 1, isDone: nil, blocks: $0)
    }
    let rows = rows([.list(.init(isOrdered: false, items: items))], .leftToRight)
    #expect(rows.map(\.markers.count) == [1, 1, 1])
    #expect(rows.map(\.room) == [2, 8, 8])
  }

  @Test func eachSideHasItsOwnRoom() {
    let rows = rows("- English\n- عربي\n  - داخلي")
    #expect(rows.map(\.direction) == [.leftToRight, .rightToLeft, .rightToLeft])
    #expect(rows[2].markers.map(\.direction) == [.rightToLeft])
    #expect((rows[2].left, rows[2].right) == (20, 8))
    #expect(self.rows("> 123", .rightToLeft)[0].bars[0].isRightToLeft)
  }

  @Test func onlyAnOuterListOfNumbersTakesTheRoomForThem() {
    var rows = MarkdownRows(
      style: .init(isCompact: false, isThought: false, headingLevelStart: 1), quoteInset: 16,
      markerGap: 8, markerSide: 12, letterSize: 10, numbersRoom: 5, itemGap: 4, itemInset: 2)
    rows.add(whole("1. a\n   1. b\n\n- c"), under: nil, direction: .leftToRight)
    #expect(rows.rows.flatMap { $0.markers.map(\.width) } == [17, 12, 12])
  }

  /// The room that an app gives around its blocks takes the place of Theorem's.
  @MainActor @Test func anAppGivesTheRoomAroundItsBlocks() throws {
    let margins = MarkdownMargins(
      heading: .init(before: 40, after: 3), block: .init(before: 10, after: 20),
      outer: [.top, .bottom], above: 15)
    @MainActor func height(_ margins: MarkdownMargins?) throws -> Int {
      try Snapshot.draw("markdown-margins") {
        MarkdownView("# One\n\nTwo\n\nThree", labels: .test, margins: margins)
      }.light.height / 2
    }
    var tight = margins
    (tight.heading, tight.block) = (.init(before: 0, after: 0), .init(before: 0, after: 0))
    // 25 of the heading's 40 over it, 10 under it, 20 between the two and 20 at the end.
    #expect(try height(margins) - height(tight) == 75)
  }

  /// A view keeps what was opened in it only while its place stays the same.
  @Test func rowsKeepTheirPlaceAsTextComesIn() {
    let source = "- a\n  - b\n\n> c\n>\n> - d"
    let all = rows(source).map(\.id)
    #expect(Set(all).count == all.count)
    #expect(rows(source + "\n> - e").map(\.id).starts(with: all))
  }
}

@MainActor @Suite struct MarkdownPictureTests {
  @Test func everyBlock() throws {
    let shot = try Snapshot.draw("markdown") { MarkdownView(everything, labels: .test) }
    #expect(shot.hasInk)
  }

  @Test func deepQuotesAndLists() throws {
    let source =
      String(repeating: ">", count: 3_000) + " end\n\n"
      + String(repeating: "- > ", count: 200) + "end\n\n"
      + (0..<60).map { String(repeating: "  ", count: $0) + "- item \($0)" }.joined(separator: "\n")
    // why: The drawing's own time. A busy computer makes the time on the clock longer.
    let start = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)
    #expect(try Snapshot.draw("markdown-deep") { MarkdownView(source, labels: .test) }.hasInk)
    // As stacks inside stacks this took over 15 minutes on macOS 15.
    let seconds = Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) - start) / 1e9
    #expect(seconds < 20)
  }

  /// A picture whose address could carry words of the chat waits for a tap.
  @Test func aPictureOnAnUnknownHostIsNotFetched() async throws {
    let fetched = Fetched()
    let source = "![A plant](https://evil.example/a.png?q=words)"
    for (hosts, count) in [(PictureHosts.only([]), 0), (.only(["evil.example"]), 1)] {
      let host = NSHostingView(
        rootView: MarkdownView(source, labels: .test).theoremPictures(from: hosts)
          .environment(\.theoremPictureFetch) { url in
            fetched.add(url)
            throw URLError(.badURL)
          })
      let window = NSWindow(
        contentRect: .init(x: 0, y: 0, width: 300, height: 200), styleMask: [], backing: .buffered,
        defer: true)
      window.contentView = host
      host.layoutSubtreeIfNeeded()
      for _ in 0..<40 where fetched.count <= count { try await Task.sleep(for: .milliseconds(25)) }
      #expect(fetched.count == count)
      window.contentView = nil
    }
  }

  private final class Fetched: @unchecked Sendable {
    private let lock = NSLock()
    private var urls: [URL] = []
    var count: Int { lock.withLock { urls.count } }
    func add(_ url: URL) { lock.withLock { urls.append(url) } }
  }

  @Test func thoughtAndLargeType() throws {
    #expect(
      try Snapshot.draw("markdown-thought") {
        MarkdownView(everything, tone: .thought, headingLevelStart: 3, labels: .test)
      }.hasInk)
    #expect(
      try Snapshot.draw("markdown-huge-type", growth: 2.2) {
        MarkdownView(everything, labels: .test)
      }.hasInk)
  }

  @Test func rightToLeft() throws {
    let source = """
      ## مرحبا بالعالم

      هذا نص **عريض** مع `code` ورابط [هنا](https://example.com).

      1. الأول
      2. الثاني

      > اقتباس

      An English paragraph between them.

      | اسم | عدد |
      | --- | --- |
      | ألف | 1 |
      """
    #expect(try Snapshot.draw("markdown-rtl") { MarkdownView(source, labels: .test) }.hasInk)
  }

  @Test func wideTableAndLongWords() throws {
    let word = String(repeating: "unbreakable", count: 12)
    let head = (1...9).map { "Column \($0)" }.joined(separator: " | ")
    let rule = Array(repeating: "---", count: 9).joined(separator: " | ")
    let row = (1...9).map { "Cell \($0) with words" }.joined(separator: " | ")
    let source =
      "\(word)\n\n| \(head) |\n| \(rule) |\n| \(row) |\n\n```\n\(word)\n```\n\n1000. big\n1001. bigger"
    #expect(try Snapshot.draw("markdown-wide") { MarkdownView(source, labels: .test) }.hasInk)
  }

  @Test func chips() throws {
    let items = (1...12).map {
      CitationItem(
        id: "\($0)",
        title: $0 == 2 ? String(repeating: "A very long title ", count: 9) : "Source \($0)",
        url: URL(string: "https://example.com/\($0)"))
    }
    let shot = try Snapshot.draw("chips") {
      VStack(alignment: .leading, spacing: 16) {
        CitationRow(
          items, label: "Sources", itemLabel: { "\($0), \($1)" }, moreLabel: { "+\($0) more" })
        CitationRow(
          [items[1]], label: "Sources", itemLabel: { "\($0), \($1)" }, moreLabel: { "+\($0)" })
        RefText([
          .text("Compare "), .ref("Annual report.pdf"), .text(" with "), .ref("🙂 Q3"),
          .text(" and tell me what changed since the last time we looked at it, "),
          .ref("a long reference that has to wrap on to the next line"), .text("."),
        ])
      }
    }
    #expect(shot.hasInk)
  }
}
