import SwiftUI

/// Gives its content a share of the content's own height, from 0 to all of it.
struct FoldLayout: Layout {
  var share: CGFloat
  var gap: CGFloat = 0

  var animatableData: CGFloat {
    get { share }
    set { share = newValue }
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let size = subviews.first?.sizeThatFits(inner(proposal)) ?? .zero
    return CGSize(width: size.width, height: (size.height + gap) * min(max(share, 0), 1))
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    subviews.first?.place(
      at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: nil))
  }

  private func inner(_ size: ProposedViewSize) -> ProposedViewSize {
    ProposedViewSize(width: size.width, height: nil)
  }
}

/// A row that opens to show more under it. What it shows is there only while it is open.
public struct Disclosure<Header: View, Content: View>: View {
  @Binding private var isExpanded: Bool
  private let header: Header
  private let content: () -> Content
  @State private var isMounted: Bool
  @State private var share: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  public init(
    isExpanded: Binding<Bool>, @ViewBuilder content: @escaping () -> Content,
    @ViewBuilder header: () -> Header
  ) {
    _isExpanded = isExpanded
    self.header = header()
    self.content = content
    _isMounted = State(initialValue: isExpanded.wrappedValue)
    _share = State(initialValue: isExpanded.wrappedValue ? 1 : 0)
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Button {
        isExpanded.toggle()
      } label: {
        HStack(spacing: theme.space(1.5)) {
          header
          IconView(.chevronDown, size: 10)
            .foregroundStyle(theme.colors.iconSecondary)
            .rotationEffect(.degrees(isExpanded ? 180 : 0))
            .animation(ease, value: isExpanded)
            .accessibilityHidden(true)
        }
        .frame(minHeight: 32)
        .touchTarget()
      }
      .buttonStyle(PressableRowStyle())
      // The system's own group drops a press here, so a switch says whether it is open.
      .accessibilityRepresentation {
        Toggle(isOn: $isExpanded) { header }
      }
      if isMounted || isExpanded {
        FoldLayout(share: share) { content() }
          .clipped()
          .allowsHitTesting(isExpanded)
          .accessibilityHidden(!isExpanded)
      }
    }
    .onChange(of: isExpanded) { _, opens in
      if opens { isMounted = true }
      withAnimation(ease ?? .linear(duration: 0)) {
        share = opens ? 1 : 0
      } completion: {
        if share == 0 { isMounted = false }
      }
    }
  }

  private var ease: Animation? { theme.motion.ease(theme.motion.medium, reduced: reducesMotion) }
}

/// A surface that changes shape in place: `cover` stands in for `content`, and its foot stays put.
///
/// The content stays alive under a cover, so a draft in it is not lost.
public struct ComposerMorph<ID: Hashable, Cover: View, Content: View>: View {
  private let cover: ID?
  private let radius: CGFloat?
  private let coverView: (ID) -> Cover
  private let content: Content
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `cover` names what stands in for the content, or is nil for the content itself.
  public init(
    cover: ID?, radius: CGFloat? = nil, @ViewBuilder content: () -> Content,
    @ViewBuilder coverView: @escaping (ID) -> Cover
  ) {
    self.cover = cover
    self.radius = radius
    self.content = content()
    self.coverView = coverView
  }

  public var body: some View {
    let time = reducesMotion ? 0 : theme.motion.medium
    MorphLayout(isCovered: cover != nil) {
      content
        .opacity(cover == nil ? 1 : 0)
        .animation(Handover.fade(arrives: cover == nil, over: time), value: cover == nil)
        .allowsHitTesting(cover == nil)
        .disabled(cover != nil)
        .accessibilityHidden(cover != nil)
      ZStack(alignment: .bottom) {
        if let cover {
          coverView(cover)
            .id(cover)
            .transition(
              .asymmetric(
                insertion: AnyTransition(Handover())
                  .animation(Handover.fade(arrives: true, over: time)),
                removal: AnyTransition(Handover())
                  .animation(Handover.fade(arrives: false, over: time))))
        }
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: radius ?? theme.radius.chat, style: .circular))
    .animation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion), value: cover)
  }
}

/// One thing leaves before the next arrives, and neither can be touched on its way.
private struct Handover: Transition {
  func body(content: Content, phase: TransitionPhase) -> some View {
    content.opacity(phase.isIdentity ? 1 : 0).allowsHitTesting(phase.isIdentity)
  }

  static func fade(arrives: Bool, over time: Double) -> Animation {
    arrives ? .easeOut(duration: time * 0.6).delay(time * 0.4) : .easeIn(duration: time * 0.4)
  }
}

