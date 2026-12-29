import GameController
import SwiftUI
import Theorem
import TheoremWire

/// A menu that opens from a round button with an icon.
struct ComposerMenu<Content: View, Face: View>: View {
  let label: String
  var isMain = false
  @ViewBuilder let content: Content
  @ViewBuilder let face: Face
  @Environment(\.drawsStill) private var isStill

  var body: some View {
    if isStill {
      // An image can draw no menu, only what opens it.
      Button {
      } label: {
        face
      }.buttonStyle(RoundStyle(isMain: isMain))
    } else {
      Menu {
        content
      } label: {
        face
      }
      .menuStyle(.button)
      .buttonStyle(RoundStyle(isMain: isMain))
      .menuIndicator(.hidden)
      .menuOrder(.fixed)
      .fixedSize()
      .accessibilityLabel(label)
      .help(label)
    }
  }
}

/// The face of a round button: filled where it is the main one.
struct RoundStyle: ButtonStyle {
  var isMain = false
  var kind: ActionKind?
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  func makeBody(configuration: Configuration) -> some View {
    // The icon grows to twice its size, and its ground with it.
    let side = 32 * max(1, min(growth, 2) * 0.75)
    return configuration.label
      .foregroundStyle(ink)
      .frame(minWidth: side, minHeight: side)
      .background(fill, in: Capsule())
      .overlay { if configuration.isPressed { Capsule().fill(theme.colors.pressed) } }
      .touchTarget()
  }

  private var ink: ThemeColor {
    if kind == .destructive { return theme.colors.textError }
    return isMain ? theme.colors.onAccent : theme.colors.iconSecondary
  }
  private var fill: ThemeColor {
    if kind == .destructive { return theme.colors.errorMuted }
    if kind == .secondary { return theme.colors.neutral }
    return isMain ? theme.colors.accent : ThemeColor(.clear)
  }
}

/// A choice in a menu, with a second line and a shortcut.
struct MenuRow: View {
  let title: String
  var detail: String?
  let icon: TheoremIcon
  var shortcut: String?
  let action: () -> Void
  @Environment(\.theoremIcons) private var icons

  var body: some View {
    Button(action: action) {
      switch icons[icon] {
      case .symbol(let name): Image(systemName: name)
      case .image(let image): image
      case .mcp, .spinner, .none: EmptyView()
      }
      Text(
        verbatim: [title, shortcut.flatMap(ShortcutKeys.shown)].compactMap { $0 }.joined(
          separator: "   "))
      if let detail { Text(verbatim: detail) }
    }
  }
}

/// A shortcut as Apple's keyboards show it.
struct ShortcutKeys: View {
  let keys: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let shown = Self.shown(keys) {
      Text(verbatim: shown)
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .lineLimit(1)
        .fixedSize()
        .accessibilityHidden(true)
    }
  }

  /// Nil where there is no keyboard to press them on.
  @MainActor static func shown(_ keys: String) -> String? {
    #if os(iOS)
      guard GCKeyboard.coalesced != nil else { return nil }
    #endif
    return signs(keys)
  }

  /// `mod+shift+enter` as `⇧⌘↩`: Apple writes Command last.
  static func signs(_ keys: String) -> String {
    let parts = keys.lowercased().split(separator: "+").map(String.init)
    let held = [("ctrl", "⌃"), ("alt", "⌥"), ("shift", "⇧"), ("mod", "⌘")]
      .filter { parts.contains($0.0) }.map(\.1)
    let key = parts.last.map { $0 == "enter" ? "↩" : $0.uppercased() } ?? ""
    return held.joined() + key
  }
}

/// The other ways to send.
struct SendMenu: View {
  let model: ComposerModel
  let actions: [Client.ComposerMenuAction]
  /// Whether it stands in the place of send.
  let isMain: Bool

  var body: some View {
    let label = words(isMain ? .composerSendMenu : .composerSendOptions)
    ComposerMenu(label: label, isMain: isMain) {
      ForEach(actions, id: \.self) { action in
        if let row = row(action) {
          MenuRow(
            title: words(row.title), detail: words(row.detail), icon: row.icon, shortcut: row.keys
          ) { model.run(action) }
        }
      }
    } face: {
      IconView(isMain ? .queue : .sendOptions)
    }
  }

