import SwiftUI
import Theorem
import TheoremWire

/// The text field and send button of a call.
public struct LiveComposerBar: View {
  @Binding private var text: String
  private let handle: String
  private let isDisabled: Bool
  private let options: ComposerOptions
  private let onSubmit: (String) -> Void
  @State private var menu = TriggerMenuModel()
  @State private var editor = DraftEditor()
  @State private var parts: [Wire.UserPart]?
  @State private var isFocused = false
  @Environment(\.theoremTheme) private var theme

  /// `handle` names the profile in the empty field. Of `options`, a call uses the placeholder,
  /// focus, field, triggers, refs, empty action and footnote.
  public init(
    text: Binding<String>, handle: String, isDisabled: Bool = false,
    options: ComposerOptions = ComposerOptions(), onSubmit: @escaping (String) -> Void
  ) {
    _text = text
    self.handle = handle
    self.isDisabled = isDisabled
    self.options = options
    self.onSubmit = onSubmit
  }

  public var body: some View {
    let _ = connect()
    VStack(spacing: theme.space(2)) {
      HStack(alignment: .bottom, spacing: theme.space(2)) {
        DraftField(
          editor: editor, draft: ComposerDraft(text, parts: parts), placeholder: placeholder,
          words: options.refWords ?? { $0.id }, drawRef: options.ref,
          isFocused: options.isFocused ?? $isFocused
        ) { draft in
          (text, parts) = (draft.text, draft.parts)
          menu.read(options.triggers)
        }
        .padding(.vertical, theme.space(1))
        .padding(.leading, theme.space(1))
        if isEmpty, let own = options.emptyAction {
          own
        } else {
          SendButton(isOff: isDisabled || isEmpty) { submit() }
        }
      }
      .padding(theme.space(3))
      .background {
        RoundedRectangle(cornerRadius: theme.radius.chat, style: .circular).fill(
          theme.colors.popover
        )
        .themeShadow(theme.shadows.low)
      }
      .overlay(alignment: .topLeading) {
        TriggerMenu(menu: menu).alignmentGuide(.top) { [gap = theme.space(1)] in $0[.bottom] + gap }
      }
      .zIndex(1)
      if let footnote = options.footnote { Footnote { footnote } }
    }
    .disabled(isDisabled)
  }

  private var isEmpty: Bool { text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  private var placeholder: String {
    options.placeholder ?? words(.composerPlaceholder, ["handle": .string(handle)])
  }

  private func connect() {
    options.field?.editor = editor
    menu.editor = editor
    editor.onSelection = { [menu, options] _ in menu.read(options.triggers) }
    editor.onKey = { [menu] press in
      if menu.press(press) { return true }
      guard press.key == "Enter", !press.isShift else { return false }
      submit()
      return true
    }
  }

  private func submit() {
    editor.commit()
    let typed = editor.view == nil ? text : editor.held.text
    let said = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !said.isEmpty, !isDisabled else { return }
    editor.markSent()
    onSubmit(said)
    (text, parts) = ("", nil)
  }
}