/// As tall as the cover where there is one, else as the content, with both standing on its foot.
private struct MorphLayout: Layout {
  let isCovered: Bool

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let shown = subviews[isCovered ? 1 : 0]
    return shown.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    for view in subviews {
      view.place(
        at: CGPoint(x: bounds.minX, y: bounds.maxY), anchor: .bottomLeading,
        proposal: ProposedViewSize(width: bounds.width, height: nil))
    }
  }
}

/// A row that opens where there is something to show, and keeps showing it while it closes.
public struct ComposerFold<Item, Content: View>: View {
  private let item: Item?
  private let gap: CGFloat
  private let content: (Item) -> Content
  @State private var last = Last<Item>()
  @State private var isMounted: Bool
  @State private var share: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `gap` is the space under the row, which opens with it.
  public init(_ item: Item?, gap: CGFloat = 0, @ViewBuilder content: @escaping (Item) -> Content) {
    self.item = item
    self.gap = gap
    self.content = content
    _isMounted = State(initialValue: item != nil)
    _share = State(initialValue: item == nil ? 0 : 1)
  }

  public var body: some View {
    // The outer stack is there with no item too, so that its first one is seen to come.
    VStack(spacing: 0) {
      if isMounted || item != nil, let shown = last.kept(item) {
        FoldLayout(share: share, gap: gap) { content(shown) }
          .clipped()
          .opacity(share)
          .allowsHitTesting(item != nil)
          .accessibilityHidden(item == nil)
      }
    }
    .onChange(of: item != nil) { _, isThere in
      if isThere { isMounted = true }
      withAnimation(
        theme.motion.ease(theme.motion.medium, reduced: reducesMotion) ?? .linear(duration: 0)
      ) {
        share = isThere ? 1 : 0
      } completion: {
        if share == 0 { isMounted = false }
      }
    }
  }
}

/// The last thing a fold showed, which it draws while it closes.
@MainActor private final class Last<Item> {
  private var item: Item?

  func kept(_ next: Item?) -> Item? {
    if let next { item = next }
    return item
  }
}

/// The surface, or a view in its place. The surface stays alive under it, so nothing in it is lost.
public struct InPlace<Cover: View, Content: View>: View {
  private let isCovered: Bool
  private let cover: Cover
  private let content: Content

  public init(
    isCovered: Bool, @ViewBuilder cover: () -> Cover, @ViewBuilder content: () -> Content
  ) {
    self.isCovered = isCovered
    self.cover = cover()
    self.content = content()
  }

  public var body: some View {
    ZStack {
      content
        .opacity(isCovered ? 0 : 1)
        .disabled(isCovered)
        .accessibilityHidden(isCovered)
      if isCovered { cover }
    }
  }
}

/// Remembers which rows have come in, so that none comes in twice.
@MainActor final class Arrivals {
  private var seen: Set<AnyHashable> = []
  private var batch = 0
  private var batchAt = -Double.infinity

  func hasSeen(_ id: AnyHashable) -> Bool { seen.contains(id) }

  /// How long a new row waits: each one that comes at the same time waits a little longer.
  func wait(for id: AnyHashable, at now: Double) -> Double {
    guard seen.insert(id).inserted else { return 0 }
    if now - batchAt > 0.05 { batch = 0 }
    batchAt = now
    defer { batch += 1 }
    return Double(min(batch, 10)) * 0.064
  }
}

private struct ArrivalsKey: EnvironmentKey {
  static let defaultValue: Arrivals? = nil
}

extension EnvironmentValues {
  var arrivals: Arrivals? {
    get { self[ArrivalsKey.self] }
    set { self[ArrivalsKey.self] = newValue }
  }
}

/// A list whose new rows come in one after another. Mark each row with ``SwiftUI/View/arrives(_:)``.
public struct ArrivalStream<Content: View>: View {
  private let content: Content
  @State private var arrivals = Arrivals()

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View { content.environment(\.arrivals, arrivals) }
}

extension View {
  /// Lets this row rise and fade in the first time the ``ArrivalStream`` around it shows `id`.
  public func arrives(_ id: some Hashable) -> some View {
    modifier(Arrive(id: AnyHashable(id)))
  }
}

private struct Arrive: ViewModifier {
  let id: AnyHashable
  @State private var hasCome = false
  @Environment(\.arrivals) private var arrivals
  @Environment(\.drawsStill) private var isStill
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  func body(content: Content) -> some View {
    let isIn = hasCome || isStill || reducesMotion || arrivals?.hasSeen(id) ?? true
    content
      .opacity(isIn ? 1 : 0)
      .offset(y: isIn ? 0 : 8)
      .onAppear {
        let wait = arrivals?.wait(for: id, at: Date.timeIntervalSinceReferenceDate) ?? 0
        withAnimation(
          theme.motion.ease(theme.motion.medium, reduced: reducesMotion)?.delay(wait)
        ) { hasCome = true }
      }
  }
}