  private func row(
    _ action: Client.ComposerMenuAction
  ) -> (title: LabelKey, detail: LabelKey, icon: TheoremIcon, keys: String?)? {
    let isGated = model.content.phase == .gated
    let keys = shared(nil) { try Client.composerShortcuts }
    switch action {
    case .queue:
      return (
        .composerMenuQueue,
        isGated ? .composerMenuQueueGatedDescription : .composerMenuQueueDescription, .queue,
        keys?.queue
      )
    case .steer: return (.composerMenuSteer, .composerMenuSteerDescription, .steer, keys?.steer)
    case .stash: return (.composerMenuStash, .composerMenuStashDescription, .stash, keys?.stash)
    case .sendNow:
      return (
        .composerMenuSendNow,
        isGated ? .composerMenuSendNowGatedDescription : .composerMenuSendNowDescription, .sendNow,
        keys?.send_now
      )
    case .unknown: return nil
    }
  }
}

/// The menus of the model, the effort and the profile's options. They show their choice while there
/// is room, then only their icons, which scroll when even those do not fit.
struct GenerationMenus: View {
  let model: ComposerModel

  var body: some View {
    let pickers = model.content.pickers
    if model.options.generation != nil || !pickers.isEmpty {
      ViewThatFits(in: .horizontal) {
        menus(pickers, isFull: true)
        menus(pickers, isFull: false)
        Scroller(axes: .horizontal) { menus(pickers, isFull: false) }.scrollIndicators(.hidden)
      }
    }
  }

  /// A reply that runs was given its model already.
  private var isGiven: Bool { model.content.phase == .streaming }

  private func menus(_ pickers: Client.ComposerPickers, isFull: Bool) -> some View {
    HStack(spacing: 0) {
      if let own = model.options.generation {
        own
      } else {
        ChoiceMenu(
          title: line(.composerModel), icon: .model, choices: pickers.models,
          value: pickers.model, isFull: isFull
        ) { model.act.generation($0, nil) }
        .disabled(isGiven)
        ChoiceMenu(
          title: line(.composerEffort), icon: .effort, choices: pickers.efforts,
          value: pickers.effort, isFull: isFull
        ) { effort in
          if let picked = pickers.model { model.act.generation(picked, effort) }
        }
        .disabled(isGiven)
      }
      ForEach(pickers.options, id: \.name) { option in
        ChoiceMenu(
          title: option.title, icon: .options, choices: option.choices, value: option.value,
          isFull: isFull
        ) { model.act.option(option.name, $0) }
        .disabled(isGiven)
      }
    }
  }

  private func line(_ label: Client.ComposerLabel) -> String {
    shared("") { try Client.composerLabel(label, labels: model.labels) }
  }
}

extension Client.ComposerPickers {
  fileprivate var isEmpty: Bool { models.isEmpty && efforts.isEmpty && options.isEmpty }
}

/// One value out of a few.
private struct ChoiceMenu: View {
  let title: String
  let icon: TheoremIcon
  let choices: [Wire.Choice]
  let value: String?
  let isFull: Bool
  let onPick: (String) -> Void
  @Environment(\.theoremTheme) private var theme
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    if !choices.isEmpty {
      ComposerMenu(label: title) {
        Section(title) {
          ForEach(choices, id: \.value) { choice in
            Toggle(
              isOn: Binding(get: { choice.value == value }, set: { _ in onPick(choice.value) })
            ) {
              Text(verbatim: choice.value)
              if let detail = choice.description { Text(verbatim: detail) }
            }
          }
        }
      } face: {
        HStack(spacing: theme.space(1)) {
          IconView(icon, size: 14)
          if isFull, let value {
            Text(verbatim: value)
              .typeStyle(theme.type.supporting)
              .foregroundStyle(theme.colors.text)
              .lineLimit(1)
          }
        }
        .padding(.horizontal, theme.space(2))
      }
      .accessibilityValue(value ?? "")
      .help(value.map { "\(title): \($0)" } ?? title)
      .opacity(isEnabled ? 1 : 0.5)
    }
  }
}
