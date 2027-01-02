#if os(macOS)
  import AppKit
  import SwiftUI
  import UniformTypeIdentifiers

  /// The composer's text, in a scroll view that appears once it is taller than the field.
  struct DraftTextBox: NSViewRepresentable {
    let editor: DraftEditor
    let draft: ComposerDraft
    let ink: DraftInk
    let label: String
    let maxLines: Int
    @Binding var isFocused: Bool
    @Environment(\.isEnabled) private var isEnabled

    func makeCoordinator() -> DraftFocus { DraftFocus() }

    func makeNSView(context: Context) -> NSScrollView {
      let text = MacDraftView.make(editor)
      let scroll = NSScrollView()
      scroll.drawsBackground = false
      scroll.hasVerticalScroller = true
      scroll.autohidesScrollers = true
      scroll.scrollerStyle = .overlay
      scroll.documentView = text
      return scroll
    }

    func updateNSView(_ scroll: NSScrollView, context: Context) {
      guard let text = scroll.documentView as? MacDraftView else { return }
      editor.view = text
      editor.onFocus = { [focus = $isFocused] in focus.wrappedValue = $0 }
      editor.ink = ink
      editor.show(draft)
      text.textContainerInset = CGSize(width: 0, height: ink.roomInLine / 2)
      text.isEditable = isEnabled
      text.setAccessibilityLabel(label)
      context.coordinator.follow(isFocused && isEnabled, in: text)
    }

    func sizeThatFits(_ size: ProposedViewSize, nsView: NSScrollView, context: Context) -> CGSize? {
      let width = size.width.flatMap { $0.isFinite ? $0 : nil } ?? 240
      guard let text = (nsView.documentView as? NSTextView)?.textStorage else { return nil }
      let most = ink.lineHeight * CGFloat(maxLines)
      return CGSize(width: width, height: min(ink.height(of: text, width: width), most))
    }
  }

  final class MacDraftView: NSTextView, DraftTextView, NSTextViewDelegate {
    private var editor: DraftEditor?
    var onWindow: (() -> Void)?

    static func make(_ editor: DraftEditor) -> MacDraftView {
      let view = MacDraftView(usingTextLayoutManager: false)
      view.editor = editor
      editor.view = view
      view.delegate = view
      view.drawsBackground = false
      view.isRichText = true
      view.importsGraphics = false
      view.usesFontPanel = false
      view.usesRuler = false
      view.allowsUndo = true
      view.textContainerInset = .zero
      view.textContainer?.lineFragmentPadding = 0
      view.textContainer?.widthTracksTextView = true
      view.isVerticallyResizable = true
      view.autoresizingMask = [.width]
      view.maxSize = CGSize(
        width: CGFloat.greatestFiniteMagnitude, height: .greatestFiniteMagnitude)
      return view
    }

    var storage: NSTextStorage? { textStorage }
    var selection: NSRange {
      get { selectedRange() }
      set { setSelectedRange(newValue) }
    }
    var isComposing: Bool { hasMarkedText() }
    var hasFocus: Bool { window?.firstResponder === self }

    func endComposing() {
      unmarkText()
      inputContext?.discardMarkedText()
    }
    func takeFocus() { window?.makeFirstResponder(self) }
    func leaveFocus() { if hasFocus { window?.makeFirstResponder(nil) } }
    func setTyping(_ attributes: [NSAttributedString.Key: Any]) { typingAttributes = attributes }
    func forgetUndo() { undoManager?.removeAllActions(withTarget: textStorage as Any) }

    func replace(_ range: NSRange, with text: NSAttributedString) {
      guard shouldChangeText(in: range, replacementString: text.string) else { return }
      textStorage?.replaceCharacters(in: range, with: text)
      undoManager?.setActionName("")
    }

    func textDidChange(_ notification: Notification) { editor?.textChanged() }
    func textViewDidChangeSelection(_ notification: Notification) { editor?.selectionChanged() }

    override func becomeFirstResponder() -> Bool {
      let took = super.becomeFirstResponder()
      if took { editor?.onFocus(true) }
      return took
    }
    override func resignFirstResponder() -> Bool {
      let left = super.resignFirstResponder()
      if left { editor?.onFocus(false) }
      return left
    }
    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      if window != nil { onWindow?() }
    }

    override func keyDown(with event: NSEvent) {
      if editor?.press(KeyPress(event)) != true { super.keyDown(with: event) }
    }
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
      if hasFocus, event.type == .keyDown, editor?.press(KeyPress(event)) == true { return true }
      return super.performKeyEquivalent(with: event)
    }

    // MARK: Copy, paste and drop

    private static let parts = NSPasteboard.PasteboardType(DraftEditor.clipType)
    private static let files: [NSPasteboard.PasteboardType] = [.fileURL, .png, .tiff]

    override var writablePasteboardTypes: [NSPasteboard.PasteboardType] { [.string, Self.parts] }
    override var readablePasteboardTypes: [NSPasteboard.PasteboardType] {
      [Self.parts] + (editor?.onFiles == nil ? [] : Self.files) + [.string]
    }
    override func writeSelection(
      to board: NSPasteboard, type: NSPasteboard.PasteboardType
    ) -> Bool {
      guard let copied = editor?.copied() else { return false }
      if type == Self.parts {
        return copied.key.map { board.setString($0, forType: type) } ?? false
      }
      return board.setString(copied.text, forType: .string)
    }
    override func readSelection(
      from board: NSPasteboard, type: NSPasteboard.PasteboardType
    ) -> Bool {
      if type == Self.parts, let key = board.string(forType: type), editor?.paste(key: key) == true
      {
        return true
      }
      if Self.files.contains(type), let onFiles = editor?.onFiles {
        let files = providers(of: board, type)
        guard !files.isEmpty else { return false }
        onFiles(files)
        return true
      }
      guard let text = board.string(forType: .string) else { return false }
      editor?.paste(text: text)
      return true
    }

    private func providers(
      of board: NSPasteboard, _ type: NSPasteboard.PasteboardType
    ) -> [NSItemProvider] {
      if type == .fileURL {
        let options = [NSPasteboard.ReadingOptionKey.urlReadingFileURLsOnly: true]
        let urls = board.readObjects(forClasses: [NSURL.self], options: options) as? [URL] ?? []
        return urls.compactMap { NSItemProvider(contentsOf: $0) }
      }
      guard let data = board.data(forType: type) else { return [] }
      let item = NSItemProvider()
      let kind: UTType = type == .png ? .png : .tiff
      item.registerDataRepresentation(for: kind, visibility: .all) { done in
        done(data, nil)
        return nil
      }
      return [item]
    }
  }

  extension KeyPress {
    init(_ event: NSEvent) {
      let names: [UInt16: String] = [
        36: "Enter", 76: "Enter", 126: "ArrowUp", 125: "ArrowDown", 53: "Escape", 48: "Tab",
      ]
      let held = event.modifierFlags
      self.init(
        key: names[event.keyCode] ?? event.charactersIgnoringModifiers ?? "",
        code: event.keyCode == 1 ? "KeyS" : "", isCommand: held.contains(.command),
        isControl: held.contains(.control), isShift: held.contains(.shift),
        isOption: held.contains(.option))
    }
  }
#endif
