import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor @Suite(.serialized) struct EmbeddingConsoleTests {
  private static func described(files: Bool = true, most: Int? = nil) -> String {
    let limit = most.map { #","maxInputs":\#($0)"# } ?? ""
    let accept =
      files
      ? #","attachments":{"accept":["image/png","application/pdf"]},"maxFiles":4,"maxBytes":5000000,"maxTurnBytes":20000000"#
      : ""
    return
      #"{"type":"embedding","identity":{"handle":"search"},"inputs":{"text":true\#(accept)\#(limit)},"observability":{"record":true}}"#
  }

  /// Two groups of vectors, so the space has clusters.
  private nonisolated static func vector(_ at: Int) -> [Double] {
    let near = at.isMultiple(of: 2)
    return (0..<8).map { place -> Double in
      let noise = Double((at * 7 + place * 3) % 5)
      return (place < 4) == near ? 1 + 0.07 * noise : 0.05 * Double(place)
    }
  }

  private nonisolated static func reply(_ body: String, model: String = "gemini-embedding-2")
    -> String
  {
    let input = JSONValue(json: body)?["input"]?.array ?? []
    let list = input.indices.map {
      #"{"index":\#($0),"values":\#(vector($0)),"dimensions":8}"#
    }
    return
      #"{"result":{"model":"\#(model)","embeddings":[\#(list.joined(separator: ","))],"usage":{"inputTokens":\#(input.count * 11),"costUsd":0.0004}}}"#
  }

  private static let text: String = {
    let lines = (1...14).map { at -> String in
      "Paragraph \(at) about \(at.isMultiple(of: 2) ? "cats" : "boats")."
    }
    return (lines + [longWord]).joined(separator: "\n\n")
  }()

  private func rules(_ described: String = described()) throws -> Client.EmbeddingRules {
    try JSONDecoder().decode(Client.EmbeddingInterface.self, from: Data(described.utf8)).inputs
  }

  @Test func documentsAreEmbeddedAndASearchRanksThem() async throws {
    let world = try await ConsoleWorld(Self.described()) { _, body in ("200 OK", Self.reply(body)) }
    let search = EmbeddingController(world.connection)
    let index = EmbeddingIndexController(world.connection)
    let view = TheoremEmbedding(search, index: index, defaultText: Self.text, defaultQuery: "cats")
    let stage = Stage(height: 2_600) { view }
    try await until("the profile") { search.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.says(words(.embeddingReady, ["count": 15, "requests": 1])), "\(stage.said)")
    #expect(stage.element(words(.embeddingSearch)) == nil, "no search before there is an index")
    #expect(stage.press(words(.embeddingIndex)))
    try await until("the index") { index.state.result != nil }
    stage.settle(0.6)
    #expect(world.bodies.first?["input"]?.array?.count == 15)
    #expect(stage.says(words(.embeddingIndexed, ["count": 15])), "\(stage.said)")
    #expect(!stage.says(words(.embeddingMatches)))
    #expect(stage.press(words(.embeddingSearch)))
    try await until("the search") { search.state.result != nil }
    stage.settle(0.6)
    #expect(world.bodies.last?["task"] == "query" && world.bodies.last?["input"] == ["cats"])
    try await until("the ranking") {
      stage.says(words(.embeddingMatchesShown, ["shown": 10, "count": 15]))
    }
    stage.settle(0.3)
    try await drawStage("embedding", stage: stage)
    try await until("the space") { stage.says(words(.embeddingSpaceLabel, ["count": 15])) }
    #expect(stage.press(words(.embeddingList)), "\(stage.said)")
    stage.settle(0.3)
    #expect(stage.says(words(.embeddingWidth, ["dimensions": 8])))
    try await drawStage("embedding-list", stage: stage)
    #expect(world.reports.all.isEmpty)
  }

  @Test func filesPiecesAndJsonBecomeDocuments() async throws {
    let form = EmbeddingDocumentsForm(text: "one\ntwo\n\nthree", documents: [], rules: try rules())
    #expect(form.pieces == ["one\ntwo", "three"])
    form.choice = .lines
    #expect(form.pieces == ["one", "two", "three"])
    form.choice = .custom
    form.separator = "t"
    #expect(form.pieces.count == 3 && form.standing.isReady)
    form.choice = .lines
    await form.add([
      ClientFile(data: Data("\u{FEFF}a\nb".utf8), name: "notes.md", type: "text/markdown"),
      ClientFile(data: try pngPicture(), name: "sky.png", type: "image/png"),
    ])
    #expect(form.added.map(\.from) == ["notes.md", "notes.md", "sky.png"])
    #expect(form.added.first?.text == "a", "the byte order mark goes")
    #expect(form.count == 6 && form.issue == nil)
    #expect(HeldMedia(form.added.last?.media)?.url != nil)
    form.show(.json)
    let json = form.json
    form.edit(json: "[")
    #expect(form.isInvalid && form.standing.note == words(.embeddingInvalidJson) && form.count == 6)
    form.edit(json: json)
    #expect(!form.isInvalid && form.text.isEmpty && form.added.count == 6)
    form.remove(Set(form.added.map(\.id)))
    #expect(form.standing.note == words(.embeddingNoDocuments) && !form.standing.isReady)
  }

  @Test func whatTheProfileRefusesIsNamed() async throws {
    let form = EmbeddingDocumentsForm(
      text: "fine", documents: [], rules: try rules(Self.described(files: false)))
    #expect(form.standing.isReady)
    await form.add([ClientFile(data: try pngPicture(), name: "sky.png", type: "image/png")])
    let name = words(.embeddingDocument, ["number": 2])
    #expect(form.issue?.contains(name) == true && !form.standing.isReady, "\(form.standing.note)")
    form.remove([try #require(form.added.first).id])
    #expect(form.standing.isReady)
    let query = EmbeddingQueryForm("", rules: try rules())
    #expect(!query.wasTried)
    #expect(query.attempt() == nil && query.wasTried && query.issue != nil)
    query.edit(.init(text: "cats", media: []))
    #expect(query.attempt() == .text("cats"))
    query.show(.json)
    query.edit(json: "{")
    #expect(query.fields == nil && query.issue == words(.embeddingQueryInvalidJson))
  }

  @Test func addedFilesAndGroupsDraw() async throws {
    let world = try await ConsoleWorld(Self.described())
    let search = EmbeddingController(world.connection)
    let index = EmbeddingIndexController(world.connection)
    search.follow()
    try await until("the profile") { search.state.iface != nil }
    let picture = try pngPicture().base64EncodedString()
    let documents: [TheoremEmbedding.Document] =
      (1...5).map { .init(input: .text("Line \($0) of the notes. \(longWord)"), from: "notes.md") }
      + [
        .init(
          input: .object(.init(parts: [.media(.init(data: picture, mimeType: "image/png"))])),
          from: "sky.png"),
        .init(
          input: .object(
            .init(parts: [.mediaRef(.init(mimeType: "application/pdf", uri: "files/1"))]))),
      ]
    let view = TheoremEmbedding(search, index: index, defaultText: "", defaultDocuments: documents)
    let stage = Stage(height: 1_600) { view }
    stage.settle(0.3)
    let source = words(.embeddingFromFile, ["name": "notes.md"])
    #expect(stage.says(words(.embeddingMore, ["count": 2])), "\(stage.said)")
    #expect(stage.press(words(.embeddingRemove, ["name": "sky.png"])))
    #expect(stage.element(words(.embeddingRemove, ["name": "sky.png"])) == nil)
    #expect(stage.press(words(.embeddingRemove, ["name": .string(source)])))
    #expect(!stage.says(source))
    try await drawConsole("embedding-files", height: 1_100) { view }
  }

  @Test func aFailedIndexSaysWhy() async throws {
    let world = try await ConsoleWorld(Self.described()) { _, _ in
      ("400 Bad", #"{"error":"The text is too long.","errorKind":"request"}"#)
    }
    let search = EmbeddingController(world.connection)
    let index = EmbeddingIndexController(world.connection)
    let view = TheoremEmbedding(search, index: index, defaultText: "a")
    let stage = Stage(height: 1_600) { view }
    try await until("the profile") { search.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.press(words(.embeddingIndex)))
    try await until("the failure") { index.state.failure != nil }
    stage.settle(0.3)
    #expect(stage.says(try #require(index.state.failure).error))
    #expect(stage.element(words(.embeddingSearch)) == nil)
    try await drawConsole("embedding-failed", height: 1_100, isWide: false) { view }
  }

  @Test func aSearchByAnotherModelAsksForANewIndex() async throws {
    let calls = Heard<String>()
    let world = try await ConsoleWorld(Self.described()) { _, body in
      calls.add(body)
      return ("200 OK", Self.reply(body, model: calls.all.count == 1 ? "one" : "two"))
    }
    let search = EmbeddingController(world.connection)
    let index = EmbeddingIndexController(world.connection)
    let view = TheoremEmbedding(search, index: index, defaultText: "a\n\nb", defaultQuery: "c")
    let stage = Stage(height: 2_000) { view }
    try await until("the profile") { search.state.iface != nil }
    stage.settle(0.3)
    stage.press(words(.embeddingIndex))
    try await until("the index") { index.state.result != nil }
    stage.settle(0.3)
    stage.press(words(.embeddingSearch))
    try await until("the search") { search.state.result != nil }
    stage.settle(0.3)
    #expect(stage.says(words(.embeddingRemodelled)), "\(stage.said)")
    #expect(!stage.says(words(.embeddingMatches)))
    #expect(!stage.press(words(.embeddingSearch)))
  }
}
