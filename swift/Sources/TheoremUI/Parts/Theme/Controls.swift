import SwiftUI

#if canImport(UIKit)
  import UIKit
#elseif canImport(AppKit)
  import AppKit
#endif

/// How much a button stands out.
public enum ActionKind: Sendable, Hashable {
  case primary, secondary, ghost, destructive
}

/// Theorem's button: a filled, faint or bare capsule.
public struct TheoremButtonStyle: ButtonStyle {
  private let kind: ActionKind
  private let isLoading: Bool

  public init(_ kind: ActionKind = .secondary, isLoading: Bool = false) {
    self.kind = kind
    self.isLoading = isLoading
  }

  public func makeBody(configuration: Configuration) -> some View {
    ButtonFace(kind: kind, isLoading: isLoading, configuration: configuration)
  }
}

private struct ButtonFace: View {
  let kind: ActionKind
  let isLoading: Bool
  let configuration: ButtonStyle.Configuration
  @Environment(\.theoremTheme) private var theme
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    configuration.label
      .typeStyle(theme.type.label)
      .multilineTextAlignment(.center)
      .opacity(isLoading ? 0 : 1)
      .overlay { if isLoading { InkSpinner() } }
      .padding(.horizontal, theme.space(3))
      .padding(.vertical, theme.space(1.5))
      .frame(minHeight: 32)
      .foregroundStyle(ink)
      .background(fill, in: RoundedRectangle(cornerRadius: theme.radius.element, style: .circular))
      .overlay {
        if configuration.isPressed {
          RoundedRectangle(cornerRadius: theme.radius.element, style: .circular).fill(
            theme.colors.pressed)
        }
      }
      .opacity(isEnabled || isLoading ? 1 : 0.5)
      .touchTarget()
  }

  private var ink: ThemeColor {
    switch kind {
    case .primary: theme.colors.onAccent
    case .secondary, .ghost: theme.colors.text
    case .destructive: theme.colors.textError
    }
  }

  private var fill: ThemeColor {
    switch kind {
    case .primary: theme.colors.accent
    case .secondary: theme.colors.neutral
    case .destructive: theme.colors.errorMuted
    case .ghost: ThemeColor(.clear)
    }
  }
}

/// A spinner in the colour of the text around it. The system's keeps a colour of its own on a Mac.
private struct InkSpinner: View {
  var body: some View {
    TimelineView(.animation) { context in
      let turn = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 0.8)
      Circle().trim(from: 0, to: 0.7)
        .stroke(style: StrokeStyle(lineWidth: 2, lineCap: .round))
        .rotationEffect(.degrees(turn / 0.8 * 360))
        .frame(width: 14, height: 14)
    }
    .accessibilityRepresentation { ProgressView() }
  }
}

/// A round button with an icon alone. VoiceOver says `label`.
public struct IconButton: View {
  private let icon: TheoremIcon
  private let label: String
  private let size: CGFloat
  private let side: CGFloat
  private let action: () -> Void

  /// `side` is the button's own, twice the icon's where it is left out.
  public init(
    _ icon: TheoremIcon, label: String, size: CGFloat = 16, side: CGFloat? = nil,
    action: @escaping () -> Void
  ) {
    self.icon = icon
    self.label = label
    self.size = size
    self.side = side ?? size * 2
    self.action = action
  }

  public var body: some View {
    Button(action: action) { IconView(icon, size: size) }
      .buttonStyle(IconButtonStyle(side: side))
      .accessibilityLabel(label)
      .help(label)
  }
}

struct IconButtonStyle: ButtonStyle {
  var side: CGFloat = 32
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  func makeBody(configuration: Configuration) -> some View {
    // The icon grows to twice its size, and its ground keeps clear of the next one.
    let side = side * max(1, min(growth, 2) * 0.75)
    return configuration.label
      .foregroundStyle(theme.colors.iconSecondary)
      .frame(minWidth: side, minHeight: side)
      .background(
        configuration.isPressed ? theme.colors.pressed : ThemeColor(.clear),
        in: Capsule(style: .circular)
      )
      .touchTarget(side)
  }
}

/// A row that is pressed as a whole, dimmed while a finger is on it.
struct PressableRowStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .contentShape(Rectangle())
      .opacity(configuration.isPressed ? 0.6 : 1)
  }
}

extension View {
  /// Lets a finger touch a control `side` points tall anywhere in a 44-point square, and keeps the
  /// room the control takes. A Mac's pointer needs no such square.
  @ViewBuilder func touchTarget(_ side: CGFloat = 32) -> some View {
    #if os(iOS)
      let spare = max(0, 44 - side) / 2
      frame(minWidth: 44, minHeight: 44).contentShape(Rectangle()).padding(-spare)
    #else
      contentShape(Rectangle())
    #endif
  }
}

@MainActor func copyToPasteboard(_ text: String) {
  #if canImport(UIKit)
    UIPasteboard.general.string = text
  #elseif canImport(AppKit)
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(text, forType: .string)
  #endif
}

/// Copies `text`, then shows for a second and a half that it did.
public struct CopyButton: View {
  private let text: String
  private let label: String
  private let copiedLabel: String
  private let icon: TheoremIcon
  private let doneIcon: TheoremIcon
  private let size: CGFloat
  private let side: CGFloat?
  @State private var copies = 0
  @State private var isCopied = false

  public init(
    text: String, label: String, copiedLabel: String, icon: TheoremIcon = .copy,
    doneIcon: TheoremIcon = .copied, size: CGFloat = 14, side: CGFloat? = nil
  ) {
    self.text = text
    self.label = label
    self.copiedLabel = copiedLabel
    self.icon = icon
    self.doneIcon = doneIcon
    self.size = size
    self.side = side
  }

  public var body: some View {
    IconButton(
      isCopied ? doneIcon : icon, label: isCopied ? copiedLabel : label, size: size, side: side
    ) {
      copyToPasteboard(text)
      AccessibilityNotification.Announcement(copiedLabel).post()
      isCopied = true
      copies += 1
    }
    .task(id: copies) {
      guard isCopied else { return }
      try? await Task.sleep(for: .milliseconds(1500))
      if !Task.isCancelled { isCopied = false }
    }
  }
}

private struct StillKey: EnvironmentKey {
  static let defaultValue = false
}

extension EnvironmentValues {
  /// True while a view is drawn to an image, which cannot draw a scroll view.
  var drawsStill: Bool {
    get { self[StillKey.self] }
    set { self[StillKey.self] = newValue }
  }
}

/// Content that scrolls, or is drawn whole where a view is drawn to an image.
struct Scroller<Content: View>: View {
  var axes: Axis.Set = .vertical
  @ViewBuilder let content: Content
  @Environment(\.drawsStill) private var isStill

  var body: some View {
    if isStill {
      StillWindow(axes: axes) { content }.clipped()
    } else {
      ScrollView(axes) { content }
    }
  }
}

/// What a scroll view shows before it is scrolled.
private struct StillWindow: Layout {
  let axes: Axis.Set

  private func inner(_ size: ProposedViewSize) -> ProposedViewSize {
    ProposedViewSize(
      width: axes.contains(.horizontal) ? nil : size.width,
      height: axes.contains(.vertical) ? nil : size.height)
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let size = subviews.first?.sizeThatFits(inner(proposal)) ?? .zero
    return CGSize(
      width: min(size.width, proposal.width ?? size.width),
      height: min(size.height, proposal.height ?? size.height))
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    subviews.first?.place(at: bounds.origin, proposal: inner(ProposedViewSize(bounds.size)))
  }
}
