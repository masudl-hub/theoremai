import Foundation
import Observation
import Theorem
import TheoremWire

/// A document as the console holds it.
struct HeldDocument: Identifiable {
  /// It follows the document and not its place, so its picture stays when another one goes.
  let id: Int
  let input: Client.EmbeddingInput
  let from: String?

  /// The first part that is not text.
  var media: Client.EmbeddingPart? {
    guard case .object(let input) = input else { return nil }
    return input.parts.first { if case .text = $0 { false } else { true } }
  }

  var text: String {
    switch input {
    case .text(let text): return text
    case .object(let input):
      return input.parts.compactMap { if case .text(let part) = $0 { part.text } else { nil } }
        .joined(separator: " ")
    case .unknown: return ""
    }
  }

  /// What a list calls the document: its text, or the name of its file, or its number.
  @MainActor func name(_ number: Int) -> String {
    let document = Client.NamedDocument(words: text, hasFile: media != nil, from: from)
    return shared(document.words) { try Client.documentName(document, number: Double(number)) }
  }
}

/// A file as a tile shows it.
struct HeldMedia {
  let mimeType: String
  /// The type and the size, for a person to read.
  let detail: String
  /// The picture, when the file is one that travels with the input.
  let url: URL?

  @MainActor init?(_ part: Client.EmbeddingPart?) {
    switch part {
    case .media(let media): self.init(mimeType: media.mimeType, data: media.data)
    case .mediaRef(let held): self.init(mimeType: held.mimeType, data: nil)
    case .text, .unknown, nil: return nil
    }
  }

  @MainActor init?(_ part: Client.EmbeddingMediaPart?) {
    switch part {
    case .media(let media): self.init(mimeType: media.mimeType, data: media.data)
    case .mediaRef(let held): self.init(mimeType: held.mimeType, data: nil)
    case .unknown, nil: return nil
    }
  }

  @MainActor private init(mimeType: String, data: String?) {
    self.mimeType = mimeType
    let size = data.map { Double(Self.byteCount($0)) }
    detail = shared(mimeType) { try Client.inputFileDetail(mimeType, byteLength: size) }
    url =
      mimeType.hasPrefix("image/")
      ? data.flatMap { URL(string: "data:\(mimeType);base64,\($0)") }
      : nil
  }

  /// How many bytes base64 text stands for.
  static func byteCount(_ base64: String) -> Int {
    let padding = base64.utf8.suffix(2).count { $0 == UInt8(ascii: "=") }
    return max(0, base64.utf8.count * 3 / 4 - padding)
  }
}

extension Client.EmbeddingInput {
  /// The input as a person reads it, its fields in the order that the web writes them.
  var json: JSONValue {
    switch self {
    case .text(let text): return .string(text)
    case .unknown(let value): return value
    case .object(let input):
      return ["parts": .array(input.parts.map(\.json))]
    }
  }
}

extension Client.EmbeddingPart {
  fileprivate var json: JSONValue {
    switch self {
    case .text(let part): ["type": "text", "text": .string(part.text)]
    case .media(let part):
      ["type": "media", "mimeType": .string(part.mimeType), "data": .string(part.data)]
    case .mediaRef(let part):
      ["type": "media-ref", "mimeType": .string(part.mimeType), "uri": .string(part.uri)]
    case .unknown(let value): value
    }
  }
}

/// What is wrong with `input`, called `name`, or nil when the profile takes it.
@MainActor func inputIssue(
  _ inputs: [Client.EmbeddingInput], rules: Client.EmbeddingRules, name: String
) -> String? {
  let check = shared(Client.EmbeddingInputCheck?.none) {
    try Client.checkInputs(inputs, rules: rules)
  }
  guard let found = check?.withoutInputs else { return nil }
  return shared(nil) { try Client.inputIssue(found, name: name) }
}

extension Client.EmbeddingInputCheck {
  /// What is wrong, without the files it is wrong with, or nil when nothing is.
  fileprivate var withoutInputs: Self? {
    switch self {
    case .request, .unknown: return nil
    case .unreadable: return self
    case .tooManyInputs(var found):
      found.inputs = []
      return .tooManyInputs(found)
    case .refusedInput(var found):
      found.inputs = []
      return .refusedInput(found)
    case .attachments(var found):
      found.inputs = []
      return .attachments(found)
    }
  }
}

enum SplitChoice: String, CaseIterable {
  case whole, paragraphs, lines, commas, custom
}

