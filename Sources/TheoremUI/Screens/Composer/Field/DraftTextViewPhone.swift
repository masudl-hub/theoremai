#if os(iOS)
  import SwiftUI
  import UIKit
  import UniformTypeIdentifiers

  /// The composer's text, which scrolls once it is taller than the field.
  struct DraftTextBox: UIViewRepresentable {
    let editor: DraftEditor
    let draft: ComposerDraft
    let ink: DraftInk
    let label: String
    let maxLines: Int
    @Binding var isFocused: Bool
    @Environment(\.isEnabled) private var isEnabled

    func makeCoordinator() -> DraftFocus { DraftFocus() }

    func makeUIView(context: Context) -> PhoneDraftView { PhoneDraftView.make(editor) }

    func updateUIView(_ text: PhoneDraftView, context: Context) {
      editor.view = text
      editor.onFocus = { [focus = $isFocused] in focus.wrappedValue = $0 }
      editor.ink = ink
      editor.show(draft)
      text.textContainerInset.top = ink.roomInLine / 2
      text.textContainerInset.bottom = ink.roomInLine / 2
      text.isEditable = isEnabled
      text.accessibilityLabel = label
      context.coordinator.follow(isFocused && isEnabled, in: text)
    }

    func sizeThatFits(
      _ size: ProposedViewSize, uiView: PhoneDraftView, context: Context
    ) -> CGSize? {
      let width = size.width.flatMap { $0.isFinite ? $0 : nil } ?? 240
      let most = ink.lineHeight * CGFloat(maxLines)
      return CGSize(
        width: width, height: min(ink.height(of: uiView.textStorage, width: width), most))
    }
  }

  final class PhoneDraftView: UITextView, DraftTextView, UITextViewDelegate {
    private var editor: DraftEditor?
    var onWindow: (() -> Void)?

    static func make(_ editor: DraftEditor) -> PhoneDraftView {
      let view = PhoneDraftView(usingTextLayoutManager: false)
      view.editor = editor
      editor.view = view
      view.delegate = view
      view.backgroundColor = .clear
      view.textContainerInset = .zero
      view.textContainer.lineFragmentPadding = 0
      view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
      return view
    }

    var storage: NSTextStorage? { textStorage }
    var selection: NSRange {
      get { selectedRange }
      set { selectedRange = newValue }
    }
    var isComposing: Bool { markedTextRange != nil }
    var hasFocus: Bool { isFirstResponder }

    func endComposing() { unmarkText() }
    func takeFocus() { becomeFirstResponder() }
    func leaveFocus() { resignFirstResponder() }
    func setTyping(_ attributes: [NSAttributedString.Key: Any]) { typingAttributes = attributes }
    func forgetUndo() { undoManager?.removeAllActions() }
    func replace(_ range: NSRange, with text: NSAttributedString) {
      textStorage.replaceCharacters(in: range, with: text)
      forgetUndo()
    }

    func textViewDidChange(_ textView: UITextView) { editor?.textChanged() }
    func textViewDidChangeSelection(_ textView: UITextView) { editor?.selectionChanged() }
    func textViewDidBeginEditing(_ textView: UITextView) { editor?.onFocus(true) }
    func textViewDidEndEditing(_ textView: UITextView) { editor?.onFocus(false) }

    override func didMoveToWindow() {
      super.didMoveToWindow()
      if window != nil { onWindow?() }
    }

    /// Only a hardware keyboard presses keys: Return on the screen adds a line.
    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
      let isTaken = presses.compactMap(\.key).contains { editor?.press(KeyPress($0)) == true }
      if !isTaken { super.pressesBegan(presses, with: event) }
    }

    // MARK: Copy and paste

    override func copy(_ sender: Any?) {
      guard let copied = editor?.copied() else { return }
      var item: [String: Any] = [UTType.utf8PlainText.identifier: copied.text]
      if let key = copied.key { item[DraftEditor.clipType] = Data(key.utf8) }
      UIPasteboard.general.setItems([item])
    }
    override func cut(_ sender: Any?) {
      copy(sender)
      editor?.insert([])
    }
    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
      if action == #selector(paste(_:)), isEditable, editor?.onFiles != nil,
        UIPasteboard.general.hasImages
      {
        return true
      }
      return super.canPerformAction(action, withSender: sender)
    }
    override func paste(_ sender: Any?) {
      let board = UIPasteboard.general
      if let key = board.data(forPasteboardType: DraftEditor.clipType),
        editor?.paste(key: String(decoding: key, as: UTF8.self)) == true
      {
        return
      }
      if let onFiles = editor?.onFiles {
        let files = board.itemProviders.filter(ComposerFiles.isFile)
        if !files.isEmpty { return onFiles(files) }
      }
      if let text = board.string { editor?.paste(text: text) }
    }
  }

  extension KeyPress {
    @MainActor init(_ key: UIKey) {
      let names: [UIKeyboardHIDUsage: String] = [
        .keyboardReturnOrEnter: "Enter", .keypadEnter: "Enter", .keyboardUpArrow: "ArrowUp",
        .keyboardDownArrow: "ArrowDown", .keyboardEscape: "Escape", .keyboardTab: "Tab",
      ]
      let held = key.modifierFlags
      self.init(
        key: names[key.keyCode] ?? key.charactersIgnoringModifiers,
        code: key.keyCode == .keyboardS ? "KeyS" : "", isCommand: held.contains(.command),
        isControl: held.contains(.control), isShift: held.contains(.shift),
        isOption: held.contains(.alternate))
    }
  }
#endif
