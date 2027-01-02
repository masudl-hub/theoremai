import SwiftUI
import Theorem

/// One choice of a few, side by side. They go under one another where they do not fit.
struct SegmentedChoice: View {
  let label: String
  let options: [(id: String, name: String)]
  let picked: String?
  /// An option with an icon shows that, and its name only to VoiceOver and a pointer.
  var icons: [String: TheoremIcon] = [:]
  let onPick: (String) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: theme.space(0.5)) { segments(isStacked: false) }
      VStack(spacing: theme.space(0.5)) { segments(isStacked: true) }
    }
    .padding(theme.space(0.5))
    .background(
      theme.colors.neutral,
      in: RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
    )
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label)
  }

  private func segments(isStacked: Bool) -> some View {
    ForEach(options, id: \.id) { option in
      let isPicked = option.id == picked
      let shape = RoundedRectangle(cornerRadius: theme.radius.element - 2, style: .circular)
      Button {
        onPick(option.id)
      } label: {
        face(option, isStacked: isStacked)
          .typeStyle(theme.type.body.with(weight: isPicked ? .medium : .regular))
          .foregroundStyle(isPicked ? theme.colors.text : theme.colors.textSecondary)
          .padding(.horizontal, theme.space(3))
          .frame(
            maxWidth: isStacked ? .infinity : nil, minHeight: EntryField.height - 4
          )
          .background(isPicked ? theme.colors.card : ThemeColor(.clear), in: shape)
          .contentShape(shape)
      }
      .buttonStyle(.plain)
      .accessibilityLabel(option.name)
      .accessibilityAddTraits(isPicked ? .isSelected : [])
      .help(icons[option.id] == nil ? "" : option.name)
    }
  }

  @ViewBuilder private func face(_ option: (id: String, name: String), isStacked: Bool) -> some View
  {
    if let icon = icons[option.id] {
      IconView(icon, size: 16)
    } else {
      Text(verbatim: option.name)
        .lineLimit(isStacked ? nil : 1)
        .fixedSize(horizontal: !isStacked, vertical: true)
    }
  }
}

/// One option of a ``MenuChoice``.
struct MenuOption: Identifiable {
  let id: String
  let name: String
  var detail: String?
  var icon: TheoremIcon?
}

/// One choice of many, in a menu that opens over the page.
struct MenuChoice: View {
  let label: String
  let options: [MenuOption]
  let picked: String?
  var hasSearch = false
  let onPick: (String) -> Void
  @State private var isOpen = false
  @State private var search = ""
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
    let chosen = options.first { $0.id == picked }
    Button {
      isOpen = true
    } label: {
      HStack(spacing: theme.space(2)) {
        if let icon = chosen?.icon {
          IconView(icon, size: 16).foregroundStyle(theme.colors.iconSecondary)
        }
        Text(verbatim: chosen?.name ?? words(.astryxSelectorPlaceholder))
          .typeStyle(theme.type.body)
          .foregroundStyle(chosen == nil ? theme.colors.textDisabled : theme.colors.text)
          .lineLimit(2)
          .multilineTextAlignment(.leading)
          .frame(maxWidth: .infinity, alignment: .leading)
        IconView(.chevronDown, size: 14).foregroundStyle(theme.colors.iconSecondary)
      }
      .padding(.horizontal, theme.space(3))
      .padding(.vertical, theme.space(1.5))
      .frame(minHeight: EntryField.height)
      .background(theme.colors.body, in: shape)
      .overlay(shape.strokeBorder(theme.colors.borderControl))
    }
    .buttonStyle(PressableRowStyle())
    .accessibilityLabel(label)
    .accessibilityValue(chosen?.name ?? "")
    .popover(isPresented: $isOpen) { menu }
    .onChange(of: isOpen) { if !isOpen { search = "" } }
  }

  private var menu: some View {
    let found = found
    return VStack(alignment: .leading, spacing: theme.space(2)) {
      if hasSearch {
        EntryField(
          label: words(.astryxSelectorSearchOptions), text: $search,
          placeholder: words(.astryxSelectorSearchPlaceholder)
        )
        .autocorrectionDisabled()
      }
      if found.isEmpty {
        Text(verbatim: words(.astryxSelectorEmptySearchResults))
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .padding(theme.space(2))
      }
      Scroller {
        LazyVStack(alignment: .leading, spacing: 0) {
          ForEach(found) { row($0) }
        }
      }
    }
    .padding(theme.space(3))
    .frame(minWidth: 240, idealWidth: 440, maxWidth: .infinity, maxHeight: 480, alignment: .top)
    .background(theme.colors.popover)
    .presentationDetents([.medium, .large])
    .accessibilityLabel(label)
  }

  private func row(_ option: MenuOption) -> some View {
    let isPicked = option.id == picked
    return Button {
      isOpen = false
      onPick(option.id)
    } label: {
      HStack(alignment: .top, spacing: theme.space(2)) {
        if let icon = option.icon {
          IconView(icon, size: 16).foregroundStyle(theme.colors.iconSecondary).padding(.top, 2)
        }
        VStack(alignment: .leading, spacing: 0) {
          Text(verbatim: option.name)
            .typeStyle(theme.type.body)
            .foregroundStyle(theme.colors.text)
          if let detail = option.detail {
            Text(verbatim: detail)
              .typeStyle(theme.type.supporting)
              .foregroundStyle(theme.colors.textSecondary)
              .lineLimit(2)
          }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        if isPicked { IconView(.check, size: 14).foregroundStyle(theme.colors.icon) }
      }
      .padding(theme.space(2))
      .frame(minHeight: EntryField.height)
    }
    .buttonStyle(PressableRowStyle())
    .accessibilityAddTraits(isPicked ? .isSelected : [])
  }

  private var found: [MenuOption] {
    let asked = search.trimmingCharacters(in: .whitespaces)
    guard !asked.isEmpty else { return options }
    return options.filter {
      [$0.name, $0.detail ?? ""].contains { $0.localizedStandardContains(asked) }
    }
  }
}

/// One of several that can be on together.
struct CheckRow: View {
  let label: String
  var detail: String?
  let isOn: Bool
  let toggle: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Button(action: toggle) {
      HStack(alignment: .top, spacing: theme.space(2)) {
        let box = RoundedRectangle(cornerRadius: 4, style: .circular)
        box
          .fill(isOn ? theme.colors.text : theme.colors.body)
          .overlay(box.strokeBorder(isOn ? theme.colors.text : theme.colors.borderControl))
          .overlay {
            if isOn { IconView(.check, size: 12).foregroundStyle(theme.colors.body) }
          }
          .frame(width: 18, height: 18)
          .padding(.top, 1)
        VStack(alignment: .leading, spacing: 0) {
          Text(verbatim: label).typeStyle(theme.type.body).foregroundStyle(theme.colors.text)
          if let detail, !detail.isEmpty {
            Text(verbatim: detail)
              .typeStyle(theme.type.supporting)
              .foregroundStyle(theme.colors.textSecondary)
              .lineLimit(2)
          }
        }
      }
      .multilineTextAlignment(.leading)
      .padding(.vertical, theme.space(1.5))
      .frame(maxWidth: .infinity, minHeight: EntryField.height, alignment: .leading)
    }
    .buttonStyle(PressableRowStyle())
    .accessibilityAddTraits(isOn ? [.isToggle, .isSelected] : .isToggle)
  }
}
