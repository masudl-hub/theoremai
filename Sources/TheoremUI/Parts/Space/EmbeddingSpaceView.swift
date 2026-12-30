import SwiftUI

#if canImport(UIKit)
  import UIKit
#endif

/// Documents as dots in a ball that turns under a finger. A tap on a dot names it.
public struct EmbeddingSpaceView: View {
  private let map: SpaceMap
  private let query: SpaceQuery?
  @Binding private var selected: Int?
  private let label: String
  private let name: (Int) -> String
  @State private var scene = SpaceScene()
  @State private var isResting = false
  @State private var held: CGSize = .zero
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme
  @Environment(\.displayScale) private var scale
  @Environment(\.drawsStill) private var isStill
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `selected` is the document pointed at, here or in a list beside it. `label` says what the
  /// space shows, and `name` gives a document's name by its number.
  public init(
    _ map: SpaceMap, query: SpaceQuery? = nil, selected: Binding<Int?>, label: String,
    name: @escaping (Int) -> String
  ) {
    self.map = map
    self.query = query
    _selected = selected
    self.label = label
    self.name = name
  }

  public var body: some View {
    GeometryReader { room in
      canvas
        .contentShape(Rectangle())
        .modifier(
          SpaceTouch(
            onDrag: { drag($0, side: min(room.size.width, room.size.height)) },
            onRelease: release,
            onPoint: { point in
              let picked = point.flatMap { scene.pick($0, in: room.size) }
              if picked != selected { selected = picked }
            }))
    }
    .aspectRatio(1, contentMode: .fit)
    .frame(maxWidth: 460, maxHeight: 460)
    .frame(maxWidth: .infinity)
    .overlay(alignment: .bottomLeading) {
      if let selected {
        Text(verbatim: name(selected))
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.text)
          .lineLimit(1)
          .allowsHitTesting(false)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .accessibilityValue(selected.map(name) ?? "")
    .accessibilityAddTraits(.isImage)
    .accessibilityAdjustableAction { step($0) }
  }

  private var canvas: some View {
    TimelineView(.animation(paused: isResting || isStill)) { timeline in
      let now = timeline.date.timeIntervalSinceReferenceDate
      Canvas { context, size in
        scene.isStill = isStill || reducesMotion
        if isStill { scene.show(map, query: query, hovered: selected, at: now) }
        scene.advance(to: now)
        scene.draw(in: context, size: size, scale: scale, isLight: scheme == .light, at: now)
      }
      .onChange(of: timeline.date) { if scene.isSettled, !isResting { isResting = true } }
    }
    // The ball is not mirrored where text runs from the right.
    .environment(\.layoutDirection, .leftToRight)
    .onAppear(perform: show)
    .onChange(of: map) { show() }
    .onChange(of: query) { show() }
    .onChange(of: selected) { show() }
    .onChange(of: scheme) { isResting = false }
  }

  private var now: Double { Date.timeIntervalSinceReferenceDate }

  private func show() {
    scene.isStill = isStill || reducesMotion
    scene.show(map, query: query, hovered: selected, at: now)
    isResting = false
  }

  /// `move` is how far the finger has come since it went down.
  private func drag(_ move: CGSize, side: CGFloat) {
    let by = CGSize(width: move.width - held.width, height: move.height - held.height)
    held = move
    scene.drag(by: by, side: side, at: now)
    isResting = false
  }

  private func release() {
    held = .zero
    scene.release(at: now)
    isResting = false
  }

  private func step(_ direction: AccessibilityAdjustmentDirection) {
    let all = map.documents.map(\.index)
    guard !all.isEmpty else { return }
    let place = selected.flatMap(all.firstIndex)
    switch direction {
    case .increment: selected = all[min((place ?? -1) + 1, all.count - 1)]
    case .decrement: selected = all[max((place ?? 1) - 1, 0)]
    @unknown default: break
    }
  }
}

/// Turns on a sideways drag, and leaves an up or down one to the page that scrolls.
private struct SpaceTouch: ViewModifier {
  let onDrag: (CGSize) -> Void
  let onRelease: () -> Void
  let onPoint: (CGPoint?) -> Void

  func body(content: Content) -> some View {
    #if os(iOS)
      content.overlay(TurnPad(onDrag: onDrag, onRelease: onRelease, onPoint: onPoint))
    #else
      content
        .gesture(
          DragGesture(minimumDistance: 3)
            .onChanged { onDrag($0.translation) }
            .onEnded { _ in onRelease() }
        )
        .onContinuousHover { phase in
          if case .active(let point) = phase { onPoint(point) } else { onPoint(nil) }
        }
    #endif
  }
}

#if os(iOS)
  /// A clear view that takes a sideways pan and a tap, and nothing else.
  private struct TurnPad: UIViewRepresentable {
    let onDrag: (CGSize) -> Void
    let onRelease: () -> Void
    let onPoint: (CGPoint?) -> Void

    func makeUIView(context: Context) -> UIView {
      let view = UIView()
      view.isAccessibilityElement = false
      let pan = UIPanGestureRecognizer(
        target: context.coordinator, action: #selector(Coordinator.pan))
      pan.maximumNumberOfTouches = 1
      pan.delegate = context.coordinator
      view.addGestureRecognizer(pan)
      view.addGestureRecognizer(
        UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tap)))
      return view
    }

    func updateUIView(_ view: UIView, context: Context) { context.coordinator.pad = self }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    @MainActor final class Coordinator: NSObject, UIGestureRecognizerDelegate {
      var pad: TurnPad

      init(_ pad: TurnPad) { self.pad = pad }

      func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
        guard let pan = recognizer as? UIPanGestureRecognizer else { return true }
        let speed = pan.velocity(in: pan.view)
        return abs(speed.x) > abs(speed.y)
      }

      @objc func pan(_ pan: UIPanGestureRecognizer) {
        switch pan.state {
        case .began, .changed:
          let move = pan.translation(in: pan.view)
          pad.onDrag(CGSize(width: move.x, height: move.y))
        case .ended, .cancelled, .failed: pad.onRelease()
        default: break
        }
      }

      @objc func tap(_ tap: UITapGestureRecognizer) { pad.onPoint(tap.location(in: tap.view)) }
    }
  }
#endif
