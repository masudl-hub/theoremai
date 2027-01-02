import Foundation
import TheoremWire

/// What the composer's text field holds: its words and, while it has one, its refs.
public struct ComposerDraft: Sendable, Hashable {
  public var text: String
  /// The words and refs in order, or nil while there is no ref.
  public var parts: [Wire.UserPart]?

  public init(_ text: String = "", parts: [Wire.UserPart]? = nil) {
    self.text = text
    self.parts = parts
  }
}

/// Writes a ref as the words that a person reads.
public typealias RefWords = @Sendable (Wire.PartRef) -> String

/// One run of the field: words, or a ref with the words it shows.
enum DraftPiece: Hashable, Sendable {
  case text(String)
  case ref(Wire.PartRef, words: String)
}

extension ComposerDraft {
  /// The runs to draw. Refs that do not fit the text any more are left out: the text is newer.
  @MainActor func pieces(_ words: RefWords) -> [DraftPiece] {
    guard let parts, !parts.isEmpty else { return text.isEmpty ? [] : [.text(text)] }
    var names: [String: String] = [:]
    for case .ref(let ref) in parts { names[key(ref)] = words(ref) }
    let told = shared("") { try Client.textOfParts(parts, refs: names) }
    guard trimmed(told) == trimmed(text) else { return text.isEmpty ? [] : [.text(text)] }
    return parts.compactMap { part in
      switch part {
      case .text(let run): .text(run.text)
      case .ref(let ref): .ref(ref, words: names[key(ref)] ?? ref.id)
      case .unknown: nil
      }
    }
  }

  /// Two kinds of thing can have the same id.
  private func key(_ ref: Wire.PartRef) -> String { "\(ref.kind):\(ref.id)" }

  private func trimmed(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  init(_ pieces: [DraftPiece]) {
    var (text, parts, hasRef) = ("", [Wire.UserPart](), false)
    for piece in pieces {
      switch piece {
      case .text(let run):
        guard !run.isEmpty else { continue }
        text += run
        if case .text(let last) = parts.last {
          parts[parts.count - 1] = .text(Wire.UserTextPartText(text: last.text + run))
        } else {
          parts.append(.text(Wire.UserTextPartText(text: run)))
        }
      case .ref(let ref, let words):
        hasRef = true
        text += words
        parts.append(.ref(ref))
      }
    }
    self.init(text, parts: hasRef ? parts : nil)
  }
}

/// A key as the shared rules name it, which is as a browser does.
struct KeyPress: Hashable, Sendable {
  var key: String
  var code = ""
  var isCommand = false
  var isControl = false
  var isShift = false
  var isOption = false

  var hasModifier: Bool { isCommand || isControl || isShift || isOption }
}

/// The messages sent from this field, which the up and down arrows step through.
struct DraftRecall {
  private var sent: [ComposerDraft] = []
  private var at: Int?
  private var left = ComposerDraft()

  @MainActor mutating func sent(_ draft: ComposerDraft) {
    let text = draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    sent.append(ComposerDraft(text, parts: shared(draft.parts) { try Client.messageParts(draft.parts) }))
    at = nil
  }

  /// The older message, or nil when there is none to show.
  mutating func older(than now: ComposerDraft) -> ComposerDraft? {
    guard !sent.isEmpty else { return nil }
    if at == nil { left = now }
    let next = at.map { max(0, $0 - 1) } ?? sent.count - 1
    at = next
    return sent[next]
  }

  /// The newer message, then the draft that the arrows left.
  mutating func newer() -> ComposerDraft? {
    guard let now = at else { return nil }
    guard now + 1 < sent.count else {
      at = nil
      return left
    }
    at = now + 1
    return sent[now + 1]
  }
}
