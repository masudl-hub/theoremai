import SwiftUI
import TheoremWire

/// Something a trigger offers.
public struct ComposerSuggestion: Identifiable, Sendable, Hashable {
  /// What choosing it puts in the message.
  public enum Insertion: Sendable, Hashable {
    /// Plain words.
    case text(String)
    /// A pill that points at something of the app's.
    case ref(Wire.PartRef)
  }

  public var id: String
  public var label: String
  /// A second line, in quieter text.
  public var detail: String?
  public var inserts: Insertion

  public init(id: String, label: String, detail: String? = nil, inserts: Insertion) {
    self.id = id
    self.label = label
    self.detail = detail
    self.inserts = inserts
  }

  /// A suggestion that puts `ref` in the message as a pill.
  public init(_ ref: Wire.PartRef, label: String, detail: String? = nil) {
    self.init(id: "\(ref.kind):\(ref.id)", label: label, detail: detail, inserts: .ref(ref))
  }
}

/// A character that opens a list of suggestions as the person types, such as `@` or `/`.
public struct ComposerTrigger: Sendable {
  public var character: Character
  /// What the list is called for VoiceOver.
  public var label: String?
  /// The line when nothing matches. Without it, a trigger that takes spaces shows no empty list.
  public var emptyText: String?
  /// The line while the first answer is on its way.
  public var searchingText: String?
  /// Whether the words after the character can have spaces. The list then stays to the end of the
  /// line, up to 64 characters.
  public var takesSpaces: Bool
  /// What fits the typed words. They are empty right after the character.
  public var search: @Sendable (_ query: String) async -> [ComposerSuggestion]

  public init(
    _ character: Character, label: String? = nil, emptyText: String? = nil,
    searchingText: String? = nil, takesSpaces: Bool = false,
    search: @escaping @Sendable (_ query: String) async -> [ComposerSuggestion]
  ) {
    self.character = character
    self.label = label
    self.emptyText = emptyText
    self.searchingText = searchingText
    self.takesSpaces = takesSpaces
    self.search = search
  }

  /// The words typed after the character, when the caret is still in them.
  func query(in text: String, caret: Int) -> (range: NSRange, words: String)? {
    let whole = text as NSString
    guard caret <= whole.length else { return nil }
    let before = whole.substring(to: caret)
    guard let at = before.lastIndex(of: character) else { return nil }
    if at > before.startIndex, !before[before.index(before: at)].isWhitespace { return nil }
    let words = String(before[before.index(after: at)...])
    guard !words.contains(where: { $0.isNewline || $0 == "\u{FFFC}" }) else { return nil }
    guard takesSpaces ? words.count <= 64 : !words.contains(where: \.isWhitespace) else {
      return nil
    }
    let range = NSRange(at..., in: before)
    return (NSRange(location: range.location, length: caret - range.location), words)
  }
}

/// The open list of a trigger.
@MainActor @Observable final class TriggerMenuModel {
  private(set) var open: ComposerTrigger?
  private(set) var found: [ComposerSuggestion] = []
  private(set) var isSearching = false
  private(set) var picked = 0
  @ObservationIgnored private var range = NSRange(location: 0, length: 0)
  @ObservationIgnored private var query: String?
  @ObservationIgnored private var closedAt: Int?
  @ObservationIgnored private var search: Task<Void, Never>?
  @ObservationIgnored weak var editor: DraftEditor?
  /// How long the typing must rest before a search starts.
  @ObservationIgnored var rest: Duration = .milliseconds(150)

  var isShown: Bool {
    guard let open else { return false }
    return !found.isEmpty || isSearching || !open.takesSpaces || open.emptyText != nil
  }

  /// Reads the field after an edit or a move of the caret.
  func read(_ triggers: [ComposerTrigger]) {
    guard let view = editor?.view, let text = view.storage?.string, !view.isComposing,
      view.selection.length == 0
    else { return close() }
    let caret = view.selection.location
    let hits = triggers.compactMap { trigger in
      trigger.query(in: text, caret: caret).map { (trigger, $0) }
    }
    guard let (trigger, hit) = hits.max(by: { $0.1.range.location < $1.1.range.location }) else {
      closedAt = nil
      return close()
    }
    guard closedAt != hit.range.location else { return close() }
    closedAt = nil
    range = hit.range
    guard open?.character != trigger.character || query != hit.words else { return }
    let isNew = open?.character != trigger.character
    (open, query, picked) = (trigger, hit.words, 0)
    if isNew { found = [] }
    ask(trigger, hit.words, after: isNew ? .zero : rest)
  }