/// The documents of the console: the pieces of the typed text, then files and JSON, in that order.
@MainActor @Observable final class EmbeddingDocumentsForm {
  let rules: Client.EmbeddingRules
  var text: String { didSet { if text != oldValue { splitSoon() } } }
  var choice = SplitChoice.paragraphs { didSet { if choice != oldValue { split() } } }
  var separator = "" { didSet { if separator != oldValue { splitSoon() } } }
  private(set) var pieces: [String] = []
  private(set) var added: [HeldDocument] = []
  /// The added documents that are words, by where they came from. The typed text is on screen.
  private(set) var groups: [Client.DocumentGroup] = []
  private(set) var form = RequestForm.fields
  private(set) var isInvalid = false
  private(set) var issue: String?
  private(set) var requests = 0
  /// The files that could not be read.
  private(set) var unreadable: String?
  /// The inputs as JSON, or what the person made of them. It has no value while the fields show.
  private(set) var json = ""

  @ObservationIgnored private var nextId = 0
  /// The added documents that the profile takes. A check sends the whole file to the shared core.
  @ObservationIgnored private var passed: Set<Int> = []
  @ObservationIgnored private var counted: [Int]?
  @ObservationIgnored private var grouped: [Int] = []
  @ObservationIgnored private var waiting: Task<Void, Never>?

  init(
    text: String, documents: [(input: Client.EmbeddingInput, from: String?)],
    rules: Client.EmbeddingRules
  ) {
    self.text = text
    self.rules = rules
    added = documents.map { hold($0.input, from: $0.from) }
    split()
  }

  var count: Int { pieces.count + added.count }
  var inputs: [Client.EmbeddingInput] { pieces.map { .text($0) } + added.map(\.input) }
  var documents: [HeldDocument] {
    pieces.enumerated().map {
      HeldDocument(id: -1 - $0.offset, input: .text($0.element), from: nil)
    }
      + added
  }
  /// Whether the documents can be embedded, and what they still need or how many requests they make.
  var standing: Client.DocumentsStanding {
    shared(.init(isReady: false, note: "")) {
      try Client.documentsStanding(
        .init(isInvalid: isInvalid, count: count, requests: Double(requests), issue: issue))
    }
  }

  func show(_ next: RequestForm) {
    settle()
    isInvalid = false
    form = next
    json = next == .json ? pretty(.array(inputs.map(\.json))) : ""
  }

  func edit(json next: String) {
    json = next
    let read = shared(nil) { try Client.readEmbeddingInputs(next) }
    isInvalid = read == nil
    guard let read else { return }
    text = ""
    added = read.map { hold($0, from: nil) }
    split()
  }

  func add(_ files: [ClientFile]) async {
    unreadable = nil
    let isText = { (file: ClientFile) in
      shared(false) { try Client.readsAsText(name: file.name, type: file.type) }
    }
    let how = how
    let read = files.filter(isText).flatMap { file in
      let text = String(decoding: file.data, as: UTF8.self)
      let whole = text.hasPrefix("\u{FEFF}") ? String(text.dropFirst()) : text
      return shared([]) { try Client.splitText(whole, split: how) }
        .map { hold(.text($0), from: file.name) }
    }
    do {
      let encoded = try await Client.encodeFiles(files.filter { !isText($0) })
      added +=
        read
        + encoded.map { file in
          hold(
            .object(.init(parts: [.media(.init(data: file.data, mimeType: file.mimeType))])),
            from: file.name)
        }
      check()
    } catch {
      unreadable = words(
        .embeddingUnreadable, ["name": .string(files.map(\.name).joined(separator: ", "))])
    }
  }

  func remove(_ ids: Set<Int>) {
    added.removeAll { ids.contains($0.id) }
    check()
  }

  /// Splits text that waits for the typing to stop.
  func settle() { if waiting != nil { split() } }

  private func hold(_ input: Client.EmbeddingInput, from: String?) -> HeldDocument {
    nextId += 1
    return HeldDocument(id: nextId, input: input, from: from)
  }

  private var how: Client.EmbeddingSplit {
    switch choice {
    case .whole: .text(.whole)
    case .paragraphs: .text(.paragraphs)
    case .lines: .text(.lines)
    case .commas: .text(.commas)
    case .custom: .object(.init(separator: separator))
    }
  }

  private func splitSoon() {
    // why: To split a book at each letter would hold the keyboard.
    guard text.utf8.count > 20_000 else { return split() }
    waiting?.cancel()
    waiting = Task { [weak self] in
      try? await Task.sleep(for: .milliseconds(150))
      if !Task.isCancelled { self?.split() }
    }
  }

