import SwiftUI

/// A table whose cells wrap. One that is too wide for its place scrolls sideways.
struct MarkdownTableView: View {
  let table: MarkdownTable
  let type: TypeStyle
  let ink: ThemeColor
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    ViewThatFits(in: .horizontal) {
      grid(isRoomy: false)
      Scroller(axes: .horizontal) { grid(isRoomy: true) }
    }
  }

  private func grid(isRoomy: Bool) -> some View {
    let columns = table.columns.count
    let rows = [table.header] + table.rows
    let shape = RoundedRectangle(cornerRadius: theme.radius.element)
    return TableLayout(
      columns: columns, narrowest: 96 * growth, widest: (isRoomy ? 280 : 1_000) * growth,
      isRoomy: isRoomy
    ) {
      ForEach(rows.indices, id: \.self) { row in
        ForEach(0..<columns, id: \.self) { column in
          cell(rows[row], column: column, isHeader: row == 0, isLast: row == rows.count - 1)
        }
      }
    }
    .clipShape(shape)
    .overlay(shape.strokeBorder(theme.colors.border))
  }

  private func cell(_ row: [AttributedString], column: Int, isHeader: Bool, isLast: Bool)
    -> some View
  {
    let alignment = table.columns[column]
    let text = column < row.count ? row[column] : AttributedString()
    return InlineText(text, type: isHeader ? type.with(weight: .semibold) : type, color: ink)
      .multilineTextAlignment(
        alignment == .center ? .center : alignment == .trailing ? .trailing : .leading
      )
      .padding(theme.space(2))
      .frame(
        maxWidth: .infinity, maxHeight: .infinity,
        alignment: alignment == .center
          ? .top : alignment == .trailing ? .topTrailing : .topLeading
      )
      .overlay(alignment: .bottom) {
        if !isLast { Rectangle().fill(theme.colors.border).frame(height: 1) }
      }
      .overlay(alignment: .trailing) {
        if column < table.columns.count - 1 {
          Rectangle().fill(theme.colors.border).frame(width: 1)
        }
      }
      .accessibilityAddTraits(isHeader ? .isHeader : [])
  }
}

/// Cells in rows. A column is as wide as its words, less where they must share the width.
private struct TableLayout: Layout {
  let columns: Int
  let narrowest: CGFloat
  let widest: CGFloat
  /// Whether the table takes the width its words want, in a view that scrolls.
  let isRoomy: Bool

  struct Cache {
    var ideals: [CGFloat] = []
    var width: CGFloat = -1
    var widths: [CGFloat] = []
    var heights: [CGFloat] = []
  }

  func makeCache(subviews: Subviews) -> Cache { Cache() }

  func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = Cache() }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache
  ) -> CGSize {
    measure(&cache, subviews)
    let least = cache.ideals.map { min($0, narrowest) }.reduce(0, +)
    let wanted = cache.ideals.reduce(0, +)
    let width = isRoomy ? wanted : proposal.width.map { max($0, least) } ?? least
    lay(&cache, subviews, width: width)
    return CGSize(width: width, height: cache.heights.reduce(0, +))
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache
  ) {
    measure(&cache, subviews)
    lay(&cache, subviews, width: bounds.width)
    var y = bounds.minY
    for (row, height) in cache.heights.enumerated() {
      var x = bounds.minX
      for (column, width) in cache.widths.enumerated() {
        subviews[row * columns + column].place(
          at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: width, height: height))
        x += width
      }
      y += height
    }
  }

  private func measure(_ cache: inout Cache, _ subviews: Subviews) {
    guard cache.ideals.isEmpty, columns > 0 else { return }
    cache.ideals = Array(repeating: 0, count: columns)
    for (index, view) in subviews.enumerated() {
      let width = min(widest, view.sizeThatFits(.unspecified).width.rounded(.up))
      cache.ideals[index % columns] = max(cache.ideals[index % columns], width)
    }
  }

  private func lay(_ cache: inout Cache, _ subviews: Subviews, width: CGFloat) {
    guard columns > 0, cache.width != width else { return }
    cache.width = width
    cache.widths = Self.widths(of: cache.ideals, narrowest: narrowest, in: width)
    cache.heights = stride(from: 0, to: subviews.count, by: columns).map { start in
      (0..<columns).map { column in
        subviews[start + column]
          .sizeThatFits(ProposedViewSize(width: cache.widths[column], height: nil)).height
      }.max() ?? 0
    }
  }

  /// Shares `width` out: spare room by what each column wants, and a lack from the widest first.
  static func widths(of ideals: [CGFloat], narrowest: CGFloat, in width: CGFloat) -> [CGFloat] {
    let wanted = ideals.reduce(0, +)
    guard wanted > 0 else { return ideals.map { _ in width / CGFloat(max(1, ideals.count)) } }
    if wanted <= width { return ideals.map { $0 + (width - wanted) * $0 / wanted } }
    let floors = ideals.map { min($0, narrowest) }
    let least = floors.reduce(0, +)
    let spare = zip(ideals, floors).map { $0 - $1 }
    let share = max(0, width - least) / max(1, spare.reduce(0, +))
    return zip(floors, spare).map { $0 + $1 * share }
  }
}
