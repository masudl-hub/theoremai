import SwiftUI

/// A few values as rings, the first outermost, with their names and numbers beside them.
public struct RadialBars: View {
  private let rows: [ChartRow]
  private let limit: Double?
  private let format: (Double) -> String
  @State private var picked: ChartRow?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  private static let fills: [ChartFill] = [.clear, .shade1, .shade2, .shade3]

  public init(_ rows: [ChartRow], max: Double? = nil, format: @escaping (Double) -> String) {
    self.rows = rows
    self.limit = max
    self.format = format
  }

  public var body: some View {
    RadialFrame(
      entries: rows.enumerated().map { index, row in
        ChartKey.Entry(
          id: row.id, name: row.name, value: format(row.value), style: style(index))
      }
    ) {
      GeometryReader { proxy in
        Canvas { context, size in draw(in: &context, size: size) }
          .contentShape(Circle())
          .onTapGesture { point in
            picked = rows.indices.first { ring($0, size: proxy.size).contains(point) }
              .map { rows[$0] }
          }
          .popover(item: $picked, attachmentAnchor: .rect(anchor(in: proxy.size))) {
            ChartTip(title: $0.name, lines: [format($0.value)] + ($0.detail.map { [$0] } ?? []))
          }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityChildren {
        ForEach(rows) { row in
          Text(verbatim: row.name).accessibilityValue(
            [format(row.value), row.detail].compactMap { $0 }.joined(separator: ", "))
        }
      }
    }
  }

  private func anchor(in size: CGSize) -> Anchor<CGRect>.Source {
    guard let picked, let index = rows.firstIndex(where: { $0.id == picked.id }) else {
      return .bounds
    }
    let ring = ring(index, size: size)
    return .rect(
      CGRect(
        x: ring.center.x - 1, y: ring.center.y - (ring.inner + ring.outer) / 2, width: 2, height: 2))
  }

  /// The whole ring of a row, on which its bar lies.
  private func ring(_ index: Int, size: CGSize) -> RingPart {
    let outer = min(size.width, size.height) / 2
    let step = outer * (1 - 0.22) / CGFloat(max(1, rows.count))
    return RingPart(
      center: CGPoint(x: size.width / 2, y: size.height / 2),
      inner: outer - step * CGFloat(index + 1) + min(3, step * 0.25),
      outer: outer - step * CGFloat(index), start: 0, end: 1)
  }

  private func style(_ index: Int) -> AnyShapeStyle {
    theme.charts.style(rows[index], or: Self.fills[index % Self.fills.count], in: scheme)
  }

  private func draw(in context: inout GraphicsContext, size: CGSize) {
    guard !rows.isEmpty else { return }
    let top = max(limit ?? rows.map(\.length).max() ?? 0, .leastNonzeroMagnitude)
    for (index, row) in rows.enumerated() {
      let ring = ring(index, size: size)
      context.fill(ring.path, with: .color(theme.colors.neutral.color(in: scheme)))
      let share = min(1, row.length / top)
      guard share > 0 else { continue }
      var bar = ring
      bar.end = share
      context.fill(bar.path(corner: 4), with: .style(style(index)))
    }
  }
}

/// A part of a sunburst, which can have parts of its own.
public struct SunburstPart: Identifiable, Sendable, Hashable {
  public let id: String
  public var name: String
  /// How much the part is. Without it, a part is the sum of its children.
  public var value: Double?
  /// Nil takes the fill of the part it is in, or the chart's own order.
  public var fill: ChartFill?
  public var detail: String?
  public var children: [SunburstPart]

  public init(
    id: String, name: String, value: Double? = nil, fill: ChartFill? = nil,
    detail: String? = nil, children: [SunburstPart] = []
  ) {
    self.id = id
    self.name = name
    self.value = value
    self.fill = fill
    self.detail = detail
    self.children = children
  }

  var total: Double {
    if let value, value.isFinite { return max(0, value) }
    return children.reduce(0) { $0 + $1.total }
  }

  var depth: Int { 1 + (children.map(\.depth).max() ?? 0) }
}

/// Parts of a whole as rings, each part's own parts outside it.
public struct Sunburst: View {
  private let parts: [SunburstPart]
  private let format: (Double) -> String
  @State private var picked: SunburstArc?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  public init(_ parts: [SunburstPart], format: @escaping (Double) -> String) {
    self.parts = parts
    self.format = format
  }