  private func split() {
    waiting?.cancel()
    waiting = nil
    let (text, how) = (text, how)
    pieces = text.isEmpty ? [] : shared([]) { try Client.splitText(text, split: how) }
    check()
  }

  private func check() {
    group()
    issue = findIssue()
    // why: The number of requests follows how many texts there are and which files, not the words.
    let shape = [pieces.count] + added.map(\.id)
    guard count > 0, shape != counted else { return }
    counted = shape
    let inputs = pieces.map { _ in Client.EmbeddingInput.text("x") } + added.map(\.input)
    requests = shared(0) { try Client.embeddingBatches(inputs, rules: rules).count }
  }

  private func group() {
    let ids = added.map(\.id)
    guard ids != grouped else { return }
    grouped = ids
    let words = added.enumerated().filter { $0.element.media == nil }.map {
      Client.AddedWords(index: $0.offset, from: $0.element.from)
    }
    groups = shared([]) { try Client.documentGroups(words) }
  }

  private func findIssue() -> String? {
    let name = { (at: Int) in words(.embeddingDocument, ["number": .int(at + 1)]) }
    if !pieces.isEmpty {
      var uncapped = rules
      uncapped.maxInputs = nil
      let texts = pieces.map { Client.EmbeddingInput.text($0) }
      if inputIssue(texts, rules: uncapped, name: "") != nil {
        for (at, text) in texts.enumerated() {
          if let found = inputIssue([text], rules: rules, name: name(at)) { return found }
        }
      }
    }
    for (at, document) in added.enumerated() where !passed.contains(document.id) {
      let name = name(pieces.count + at)
      if let found = inputIssue([document.input], rules: rules, name: name) { return found }
      passed.insert(document.id)
    }
    return nil
  }
}

/// The one input that a search sends, as fields or as JSON.
@MainActor @Observable final class EmbeddingQueryForm {
  let rules: Client.EmbeddingRules
  /// The input as text and files. It is nil for an input that fields cannot show.
  private(set) var fields: Client.EmbeddingFields?
  private(set) var json = ""
  private(set) var input: Client.EmbeddingInput?
  private(set) var issue: String?
  private var picked = RequestForm.fields
  /// The files that could not be read.
  private(set) var unreadable: String?
  // What blocks a search is said only after someone tries one.
  private(set) var wasTried = false
  @ObservationIgnored private var waiting: Task<Void, Never>?

  init(_ text: String, rules: Client.EmbeddingRules) {
    self.rules = rules
    fields = Client.EmbeddingFields(text: text, media: [])
    settle()
  }

  var form: RequestForm { fields == nil ? .json : picked }
  var isInvalid: Bool { input == nil }

  func show(_ next: RequestForm) {
    settle()
    picked = next
    if next == .json, let input { json = pretty(input.json) }
  }

  func edit(_ next: Client.EmbeddingFields) {
    fields = next
    // why: A file goes to the shared core whole, which is too much for each letter.
    guard !next.media.isEmpty else { return settle() }
    waiting?.cancel()
    waiting = Task { [weak self] in
      try? await Task.sleep(for: .milliseconds(150))
      if !Task.isCancelled { self?.settle() }
    }
  }

  func edit(json next: String) {
    json = next
    input = shared(nil) { try Client.readEmbeddingInput(next) }
    fields = input.flatMap { input in shared(nil) { try Client.inputFields(input) } }
    check()
  }

  func add(_ files: [ClientFile]) async {
    unreadable = nil
    do {
      let encoded = try await Client.encodeFiles(files)
      guard var next = fields else { return }
      next.media = encoded.map { .media(.init(data: $0.data, mimeType: $0.mimeType)) }
      fields = next
      settle()
    } catch {
      unreadable = words(
        .embeddingUnreadable, ["name": .string(files.map(\.name).joined(separator: ", "))])
    }
  }

  /// Marks a try, and gives the input when nothing is wrong with it.
  func attempt() -> Client.EmbeddingInput? {
    if waiting != nil { settle() }
    wasTried = true
    return issue == nil ? input : nil
  }

  /// What stands between the query and a search of `index`.
  func standing(against index: Client.IndexState) -> Client.RequestStanding {
    shared(.init(isReady: false)) { try Client.searchStanding(index, issue: issue) }
  }

  private func settle() {
    waiting?.cancel()
    waiting = nil
    guard form == .fields, let fields else { return }
    input = shared(nil) { try Client.fieldsInput(fields) }
    check()
  }

  private func check() {
    guard let input else {
      issue = words(.embeddingQueryInvalidJson)
      return
    }
    issue = inputIssue([input], rules: rules, name: words(.embeddingQuery))
  }
}
