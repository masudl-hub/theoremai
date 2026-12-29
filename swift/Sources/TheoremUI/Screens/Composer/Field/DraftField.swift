import SwiftUI
import TheoremWire

/// The text field of the composer: it grows with what is typed, up to eight lines, then scrolls.
struct DraftField: View {
  let editor: DraftEditor
  let draft: ComposerDraft
  let placeholder: String
  let words: RefWords
  var drawRef: DrawRef?
  @Binding var isFocused: Bool
  let onChange: (ComposerDraft) -> Void
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme
  @Environment(\.drawsStill) private var isStill
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    let _ = connect()
    ZStack(alignment: .topLeading) {
      if draft.text.isEmpty {
        Text(verbatim: placeholder)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(1)
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      }
      if isStill {
        // An image can draw no platform view.
        RefText(draft.pieces(words).map(\.still)).lineLimit(8)
      } else {
        DraftTextBox(
          editor: editor, draft: draft, ink: ink, label: placeholder, maxLines: 8,
          isFocused: $isFocused)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .opacity(isEnabled ? 1 : 0.5)
    .layoutValue(key: LineHeight.self, value: ink.lineHeight)
  }

  private func connect() {
    editor.words = words
    editor.drawRef = drawRef
    editor.onChange = onChange
  }

  private var ink: DraftInk {
    DraftInk(
      style: theme.type.body, family: theme.type.family, growth: growth, text: theme.colors.text,
      chip: theme.colors.neutral, scheme: scheme)
  }
}

extension DraftPiece {
  fileprivate var still: RefPart {
    switch self {
    case .text(let run): .text(run)
    case .ref(_, let words): .ref(words)
    }
  }
}

/// A hold on the composer's text field, for an app that writes in it. Keep it in a `@State` and
/// give it to `ComposerOptions.field`.
@MainActor public final class ComposerField {
  weak var editor: DraftEditor?

  public init() {}

  /// Puts `text` where the caret is.
  public func insert(_ text: String) { editor?.insert([.text(text)]) }

  /// Puts a ref and a space where the caret is. The message then carries the ref.
  public func insert(_ ref: Wire.PartRef) {
    guard let editor else { return }
    editor.insert([.ref(ref, words: editor.words(ref)), .text(" ")])
  }

  /// Puts the keyboard in the field.
  public func focus() { editor?.view?.takeFocus() }

  /// What the field holds now.
  public var draft: ComposerDraft { editor?.held ?? ComposerDraft() }
}