  public var body: some View {
    let arcs = SunburstArc.arcs(of: parts)
    RadialFrame(
      entries: parts.enumerated().map { index, part in
        ChartKey.Entry(
          id: part.id, name: part.name, value: format(part.total),
          style: theme.charts.style(SunburstArc.fill(of: part, at: index), in: scheme),
          isQuiet: picked.map { $0.root != part.id } ?? false)
      }
    ) {
      GeometryReader { proxy in
        Canvas { context, size in
          for arc in arcs { draw(arc, of: arcs, in: &context, size: size) }
        }
        .contentShape(Circle())
        .onTapGesture { point in
          picked = arcs.first { ring($0, of: arcs, size: proxy.size).contains(point) }
        }
        .popover(item: $picked, attachmentAnchor: .rect(anchor(of: arcs, in: proxy.size))) {
          ChartTip(title: $0.name, lines: [format($0.value)] + ($0.detail.map { [$0] } ?? []))
        }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityChildren {
        ForEach(arcs) { arc in
          Text(verbatim: arc.name).accessibilityValue(
            [format(arc.value), arc.detail].compactMap { $0 }.joined(separator: ", "))
        }
      }
    }
  }

  private func anchor(of arcs: [SunburstArc], in size: CGSize) -> Anchor<CGRect>.Source {
    guard let picked else { return .bounds }
    let middle = ring(picked, of: arcs, size: size).middle
    return .rect(CGRect(x: middle.x - 1, y: middle.y - 1, width: 2, height: 2))
  }

  private func ring(_ arc: SunburstArc, of arcs: [SunburstArc], size: CGSize) -> RingPart {
    let outer = min(size.width, size.height) / 2
    let inner = outer * 0.22
    let step = (outer - inner) / CGFloat(max(1, (arcs.map(\.level).max() ?? 0) + 1))
    let from = inner + step * CGFloat(arc.level)
    return RingPart(
      center: CGPoint(x: size.width / 2, y: size.height / 2), inner: from + min(2, step * 0.2),
      outer: from + step, start: arc.start, end: arc.end)
  }

  private func draw(
    _ arc: SunburstArc, of arcs: [SunburstArc], in context: inout GraphicsContext, size: CGSize
  ) {
    let path = ring(arc, of: arcs, size: size).path
    var layer = context
    layer.opacity = (picked == nil || picked?.id == arc.id ? 1 : 0.4)
    layer.fill(path, with: .style(theme.charts.style(arc.fill, in: scheme)))
    // The gap between parts is a line in the card's own colour, so that thin parts stay in place.
    if arc.end - arc.start < 1 {
      context.stroke(path, with: .color(theme.colors.card.color(in: scheme)), lineWidth: 1.5)
    }
  }
}

/// One part's place on its ring, in turns from the top.
struct SunburstArc: Identifiable, Hashable {
  let id: String
  let root: String
  let name: String
  let detail: String?
  let value: Double
  let fill: ChartFill
  let level: Int
  let start: Double
  let end: Double

  static func fill(of part: SunburstPart, at index: Int) -> ChartFill {
    part.fill ?? [.clear, .shade1, .shade2, .shade3][index % 4]
  }

  static func arcs(of parts: [SunburstPart]) -> [SunburstArc] {
    let total = parts.reduce(0) { $0 + $1.total }
    guard total > 0 else { return [] }
    var arcs: [SunburstArc] = []
    func add(
      _ part: SunburstPart, path: String, root: String, fill: ChartFill, level: Int,
      from: Double, scale: Double
    ) -> Double {
      let share = part.total * scale
      guard share > 0 else { return from }
      arcs.append(
        SunburstArc(
          id: path, root: root, name: part.name, detail: part.detail, value: part.total,
          fill: fill, level: level, start: from, end: min(1, from + share)))
      // Parts that add up to more than the part they are in share its room.
      let inside = part.children.reduce(0) { $0 + $1.total }
      let scale = inside > part.total ? share / inside : scale
      var start = from
      for child in part.children {
        start = add(
          child, path: "\(path)/\(child.id)", root: root, fill: child.fill ?? fill,
          level: level + 1, from: start, scale: scale)
      }
      return from + share
    }
    var start = 0.0
    for (index, part) in parts.enumerated() {
      start = add(
        part, path: part.id, root: part.id, fill: fill(of: part, at: index), level: 0, from: start,
        scale: 1 / total)
    }
    return arcs
  }
}

/// A stretch of a ring, in turns clockwise from the top.
struct RingPart {
  var center: CGPoint
  var inner: CGFloat
  var outer: CGFloat
  var start: Double
  var end: Double

  private func angle(_ turn: Double) -> Angle { .degrees(turn * 360 - 90) }

  var path: Path {
    Path { path in
      path.addArc(
        center: center, radius: outer, startAngle: angle(start), endAngle: angle(end),
        clockwise: false)
      if end - start >= 1 { path.closeSubpath() }
      path.addArc(
        center: center, radius: inner, startAngle: angle(end), endAngle: angle(start),
        clockwise: true)
      path.closeSubpath()
    }
  }

  /// The stretch with round corners, as far as its thickness and length allow.
  func path(corner: CGFloat) -> Path {
    let thick = outer - inner
    let round = min(corner, thick / 2, CGFloat(end - start) * .pi * inner)
    guard round > 0.5, end - start < 1 else { return path }
    let inset = RingPart(
      center: center, inner: inner + round, outer: outer - round,
      start: start + Double(round / (2 * .pi * (inner + thick / 2))),
      end: end - Double(round / (2 * .pi * (inner + thick / 2))))
    guard inset.end > inset.start else { return path }
    let core = inset.path
    return core.union(
      core.strokedPath(StrokeStyle(lineWidth: round * 2, lineCap: .round, lineJoin: .round)))
  }

  var middle: CGPoint {
    let turn = angle((start + end) / 2).radians
    let radius = (inner + outer) / 2
    return CGPoint(
      x: center.x + CGFloat(cos(turn)) * radius, y: center.y + CGFloat(sin(turn)) * radius)
  }

  func contains(_ point: CGPoint) -> Bool {
    let (dx, dy) = (point.x - center.x, point.y - center.y)
    let far = hypot(dx, dy)
    guard far >= inner, far <= outer else { return false }
    var turn = Double(atan2(dy, dx)) / (2 * .pi) + 0.25
    if turn < 0 { turn += 1 }
    return turn >= start && turn < end
  }
}

/// A round chart with its key beside it, or under it where there is no room.
private struct RadialFrame<Chart: View>: View {
  let entries: [ChartKey.Entry]
  @ViewBuilder let chart: Chart
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if !entries.isEmpty { both }
  }

  private var both: some View {
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .center, spacing: theme.space(4)) {
        chart.frame(width: 180, height: 180)
        key.frame(minWidth: 140 * growth, maxWidth: .infinity)
      }
      VStack(spacing: theme.space(3)) {
        chart.frame(width: 180, height: 180)
        key
      }
      .frame(maxWidth: .infinity)
    }
  }

  private var key: some View { ChartKey(entries: entries, isColumn: true) }
}
