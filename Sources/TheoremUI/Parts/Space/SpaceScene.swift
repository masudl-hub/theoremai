import SwiftUI
import simd

/// Lines and dots as the shared client packs them: 16 numbers a line, and 10 a dot.
public struct SpaceGeometry: Sendable, Equatable {
  public var segments: [Float]
  public var dots: [Float]

  public init(segments: [Float] = [], dots: [Float] = []) {
    self.segments = segments
    self.dots = dots
  }
}

/// An index of documents as points in a ball.
public struct SpaceMap: Sendable, Equatable {
  public struct Document: Sendable, Hashable {
    /// The document's own number, which its dot and its lines name.
    public var index: Int
    public var position: SIMD3<Float>
    public var cluster: Int

    public init(index: Int, position: SIMD3<Float>, cluster: Int) {
      self.index = index
      self.position = position
      self.cluster = cluster
    }
  }

  /// Changes when the index does, so a new one grows in.
  public var id: String
  public var documents: [Document]
  public var clusterCount: Int
  public var geometry: SpaceGeometry

  public init(id: String, documents: [Document], clusterCount: Int, geometry: SpaceGeometry) {
    self.id = id
    self.documents = documents
    self.clusterCount = clusterCount
    self.geometry = geometry
  }

  public static func == (one: SpaceMap, other: SpaceMap) -> Bool {
    one.id == other.id && one.documents.count == other.documents.count
  }
}

/// Where a query landed among the documents, and which of them it matched.
public struct SpaceQuery: Sendable, Equatable {
  public var position: SIMD3<Float>
  /// The numbers of the documents that stay bright.
  public var matches: Set<Int>
  public var geometry: SpaceGeometry

  public init(position: SIMD3<Float>, matches: Set<Int>, geometry: SpaceGeometry) {
    self.position = position
    self.matches = matches
    self.geometry = geometry
  }
}

/// The ball as it turns: what is where, how bright, and how it is drawn.
@MainActor final class SpaceScene {
  private static let distance: Float = 3.2
  private static let focal: Float = 1 / tan(22 * .pi / 180)
  private static let grow = 0.9
  private static let stagger = 0.6
  private static let reveal = 0.7
  private static let turnTime = 1.2
  private static let spin: Float = 0.05
  private static let dimmed: Float = 0.2

  private struct Slot {
    var bright: Float = 1
    var target: Float = 1
    var hover: Float = 0
    var born: Double = 0
  }

  private(set) var map: SpaceMap?
  private var query: SpaceQuery?
  private var hovered: Int?
  private var slots: [Slot] = []
  private(set) var turn = simd_normalize(
    simd_quatf(angle: 0.35, axis: [1, 0, 0]) * simd_quatf(angle: -0.5, axis: [0, 1, 0]))
  private var turning: (from: simd_quatf, to: simd_quatf, at: Double)?
  private var queryAt = -Double.infinity
  private var isDragging = false
  private var coast: SIMD2<Float> = .zero
  private var draggedAt = 0.0
  private var last = 0.0
  private(set) var isSettled = false
  /// Nothing grows, spins or coasts.
  var isStill = false

  func show(_ map: SpaceMap, query: SpaceQuery?, hovered: Int?, at now: Double) {
    if self.map != map {
      self.map = map
      let count = (map.documents.map(\.index).max() ?? -1) + 1
      slots = Array(repeating: Slot(), count: max(0, count))
      for document in map.documents where document.index >= 0 {
        let turn = Double(document.cluster) / Double(max(map.clusterCount, 1))
        slots[document.index].born = now + Self.stagger * turn
      }
      self.query = nil
    }
    if self.query != query {
      let hasMoved = self.query?.position != query?.position
      self.query = query
      for index in slots.indices {
        slots[index].target = query.map { $0.matches.contains(index) } ?? true ? 1 : Self.dimmed
      }
      if hasMoved {
        queryAt = now
        if let query { face(query.position, at: now) }
      }
    }
    self.hovered = hovered
    isSettled = false
  }

  // MARK: Turning

  private func face(_ point: SIMD3<Float>, at now: Double) {
    let turned = turn.act(point)
    let length = simd_length(turned)
    // A query at the middle faces the reader from every side.
    guard length > 1e-6, length.isFinite else { return }
    let unit = turned / length
    let swing: simd_quatf =
      unit.z < -0.9999
      ? simd_quatf(angle: .pi, axis: [0, 1, 0]) : simd_quatf(from: unit, to: [0, 0, 1])
    turning = (turn, simd_normalize(swing * turn), now)
    if isStill { finishTurn() }
  }

  private func finishTurn() {
    if let turning { turn = turning.to }
    turning = nil
  }

  private func turnBy(_ y: Float, _ x: Float) {
    turn = simd_normalize(
      simd_quatf(angle: y, axis: [0, 1, 0]) * simd_quatf(angle: x, axis: [1, 0, 0]) * turn)
  }

