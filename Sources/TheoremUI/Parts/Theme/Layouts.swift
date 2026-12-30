import SwiftUI

/// Holds one view to a width at most, and takes no more room than the view needs.
struct AtMost: Layout {
  let width: CGFloat

  private func offer(_ proposal: ProposedViewSize) -> ProposedViewSize {
    ProposedViewSize(width: min(proposal.width ?? width, width), height: proposal.height)
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    subviews.first?.sizeThatFits(offer(proposal)) ?? .zero
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size))
  }

  func explicitAlignment(
    of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize,
    subviews: Subviews, cache: inout Void
  ) -> CGFloat? {
    subviews.first?.dimensions(in: ProposedViewSize(bounds.size))[guide]
  }
}

/// Views in reading order, on as many lines as they need.
struct FlowLayout: Layout {
  var gap: CGFloat = 8
  var lineGap: CGFloat = 8
  /// Room above the first line. A flow of no views takes none.
  var top: CGFloat = 0
  /// Fills the width, with each line at its end.
  var isTrailing = false

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let width = proposal.width ?? .infinity
    let lines = lines(of: subviews, width: width)
    let widest = lines.map(\.width).max() ?? 0
    let height = lines.map(\.height).reduce(0, +) + lineGap * CGFloat(max(0, lines.count - 1))
    guard !lines.isEmpty else { return .zero }
    let fills = isTrailing && width.isFinite
    return CGSize(width: fills ? width : widest, height: height + top)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    var y = bounds.minY + top
    for line in lines(of: subviews, width: bounds.width) {
      var x = isTrailing ? bounds.maxX - line.width : bounds.minX
      for (index, size) in line.items {
        subviews[index].place(
          at: CGPoint(x: x, y: y + (line.height - size.height) / 2),
          proposal: ProposedViewSize(size))
        x += size.width + gap
      }
      y += line.height + lineGap
    }
  }

  private struct Line {
    var items: [(index: Int, size: CGSize)] = []
    var width: CGFloat = 0
    var height: CGFloat = 0
  }

  private func lines(of subviews: Subviews, width: CGFloat) -> [Line] {
    var lines: [Line] = []
    for (index, view) in subviews.enumerated() {
      let ideal = view.sizeThatFits(.unspecified)
      let size =
        ideal.width <= width
        ? ideal : view.sizeThatFits(ProposedViewSize(width: width, height: nil))
      if let last = lines.last, last.width + gap + size.width <= width + 0.5 {
        lines[lines.count - 1].items.append((index, size))
        lines[lines.count - 1].width += gap + size.width
        lines[lines.count - 1].height = max(last.height, size.height)
      } else {
        lines.append(Line(items: [(index, size)], width: size.width, height: size.height))
      }
    }
    return lines
  }
}
