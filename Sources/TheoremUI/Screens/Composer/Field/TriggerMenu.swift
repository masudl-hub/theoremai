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
}

/// The query of a trigger that the caret is in.
struct TriggerQuery {
  /// The most UTF-16 units in a query that takes spaces.
  static let most = 64
  private static let (line, tab, space, pill) = (
    UInt16(0x0A), UInt16(0x09), UInt16(0x20), UInt16(0xFFFC)
  )

  let trigger: ComposerTrigger
  let words: String
  /// From the character to the caret.
  let range: NSRange

  /// Reads the text before the caret as `findActiveTrigger` of Astryx's `useTriggerMenu.tsx` does.
  init?(_ triggers: [ComposerTrigger], in text: String, caret: Int) {
    let units = Array(text.utf16)
    guard caret <= units.count else { return nil }
    let marks = triggers.map { Array(String($0.character).utf16) }
    var active: (at: Int, start: Int)?
    for at in 0..<caret {
      let unit = units[at]
      if unit == Self.line || unit == Self.pill {
        active = nil
        continue
      }
      if let now = active {
        if !triggers[now.at].takesSpaces {
          if unit == Self.space || unit == Self.tab { active = nil }
          continue
        }
        if at - now.start > Self.most { active = nil }
      }
      // The text after a pill starts anew.
      let isEdge = at == 0 || [Self.line, Self.tab, Self.space, Self.pill].contains(units[at - 1])
      guard isEdge, let found = marks.firstIndex(where: { units[at..<caret].starts(with: $0) })
      else { continue }
      if let now = active, marks[now.at] != marks[found] { continue }
      active = (found, at)
    }
    guard let active else { return nil }
    let start = active.start + marks[active.at].count
    guard !triggers[active.at].takesSpaces || caret - start <= Self.most else { return nil }
    trigger = triggers[active.at]
    words = (text as NSString).substring(with: NSRange(location: start, length: caret - start))
    range = NSRange(location: active.start, length: caret - active.start)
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
  /// Whether what the person types matched nothing, where the list then stays out of the way.
  private var isHidden = false
  /// The query that Escape closed.
  @ObservationIgnored private var dismissed: (character: Character, start: Int, words: String)?
  @ObservationIgnored private var search: Task<Void, Never>?
  @ObservationIgnored weak var editor: DraftEditor?
  /// How long the typing must rest before a search starts.
  @ObservationIgnored var rest: Duration = .milliseconds(150)

  var isShown: Bool { open != nil && !isHidden }

  /// Reads the field after an edit or a move of the caret.
  func read(_ triggers: [ComposerTrigger]) {
    guard let view = editor?.view, let text = view.storage?.string, !view.isComposing,
      view.selection.length == 0,
      let hit = TriggerQuery(triggers, in: text, caret: view.selection.location)
    else {
      dismissed = nil
      return close()
    }
    if let dismissed, dismissed.character == hit.trigger.character,
      dismissed.start == hit.range.location, hit.words.hasPrefix(dismissed.words)
    {
      return
    }
    dismissed = nil
    let isNew = open?.character != hit.trigger.character || range.location != hit.range.location
    range = hit.range
    guard isNew || query != hit.words else { return }
    (open, query) = (hit.trigger, hit.words)
    if isNew { (found, picked, isHidden) = ([], 0, false) }
    ask(hit.trigger, hit.words)
  }

  private func ask(_ trigger: ComposerTrigger, _ words: String) {
    search?.cancel()
    isSearching = true
    search = Task { [weak self, rest] in
      try? await Task.sleep(for: rest)
      if Task.isCancelled { return }
      let found = await trigger.search(words)
      guard !Task.isCancelled, let self else { return }
      self.found = found
      (picked, isSearching) = (0, false)
      isHidden = found.isEmpty && trigger.takesSpaces && trigger.emptyText == nil
      guard isShown else { return }
      let none = trigger.emptyText ?? TheoremUI.words(.astryxChatTriggerMenuNoResults)
      say(found.first?.label ?? none)
    }
  }

  func close() {
    search?.cancel()
    guard open != nil else { return }
    (open, query, found, isSearching, picked, isHidden) = (nil, nil, [], false, 0, false)
  }

  /// What a key does while the list is open. False leaves it to the field.
  func press(_ press: KeyPress) -> Bool {
    guard isShown, !press.isCommand, !press.isControl, !press.isOption else { return false }
    let picks = !isSearching && !found.isEmpty
    switch press.key {
    // The arrows stay with the list, so that they recall no message under it.
    case "ArrowDown", "ArrowUp":
      if picks { move(by: press.key == "ArrowDown" ? 1 : -1) }
    case "Enter" where picks, "Tab" where picks: choose(found[picked])
    case "Escape":
      dismissed = open.map { ($0.character, range.location, query ?? "") }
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
      let shape = RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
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
            in: RoundedRectangle(cornerRadius: theme.radius.inner, style: .circular))
        }
        .buttonStyle(PressableRowStyle())
        .accessibilityAddTraits(at == menu.picked ? .isSelected : [])
      }
    }
    .padding(theme.space(1))
  }
}
