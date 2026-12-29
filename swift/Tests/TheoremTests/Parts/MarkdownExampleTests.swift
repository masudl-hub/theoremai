import Foundation
import Testing

@testable import TheoremUI

/// The examples in `swift/examples/markdown.json`, which the web's reader passes too.
@Suite struct MarkdownExampleTests {
  @Test func readsTheSharedExamplesAsTheWebDoes() throws {
    for example in try Examples.read("markdown") {
      let name = try #require(example["name"] as? String)
      var document = MarkdownDocument()
      document.update(try #require(example["source"] as? String), isStreaming: false)
      let read = document.sections.flatMap(\.blocks).map(shape)
      let (got, wanted) = (try Examples.text(read), try Examples.text(Examples.wanted(example, "blocks")))
      #expect(got == wanted, "\(name)")
    }
  }

  @Test func holdsBackHalfWrittenMarksAsTheWebDoes() throws {
    for example in try Examples.read("markdown-tails") {
      let shown = MarkdownTail.trimmed(try #require(example["source"] as? String))
      #expect(shown == Examples.wanted(example, "shown") as? String, "\(example["name"] ?? "")")
    }
  }

  private func shape(_ block: MarkdownBlock) -> [String: Any] {
    switch block {
    case .heading(let level, let text): ["heading": level, "words": runs(text)]
    case .paragraph(let text): ["paragraph": runs(text)]
    case .code(let language, let text):
      ["code": text].merging(language.map { ["language": $0] } ?? [:]) { $1 }
    case .quote(let blocks): ["quote": blocks.map(shape)]
    case .list(let list):
      [
        "list": list.isOrdered ? "numbers" : "bullets",
        "items": list.items.map { item in
          var shown: [String: Any] = ["blocks": item.blocks.map(shape)]
          if list.isOrdered { shown["number"] = item.number }
          if let isDone = item.isDone { shown["isDone"] = isDone }
          return shown
        },
      ]
    case .table(let table):
      [
        "columns": table.columns.map { column in
          switch column {
          case .leading: "left"
          case .center: "center"
          case .trailing: "right"
          }
        },
        "header": table.header.map(runs), "rows": table.rows.map { $0.map(runs) },
      ]
    case .image(let url, let alt): ["picture": url.absoluteString, "alt": alt]
    case .rule: ["rule": true]
    }
  }

  private func runs(_ text: AttributedString) -> [Any] {
    text.runs.map { run -> Any in
      let words = String(text[run.range].characters)
      let intent = run.inlinePresentationIntent ?? []
      let styles: [(InlinePresentationIntent, String)] = [
        (.stronglyEmphasized, "bold"), (.code, "code"), (.emphasized, "italic"),
        (.strikethrough, "struck"),
      ]
      let names = styles.filter { intent.contains($0.0) }.map(\.1)
      if names.isEmpty, run.link == nil { return words }
      var shown: [String: Any] = ["text": words]
      if !names.isEmpty { shown["is"] = names }
      if let link = run.link { shown["link"] = link.absoluteString }
      return shown
    }
  }
}

/// The examples that the web and Swift both pass.
enum Examples {
  static func read(_ name: String) throws -> [[String: Any]] {
    let file = URL(filePath: #filePath).deletingLastPathComponent()
      .appending(path: "../../../examples/\(name).json").standardizedFileURL
    let read = try JSONSerialization.jsonObject(with: Data(contentsOf: file))
    return try #require(read as? [[String: Any]])
  }

  /// What an example says Swift gives: its own answer where one is named, else the web's.
  static func wanted(_ example: [String: Any], _ key: String) -> Any {
    (example["swift"] as? [String: Any])?[key] ?? example[key] as Any
  }

  static func text(_ value: Any) throws -> String {
    let options: JSONSerialization.WritingOptions = [.sortedKeys, .withoutEscapingSlashes]
    return String(
      decoding: try JSONSerialization.data(withJSONObject: value, options: options), as: UTF8.self)
  }
}
