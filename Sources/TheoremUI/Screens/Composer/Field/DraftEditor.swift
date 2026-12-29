import SwiftUI
import TheoremWire

/// The platform's text view, as the field's rules use it.
@MainActor protocol DraftTextView: AnyObject {
  var storage: NSTextStorage? { get }
  var selection: NSRange { get set }
  /// Whether an input method is still composing, as for Japanese or Chinese.
  var isComposing: Bool { get }
  var hasFocus: Bool { get }
  func endComposing()
  func takeFocus()
  func leaveFocus()
  /// Puts `text` in as the person would, so it can be undone.
  func replace(_ range: NSRange, with text: NSAttributedString)
  func setTyping(_ attributes: [NSAttributedString.Key: Any])
  func forgetUndo()
  /// Told when the view gets a window, before which it can take no keys.
  var onWindow: (() -> Void)? { get set }
}

/// The rules of the field, the same on every platform: what it tells, what it takes, and what a key
/// does. The platform's view only forwards to it.
@MainActor final class DraftEditor {
  weak var view: (any DraftTextView)?
  var ink: DraftInk? { didSet { if ink != oldValue { restyle() } } }
  var words: RefWords = { $0.id }
  var drawRef: DrawRef?

  var onChange: (ComposerDraft) -> Void = { _ in }
  var onSelection: (_ selected: String) -> Void = { _ in }
  var onFocus: (Bool) -> Void = { _ in }
  /// Hears each key first. True keeps it from the text.
  var onKey: (KeyPress) -> Bool = { _ in false }
  /// Files pasted in the field, or nil when it takes none.
  var onFiles: (([NSItemProvider]) -> Void)?

  private var recall = DraftRecall()
  private var isWriting = false
  private var selectsNext = false

  /// What the field holds now, an unfinished composition included.
  var held: ComposerDraft {
    view?.storage.map { ComposerDraft(RefAttachment.pieces(of: $0)) } ?? ComposerDraft()
  }

  /// Shows the owner's draft where it is not what the field holds. A composition in progress is
  /// kept: its end tells the owner what the person wrote.
  func show(_ draft: ComposerDraft) {
    guard let view, let storage = view.storage, let ink, !view.isComposing else { return }
    let held = held
    guard held.text != draft.text || held.parts != draft.parts else { return }
    let pieces = draft.pieces(words)
    guard ComposerDraft(pieces) != held else { return }
    isWriting = true
    storage.setAttributedString(ink.write(pieces, drawRef))
    view.setTyping(ink.attributes)
    view.selection = NSRange(
      location: selectsNext ? 0 : storage.length, length: selectsNext ? storage.length : 0)
    view.forgetUndo()
    selectsNext = false
    isWriting = false
    selectionChanged()
  }

  private func restyle() {
    guard let view, let storage = view.storage, let ink else { return }
    if !view.isComposing {
      storage.beginEditing()
      ink.restyle(storage, drawRef)
      storage.endEditing()
    }
    view.setTyping(ink.attributes)
  }

  func textChanged() {
    guard !isWriting else { return }
    if let view, let ink, !view.isComposing { view.setTyping(ink.attributes) }
    onChange(held)
    selectionChanged()
  }

  func selectionChanged() {
    guard !isWriting, let view, let storage = view.storage else { return }
    let range = view.selection
    guard range.length > 0, NSMaxRange(range) <= storage.length else { return onSelection("") }
    onSelection(ComposerDraft(RefAttachment.pieces(of: storage, in: range)).text)
  }

  /// Ends a composition, so that what goes out is what the person sees.
  func commit() {
    guard let view, view.isComposing else { return }
    view.endComposing()
    onChange(held)
  }

  func markSent() { recall.sent(held) }

  func insert(_ pieces: [DraftPiece], over range: NSRange? = nil) {
    guard let view, let storage = view.storage, let ink else { return }
    commit()
    let range = range ?? view.selection
    guard NSMaxRange(range) <= storage.length else { return }
    let text = ink.write(pieces, drawRef)
    view.replace(range, with: text)
    view.setTyping(ink.attributes)
    view.selection = NSRange(location: range.location + text.length, length: 0)
    textChanged()
  }

  /// What a hardware key does. False leaves it to the text.
  func press(_ press: KeyPress) -> Bool {
    // Every key belongs to the input method until its text is done.
    guard let view, !view.isComposing else { return false }
    return onKey(press) || recalls(press)
  }

  private func recalls(_ press: KeyPress) -> Bool {
    guard !press.hasModifier, press.key == "ArrowUp" || press.key == "ArrowDown",
      let view, let length = view.storage?.length
    else { return false }
    let selected = view.selection
    let (starts, ends) = (selected.location == 0, NSMaxRange(selected) == length)
    let isUp = press.key == "ArrowUp"
    // A recalled message is selected whole, which is at both ends, so the next press steps on.
    guard isUp ? starts && (selected.length == 0 || ends) : ends && (selected.length == 0 || starts)
    else { return false }
    guard let next = isUp ? recall.older(than: held) : recall.newer() else { return false }
    selectsNext = !next.text.isEmpty
    show(next)
    selectsNext = false
    onChange(next)
    return true
  }

  // MARK: The pasteboard

  private static var clip: (key: String, pieces: [DraftPiece])?
  /// The pasteboard has only a key: a paste from elsewhere can make no ref.
  nonisolated static let clipType = "ai.theorem.composer-parts"

  /// The selected words, and the key that brings their refs back when there are any.
  func copied() -> (text: String, key: String?)? {
    guard let view, let storage = view.storage, view.selection.length > 0 else { return nil }
    let pieces = RefAttachment.pieces(of: storage, in: view.selection)
    let draft = ComposerDraft(pieces)
    guard draft.parts != nil else { return (draft.text, nil) }
    if let clip = Self.clip, clip.pieces == pieces { return (draft.text, clip.key) }
    let key = UUID().uuidString
    Self.clip = (key, pieces)
    return (draft.text, key)
  }

  func paste(key: String) -> Bool {
    guard let clip = Self.clip, clip.key == key else { return false }
    insert(clip.pieces)
    return true
  }

  func paste(text: String) {
    insert([.text(text.replacingOccurrences(of: "\u{FFFC}", with: ""))])
  }
}

/// Moves the keyboard when the binding asks for it, and not when it only says where it is.
@MainActor final class DraftFocus {
  private var asked: Bool?

  func follow(_ wants: Bool, in view: any DraftTextView) {
    guard wants != asked else { return }
    asked = wants
    view.onWindow = wants ? { [weak self, weak view] in self?.move(wants, view) } : nil
    move(wants, view)
  }

  // The view is being drawn when this is asked, and the move writes the binding, so it waits.
  private func move(_ wants: Bool, _ view: (any DraftTextView)?) {
    Task { @MainActor [weak self, weak view] in
      guard let view, self?.asked == wants, view.hasFocus != wants else { return }
      if wants { view.takeFocus() } else { view.leaveFocus() }
    }
  }
}