  func drag(by move: CGSize, side: CGFloat, at now: Double) {
    let passed = Float(max(now - draggedAt, 1.0 / 120))
    isDragging = true
    turning = nil
    draggedAt = now
    let speed = 3 / Float(max(side, 1))
    let by = SIMD2(Float(move.width), Float(move.height)) * speed
    turnBy(by.x, by.y)
    // Half this move and half the run before it, so one jump does not decide the fling.
    coast = coast * 0.5 + by * 0.5 / passed
    isSettled = false
  }

  func release(at now: Double) {
    isDragging = false
    if isStill || now - draggedAt > 0.08 { coast = .zero }
    isSettled = false
  }

  /// Moves everything on to `now`.
  func advance(to now: Double) {
    let passed = Float(min(max(now - last, 0), 0.1))
    last = now
    let share: Float = isStill ? 1 : 1 - exp(-passed * 7)
    var isEased = true
    for index in slots.indices {
      let hover: Float = hovered == index ? 1 : 0
      slots[index].bright += (slots[index].target - slots[index].bright) * share
      slots[index].hover += (hover - slots[index].hover) * share
      if abs(slots[index].target - slots[index].bright) > 0.005
        || abs(hover - slots[index].hover) > 0.005
      {
        isEased = false
      }
    }
    move(passed, at: now)
    isSettled = isEased && !isMoving(at: now)
  }

  private func move(_ passed: Float, at now: Double) {
    if let turning {
      let t = Float(min((now - turning.at) / Self.turnTime, 1))
      let eased = t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
      turn = simd_normalize(simd_slerp(turning.from, turning.to, eased))
      if t >= 1 { finishTurn() }
    } else if isDragging {
      return
    } else if simd_length(coast) > 0.01 {
      turnBy(coast.x * passed, coast.y * passed)
      coast *= exp(-4 * passed)
    } else if !isStill, query == nil {
      turnBy(Self.spin * passed, 0)
    }
  }

  private func isMoving(at now: Double) -> Bool {
    if isDragging || turning != nil || simd_length(coast) > 0.01 { return true }
    if isStill { return false }
    if query == nil { return true }
    return now - queryAt < Self.reveal || slots.contains { now < $0.born + Self.grow }
  }

  // MARK: Where things are

  /// How near the reader a turned point is, from 0 at the back to 1 at the front.
  private static func facing(_ point: SIMD3<Float>) -> Float { min(max(0.5 + 0.5 * point.z, 0), 1) }
  private static func size(_ point: SIMD3<Float>) -> CGFloat { CGFloat(0.6 + 0.5 * facing(point)) }

  static func project(_ point: SIMD3<Float>, in size: CGSize) -> CGPoint {
    let scale = CGFloat(focal / (distance - point.z)) * min(size.width, size.height) / 2
    return CGPoint(
      x: size.width / 2 + CGFloat(point.x) * scale, y: size.height / 2 - CGFloat(point.y) * scale)
  }

  /// The document under a finger or a pointer, the nearer one where two are close.
  func pick(_ at: CGPoint, in size: CGSize, reach: CGFloat = 18) -> Int? {
    var best: Int?
    var least = reach * reach
    var depth = -Float.infinity
    for document in map?.documents ?? [] {
      let point = turn.act(document.position)
      let place = Self.project(point, in: size)
      let away = (place.x - at.x) * (place.x - at.x) + (place.y - at.y) * (place.y - at.y)
      let isNearer = away < least + 16 && point.z > depth
      if away < least - 16 || (away < reach * reach && isNearer) {
        best = document.index
        least = away
        depth = point.z
      }
    }
    return best
  }

  // MARK: Drawing

  /// What is drawn in one go: everything of one colour, strength and width.
  private struct Stroke: Hashable {
    var color: SIMD3<UInt8>
    var alpha: UInt8
    var width: UInt8
    var depth: UInt8 = 0
  }

  func draw(in context: GraphicsContext, size: CGSize, scale: CGFloat, isLight: Bool, at now: Double)
  {
    let shown = isStill ? 1 : min((now - queryAt) / Self.reveal, 1)
    let growth = slots.map { slot -> Float in
      guard !isStill else { return 1 }
      let t = Float(min(max((now - slot.born) / Self.grow, 0), 1))
      return 1 - pow(1 - t, 3)
    }
    let layers: [(SpaceGeometry, Float)] = [
      (map?.geometry ?? SpaceGeometry(), 2),
      (query?.geometry ?? SpaceGeometry(), shown >= 1 ? 2 : Float(shown)),
    ]
    var lines: [Stroke: Path] = [:]
    var dots: [Stroke: Path] = [:]
    for (geometry, reveal) in layers {
      add(geometry.segments, to: &lines, size, scale, growth, reveal)
      add(geometry.dots, dots: &dots, size, growth, reveal)
    }
    for (stroke, path) in lines {
      context.stroke(
        path, with: .color(Self.color(stroke, isLight: isLight)),
        lineWidth: CGFloat(stroke.width) / 8)
    }
    for (stroke, path) in dots.sorted(by: { $0.key.depth < $1.key.depth }) {
      context.fill(path, with: .color(Self.color(stroke, isLight: isLight)))
    }
  }

