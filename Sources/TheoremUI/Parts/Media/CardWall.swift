import SwiftUI

/// Cards of any height in as many columns as fit, each under the shortest column.
public struct CardWall<Content: View>: View {
  private let minWidth: CGFloat
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  /// No column is narrower than `minWidth`, unless the wall itself is.
  public init(minWidth: CGFloat = 260, @ViewBuilder content: () -> Content) {
    self.minWidth = minWidth
    self.content = content()
  }

  public var body: some View {
    WallLayout(minWidth: minWidth, gap: theme.space(3)) { content }
  }
}

struct WallLayout: Layout {
  let minWidth: CGFloat
  let gap: CGFloat

  struct Places: Equatable {
    var frames: [CGRect] = []
    var height: CGFloat = 0
  }

  static func columnCount(width: CGFloat, minWidth: CGFloat, gap: CGFloat) -> Int {
    guard width.isFinite, minWidth + gap > 0 else { return 1 }
    return max(1, Int((width + gap) / (minWidth + gap)))
  }

  /// Where each card goes. A card with no height takes no place and no gap.
  static func places(
    count: Int, width: CGFloat, minWidth: CGFloat, gap: CGFloat, height: (Int, CGFloat) -> CGFloat
  ) -> Places {
    let columns = columnCount(width: width, minWidth: minWidth, gap: gap)
    let side = max(0, (width - gap * CGFloat(columns - 1)) / CGFloat(columns))
    var tall = [CGFloat](repeating: 0, count: columns)
    var places = Places()
    for index in 0..<count {
      let height = height(index, side)
      let column = tall.indices.min { tall[$0] < tall[$1] } ?? 0
      places.frames.append(
        CGRect(x: CGFloat(column) * (side + gap), y: tall[column], width: side, height: height))
      if height > 0 { tall[column] += height + gap }
    }
    places.height = max(0, (tall.max() ?? 0) - gap)
    return places
  }

  private func places(_ subviews: Subviews, width: CGFloat) -> Places {
    Self.places(count: subviews.count, width: width, minWidth: minWidth, gap: gap) { index, side in
      subviews[index].sizeThatFits(ProposedViewSize(width: side, height: nil)).height
    }
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let offered = proposal.width ?? minWidth
    let width = offered.isFinite ? offered : minWidth
    return CGSize(width: width, height: places(subviews, width: width).height)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    let places = places(subviews, width: bounds.width)
    for (view, frame) in zip(subviews, places.frames) {
      view.place(
        at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
        proposal: ProposedViewSize(frame.size))
    }
  }
}