  private func ask(_ trigger: ComposerTrigger, _ words: String, after wait: Duration) {
    search?.cancel()
    isSearching = true
    search = Task { [weak self] in
      if wait > .zero { try? await Task.sleep(for: wait) }
      if Task.isCancelled { return }
      let found = await trigger.search(words)
      guard !Task.isCancelled, let self else { return }
      self.found = found
      (picked, isSearching) = (0, false)
      guard isShown else { return }
      let none = trigger.emptyText ?? TheoremUI.words(.astryxChatTriggerMenuNoResults)
      say(found.first?.label ?? none)
    }
  }

  func close() {
    search?.cancel()
    guard open != nil else { return }
    (open, query, found, isSearching, picked) = (nil, nil, [], false, 0)
  }

  /// What a key does while the list is open. False leaves it to the field.
  func press(_ press: KeyPress) -> Bool {
    guard isShown, !press.isCommand, !press.isControl, !press.isOption else { return false }
    switch press.key {
    case "ArrowDown" where !found.isEmpty: move(by: 1)
    case "ArrowUp" where !found.isEmpty: move(by: -1)
    case "Enter" where !found.isEmpty && !press.isShift: choose(found[picked])
    case "Tab" where !found.isEmpty && !press.isShift: choose(found[picked])
    case "Escape":
      closedAt = range.location
      close()
    default: return false
    }
    return true
  }

  private func move(by step: Int) {
    picked = (picked + step + found.count) % found.count
    say(found[picked].label)
  }

  /// VoiceOver stays in the field, so it is told where the list is.
  private func say(_ text: String) { AccessibilityNotification.Announcement(text).post() }

  func choose(_ suggestion: ComposerSuggestion) {
    let range = range
    close()
    guard let editor else { return }
    switch suggestion.inserts {
    case .text(let text): editor.insert([.text(text)], over: range)
    case .ref(let ref):
      // The space keeps what is typed next apart from the pill.
      editor.insert([.ref(ref, words: editor.words(ref)), .text(" ")], over: range)
    }
  }
}

/// The list of suggestions, over the composer.
struct TriggerMenu: View {
  let menu: TriggerMenuModel
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let open = menu.open, menu.isShown {
      let shape = RoundedRectangle(cornerRadius: theme.radius.container)
      Group {
        if menu.found.isEmpty {
          Text(
            verbatim: menu.isSearching
              ? open.searchingText ?? words(.astryxChatTriggerMenuSearching)
              : open.emptyText ?? words(.astryxChatTriggerMenuNoResults)
          )
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .padding(theme.space(3))
          .frame(maxWidth: .infinity, alignment: .leading)
        } else {
          ViewThatFits(in: .vertical) {
            rows
            ScrollViewReader { scroll in
              Scroller { rows }
                .onChange(of: menu.picked) { _, at in
                  if menu.found.indices.contains(at) { scroll.scrollTo(menu.found[at].id) }
                }
            }
          }
          .frame(maxHeight: 260)
          .fixedSize(horizontal: false, vertical: true)
        }
      }
      .frame(maxWidth: 360)
      .background(theme.colors.popover, in: shape)
      .overlay(shape.strokeBorder(theme.colors.border))
      .themeShadow(theme.shadows.medium)
      .accessibilityElement(children: .contain)
      .accessibilityLabel(open.label ?? words(.astryxChatTriggerMenuSuggestions))
    }
  }

  private var rows: some View {
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(menu.found.enumerated()), id: \.element.id) { at, item in
        Button {
          menu.choose(item)
        } label: {
          VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: item.label)
              .typeStyle(theme.type.body)
              .foregroundStyle(theme.colors.text)
            if let detail = item.detail {
              Text(verbatim: detail)
                .typeStyle(theme.type.supporting)
                .foregroundStyle(theme.colors.textSecondary)
            }
          }
          .lineLimit(1)
          .padding(.horizontal, theme.space(2))
          .padding(.vertical, theme.space(1.5))
          .frame(maxWidth: .infinity, alignment: .leading)
          .background(
            at == menu.picked ? theme.colors.hovered : ThemeColor(.clear),
            in: RoundedRectangle(cornerRadius: theme.radius.inner))
        }
        .buttonStyle(PressableRowStyle())
        .accessibilityAddTraits(at == menu.picked ? .isSelected : [])
      }
    }
    .padding(theme.space(1))
  }
}