  private func state(_ number: Float, _ growth: [Float]) -> (bright: Float, grown: Float, hover: Float)
  {
    let index = number.isFinite ? Int(max(min(number, 1e8), -8)) : -1
    guard slots.indices.contains(index) else { return (1, 1, 0) }
    return (slots[index].bright, growth[index], slots[index].hover)
  }

  private func add(
    _ values: [Float], to lines: inout [Stroke: Path], _ size: CGSize, _ scale: CGFloat,
    _ growth: [Float], _ reveal: Float
  ) {
    for at in stride(from: 0, through: values.count - 16, by: 16) {
      let isFrame = values[at + 11] < -1.5
      let a = state(values[at + 11], growth)
      let b = state(values[at + 12], growth)
      let along = values[at + 13]
      guard along <= min(a.grown, b.grown) + 1e-4, along <= reveal + 1e-4 else { continue }
      let from = turn.act(SIMD3(values[at], values[at + 1], values[at + 2]))
      let to = turn.act(SIMD3(values[at + 3], values[at + 4], values[at + 5]))
      let middle = (from + to) / 2
      let hover = max(a.hover, b.hover)
      let full =
        CGFloat(values[at + 10]) * (isFrame ? 1 : Self.size(middle)) * CGFloat(1 + 0.8 * hover)
      let hair = 1 / max(scale, 1)
      let near = Self.facing(middle)
      let k = 0.2 + 0.8 * near
      let fade = isFrame ? 0.24 + 0.76 * k * k : 0.18 + 0.82 * near
      var alpha = min(values[at + 9] * min(a.bright, b.bright) * (1 + hover), 1) * fade
      alpha *= Float(min(full / hair, 1))
      var start = Self.project(from, in: size)
      var end = Self.project(to, in: size)
      let length = hypot(end.x - start.x, end.y - start.y)
      let before = CGFloat(values[at + 14]) * Self.size(from) * CGFloat(1 + 0.6 * a.hover)
      let after = CGFloat(values[at + 15]) * Self.size(to) * CGFloat(1 + 0.6 * b.hover)
      guard length.isFinite, length > before + after else { continue }
      let unit = CGVector(dx: (end.x - start.x) / length, dy: (end.y - start.y) / length)
      start = CGPoint(x: start.x + unit.dx * before, y: start.y + unit.dy * before)
      end = CGPoint(x: end.x - unit.dx * after, y: end.y - unit.dy * after)
      let stroke = Stroke(
        color: Self.pack(values, at + 6), alpha: Self.step(alpha),
        width: UInt8(min(max(max(full, hair) * 8, 1), 80)))
      lines[stroke, default: Path()].move(to: start)
      lines[stroke, default: Path()].addLine(to: end)
    }
  }

  private func add(
    _ values: [Float], dots: inout [Stroke: Path], _ size: CGSize, _ growth: [Float],
    _ reveal: Float
  ) {
    for at in stride(from: 0, through: values.count - 10, by: 10) {
      let slot = state(values[at + 8], growth)
      guard values[at + 9] <= slot.grown + 1e-4, values[at + 9] <= reveal + 1e-4 else { continue }
      let point = turn.act(SIMD3(values[at], values[at + 1], values[at + 2]))
      let place = Self.project(point, in: size)
      guard place.x.isFinite, place.y.isFinite else { continue }
      let radius = CGFloat(values[at + 7]) * Self.size(point) * CGFloat(1 + 0.6 * slot.hover)
      let near = Self.facing(point)
      let stroke = Stroke(
        color: Self.pack(values, at + 3),
        alpha: Self.step(values[at + 6] * min(slot.bright, 1) * (0.18 + 0.82 * near)),
        width: 0, depth: UInt8(near * 31))
      dots[stroke, default: Path()].addEllipse(
        in: CGRect(x: place.x - radius, y: place.y - radius, width: radius * 2, height: radius * 2))
    }
  }

  private static func step(_ alpha: Float) -> UInt8 {
    alpha.isFinite ? UInt8(min(max(alpha, 0), 1) * 40) : 0
  }

  private static func pack(_ values: [Float], _ at: Int) -> SIMD3<UInt8> {
    func byte(_ value: Float) -> UInt8 {
      value.isFinite ? UInt8(min(max(value, 0), 1) * 31) * 8 : 0
    }
    return SIMD3(byte(values[at]), byte(values[at + 1]), byte(values[at + 2]))
  }

  /// The shared colours are for a dark ground. On a light one, white turns to ink, and the rest deepen.
  private static func color(_ stroke: Stroke, isLight: Bool) -> Color {
    var rgb = SIMD3<Double>(
      Double(stroke.color.x) / 248, Double(stroke.color.y) / 248, Double(stroke.color.z) / 248)
    if isLight {
      let strength = min((rgb.max() - rgb.min()) / 0.12, 1)
      rgb = rgb * 0.72 * strength + SIMD3(repeating: 0.1) * (1 - strength)
    }
    return Color(.sRGB, red: rgb.x, green: rgb.y, blue: rgb.z, opacity: Double(stroke.alpha) / 40)
  }
}
