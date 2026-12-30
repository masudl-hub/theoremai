import SwiftUI

extension View {
  /// Centres the view in the chat's column: half of the space, but at least 640 points, or all of a
  /// narrower space. `theoremColumnWidth(_:)` changes the width.
  func inReadingColumn() -> some View { modifier(ReadingColumn()) }

  /// The most width that the transcript and the composer take, from the width there is.
  public func theoremColumnWidth(_ width: @escaping @Sendable (CGFloat) -> CGFloat) -> some View {
    environment(\.columnWidth, width)
  }
}

private struct ColumnWidthKey: EnvironmentKey {
  static let defaultValue: @Sendable (CGFloat) -> CGFloat = { max($0 / 2, min($0, 640)) }
}

extension EnvironmentValues {
  fileprivate var columnWidth: @Sendable (CGFloat) -> CGFloat {
    get { self[ColumnWidthKey.self] }
    set { self[ColumnWidthKey.self] = newValue }
  }
}

private struct ReadingColumn: ViewModifier {
  @Environment(\.columnWidth) private var width
  func body(content: Content) -> some View { ColumnLayout(width: width) { content } }
}

private struct ColumnLayout: Layout {
  let width: @Sendable (CGFloat) -> CGFloat

  private func inner(_ proposal: ProposedViewSize) -> ProposedViewSize {
    guard let whole = proposal.width, whole.isFinite else { return proposal }
    return ProposedViewSize(width: min(whole, max(0, width(whole))), height: proposal.height)
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) -> CGSize {
    let size = subviews.first?.sizeThatFits(inner(proposal)) ?? .zero
    guard let whole = proposal.width, whole.isFinite else { return size }
    return CGSize(width: whole, height: size.height)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) {
    let size = ProposedViewSize(width: bounds.width, height: bounds.height)
    subviews.first?.place(
      at: CGPoint(x: bounds.midX, y: bounds.minY), anchor: .top, proposal: inner(size))
  }
}
