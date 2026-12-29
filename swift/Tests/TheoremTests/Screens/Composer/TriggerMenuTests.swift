import Foundation
import SwiftUI
import Testing
import TheoremWire

@testable import TheoremUI

/// The cases are those of Astryx's `useTriggerMenu.tsx`, which the web composer has its lists from.
@MainActor @Suite struct TriggerMenuTests {
  private static let at = ComposerTrigger("@") { _ in [] }
  private static let slash = ComposerTrigger("/", takesSpaces: true) { _ in [] }

  private func query(_ text: String, caret: Int? = nil) -> String? {
    TriggerQuery([Self.at, Self.slash], in: text, caret: caret ?? text.utf16.count)
      .map { "\($0.trigger.character)\($0.words)" }
  }

  @Test func aQueryStartsAtTheStartOrAfterASpace() {
    #expect(query("@fe") == "@fe")
    #expect(query("see @fe") == "@fe")
    #expect(query("see\t@fe") == "@fe")
    #expect(query("see\n@") == "@")
    #expect(query("me@fern") == nil)
    #expect(query("(@fern") == nil)
    #expect(query("see\u{00A0}@fe") == nil)
  }

  @Test func oneWordEndsAtASpace() {
    #expect(query("@fern is") == nil)
    #expect(query("@fern\tis") == nil)
    #expect(query("@fern\nis") == nil)
    #expect(query("@fern/@a") == "@fern/@a")
  }

  @Test func manyWordsEndAtTheLineOrTheirLength() {
    #expect(query("/water the fern") == "/water the fern")
    #expect(query("/water\nthe fern") == nil)
    let most = String(repeating: "a", count: 64)
    #expect(query("/" + most) == "/" + most)
    #expect(query("/" + most + "a") == nil)
    #expect(query("/" + most + " @fe") == "@fe")
  }

  @Test func onlyTheSameCharacterStartsAnewInManyWords() {
    #expect(query("/water /feed") == "/feed")
    #expect(query("/water @fern") == "/water @fern")
  }

  @Test func aPillEndsAQueryAndStartsTheTextAnew() {
    #expect(query("/water \u{FFFC} now") == nil)
    #expect(query("\u{FFFC}@fe") == "@fe")
  }

  @Test func theCaretEndsWhatIsRead() {
    #expect(query("@fern is", caret: 3) == "@fe")
    #expect(query("🌿 @fe") == "@fe")
    let hit = TriggerQuery([Self.at], in: "🌿 @fern", caret: 6)
    #expect(hit?.range == NSRange(location: 3, length: 3))
  }

  // MARK: The open list

  @MainActor private final class Field: DraftTextView {
    var storage: NSTextStorage? = NSTextStorage()
    var selection = NSRange(location: 0, length: 0)
    var isComposing = false
    var hasFocus = true
    var onWindow: (() -> Void)?
    func endComposing() {}
    func takeFocus() {}
    func leaveFocus() {}
    func replace(_ range: NSRange, with text: NSAttributedString) {
      storage?.replaceCharacters(in: range, with: text)
    }
    func setTyping(_ attributes: [NSAttributedString.Key: Any]) {}
    func forgetUndo() {}
  }

  @MainActor private final class Typing {
    let field = Field()
    let editor = DraftEditor()
    let menu = TriggerMenuModel()
    let triggers: [ComposerTrigger]

    init(_ triggers: [ComposerTrigger]) {
      self.triggers = triggers
      editor.view = field
      menu.editor = editor
      menu.rest = .zero
    }

    func type(_ text: String) {
      field.storage?.setAttributedString(NSAttributedString(string: text))
      field.selection = NSRange(location: text.utf16.count, length: 0)
      menu.read(triggers)
    }

    func settle() async throws {
      for _ in 0..<400 where menu.isSearching { try await Task.sleep(for: .milliseconds(5)) }
      try #require(!menu.isSearching)
    }

    func press(_ key: String) -> Bool { menu.press(KeyPress(key: key)) }
  }

  private static let plants = ComposerTrigger("@") { words in
    ["fern", "fig", "moss"].filter { $0.hasPrefix(words) }
      .map { ComposerSuggestion(id: $0, label: $0, inserts: .text($0)) }
  }

  @Test func theArrowsGoRound() async throws {
    let typing = Typing([Self.plants])
    typing.type("@f")
    #expect(typing.press("ArrowDown"))
    #expect(!typing.press("Enter"))
    try await typing.settle()
    #expect(typing.menu.found.map(\.id) == ["fern", "fig"])
    #expect(typing.press("ArrowUp"))
    #expect(typing.menu.picked == 1)
    #expect(typing.press("ArrowDown"))
    #expect(typing.menu.picked == 0)
  }

  @Test func anEmptyListKeepsTheArrowsAndLetsEnterSend() async throws {
    let typing = Typing([Self.plants])
    typing.type("@zz")
    try await typing.settle()
    #expect(typing.menu.isShown)
    #expect(typing.press("ArrowUp"))
    #expect(!typing.press("Enter"))
    #expect(!typing.press("Tab"))
  }

  @Test func escapeStaysWhileTheSameQueryGrows() async throws {
    let typing = Typing([Self.plants])
    typing.type("@f")
    try await typing.settle()
    #expect(typing.press("Escape"))
    typing.type("@fe")
    #expect(!typing.menu.isShown)
    #expect(!typing.press("Escape"))
    typing.type("@")
    #expect(typing.menu.isShown)
  }

  @Test func escapeIsForgottenWithTheText() async throws {
    let typing = Typing([Self.plants])
    typing.type("@f")
    #expect(typing.press("Escape"))
    typing.type("")
    typing.type("@f")
    #expect(typing.menu.isShown)
  }

  @Test func wordsThatMatchNothingHideTheList() async throws {
    let words = ComposerTrigger("/", takesSpaces: true) { words in
      words == "water" ? [ComposerSuggestion(id: "w", label: "Water", inserts: .text("w"))] : []
    }
    let typing = Typing([words])
    typing.type("/and so")
    #expect(typing.menu.isShown)
    try await typing.settle()
    #expect(!typing.menu.isShown)
    #expect(!typing.press("ArrowUp"))
    typing.type("/and so on")
    #expect(!typing.menu.isShown)
    try await typing.settle()
    typing.type("/water")
    try await typing.settle()
    #expect(typing.menu.isShown)
  }
}
