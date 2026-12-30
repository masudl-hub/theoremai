import Foundation
import SwiftUI
import Testing
import simd

@testable import TheoremUI

private func ball(_ count: Int) -> SpaceMap {
  var documents: [SpaceMap.Document] = []
  var dots: [Float] = []
  var lines: [Float] = []
  for index in 0..<count {
    let turn = Float(index) * 2.39996
    let z: Float = 1 - 2 * (Float(index) + 0.5) / Float(count)
    let rim = (1 - z * z).squareRoot() * 0.9
    let point = SIMD3<Float>(rim * cos(turn), rim * sin(turn), z * 0.9)
    let tint: [Float] = index % 2 == 0 ? [0.4, 0.75, 0.9] : [0.9, 0.6, 0.6]
    documents.append(.init(index: index, position: point, cluster: index % 2))
    dots += [point.x, point.y, point.z] + tint + [1, 2.6, Float(index), 0]
    if index > 1, index < 400 {
      let from = documents[index - 2].position
      lines += [from.x, from.y, from.z, point.x, point.y, point.z] + tint
      lines += [0.4, 0.5, Float(index - 2), Float(index), 1, 4, 4]
    }
  }
  for step in 0..<96 {
    let a = Float(step) / 96 * 2 * .pi
    let b = Float(step + 1) / 96 * 2 * .pi
    lines += [cos(a), sin(a), 0, cos(b), sin(b), 0, 0.88, 0.9, 0.94, 0.29, 0.7, -2, -2, 0, 0, 0]
  }
  return SpaceMap(
    id: "\(count)", documents: documents, clusterCount: 2,
    geometry: SpaceGeometry(segments: lines, dots: dots))
}

@MainActor @Suite struct SpaceTests {
  @Test func aQueryTurnsToTheFront() {
    let scene = SpaceScene()
    let map = ball(50)
    let points: [SIMD3<Float>] = [[0, 0, -1], [0.3, -0.8, 0.1], [1, 0, 0]]
    for point in points {
      let query = SpaceQuery(position: point, matches: [1], geometry: SpaceGeometry())
      scene.show(map, query: query, hovered: nil, at: 0)
      for step in 0...200 { scene.advance(to: Double(step) / 60) }
      let place = simd_normalize(scene.turn.act(point))
      #expect(place.z > 0.999)
      #expect(scene.isSettled)
      scene.show(map, query: nil, hovered: nil, at: 0)
    }
  }

  @Test func aQueryInTheMiddleOrBrokenDoesNotBreakTheTurn() {
    let scene = SpaceScene()
    let points: [SIMD3<Float>] = [.zero, [.nan, 0, 0], [.infinity, 0, 0]]
    for point in points {
      let query = SpaceQuery(position: point, matches: [], geometry: SpaceGeometry())
      scene.show(ball(5), query: query, hovered: nil, at: 0)
      for step in 0...100 { scene.advance(to: Double(step) / 30) }
      #expect(scene.turn.vector.x.isFinite)
    }
  }

  @Test func picksTheDotUnderAFinger() {
    let scene = SpaceScene()
    scene.isStill = true
    let map = ball(40)
    scene.show(map, query: nil, hovered: nil, at: 0)
    let size = CGSize(width: 300, height: 300)
    let front = map.documents.max { scene.turn.act($0.position).z < scene.turn.act($1.position).z }!
    let place = SpaceScene.project(scene.turn.act(front.position), in: size)
    #expect(scene.pick(place, in: size) == front.index)
    #expect(scene.pick(CGPoint(x: -500, y: 0), in: size) == nil)
  }

  @Test func aFlingComesToRestAndStillnessIsKept() {
    let scene = SpaceScene()
    let query = SpaceQuery(position: .zero, matches: [], geometry: SpaceGeometry())
    scene.show(ball(5), query: query, hovered: nil, at: 0)
    for step in 0...300 { scene.advance(to: Double(step) / 60) }
    scene.drag(by: CGSize(width: 30, height: 0), side: 300, at: 5.1)
    scene.drag(by: CGSize(width: 30, height: 0), side: 300, at: 5.12)
    scene.release(at: 5.13)
    scene.advance(to: 5.14)
    #expect(!scene.isSettled)
    for step in 0...300 { scene.advance(to: 5.14 + Double(step) / 60) }
    #expect(scene.isSettled)
  }

  @Test func drawsSpaces() throws {
    let map = ball(200)
    let at = map.documents[30].position * 0.8
    let query = SpaceQuery(
      position: at, matches: [3, 30],
      geometry: SpaceGeometry(dots: [at.x, at.y, at.z, 0.97, 0.98, 1, 1, 3.6, -1, 0]))
    let shot = try Snapshot.draw("space") {
      VStack {
        EmbeddingSpaceView(map, selected: .constant(3), label: "Space") { "Document \($0)" }
        EmbeddingSpaceView(map, query: query, selected: .constant(nil), label: "Space") { _ in "" }
      }
    }
    #expect(shot.hasInk)
    let broken = SpaceMap(
      id: "broken", documents: [.init(index: -4, position: [.nan, 0, 0], cluster: 9)],
      clusterCount: 0,
      geometry: SpaceGeometry(
        segments: Array(repeating: .nan, count: 21), dots: Array(repeating: .infinity, count: 13)))
    _ = try Snapshot.draw("space-broken") {
      EmbeddingSpaceView(broken, selected: .constant(77), label: "Space") { _ in "" }
    }
    let clock = ContinuousClock()
    let time = try clock.measure {
      _ = try Snapshot.draw("space-many") {
        EmbeddingSpaceView(ball(5_000), selected: .constant(nil), label: "Space") { _ in "" }
      }
    }
    #expect(time < .seconds(5))
  }
}

@MainActor @Observable private final class Wave {
  var isFrozen = false
  @ObservationIgnored var frames = 0
}

private struct ShownWave: View {
  let wave: Wave
  var body: some View {
    InkWaveform(status: .speaking, isFrozen: wave.isFrozen)
      .environment(\.theoremInkWave) { frame in
        wave.frames += 1
        return Array(repeating: frame.isFrozen ? 0.06 : 0.8, count: frame.count)
      }
  }
}

@MainActor @Suite struct VoiceTests {
  @Test func barsEaseAndComeToRest() {
    let motion = InkWaveMotion()
    motion.step(to: [1, .nan], count: 3, at: 0, ease: 0.14)
    #expect(motion.bars.count == 3)
    #expect(motion.bars[0] > 0.06 && motion.bars[0] < 0.3)
    #expect(motion.bars[1] == InkWaveMotion.rest)
    for step in 1...120 { motion.step(to: [1], count: 3, at: Double(step) / 60, ease: 0.14) }
    #expect(motion.isSettled)
    #expect(InkWaveform.lines([], shape: .pill, in: CGSize(width: 9, height: 9)).isEmpty)
    #expect(InkWaveform.lines([1], shape: .pill, in: .zero).isEmpty)
  }

  /// A frozen wave must not keep the phone drawing: its frames stop once the bars stand still, and
  /// come back with the voice.
  @Test func aFrozenWaveStopsDrawing() async throws {
    let wave = Wave()
    let window = NSWindow(
      contentRect: CGRect(x: 0, y: 0, width: 200, height: 120), styleMask: [.borderless],
      backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.alphaValue = 0.02
    window.contentView = NSHostingView(rootView: ShownWave(wave: wave))
    window.orderFrontRegardless()
    defer { window.close() }

    func drawsAgain() async throws {
      let before = wave.frames
      try await until("the wave draws") { wave.frames > before + 5 }
    }
    func stops() async throws {
      var (seen, still) = (wave.frames, 0)
      try await until("the wave stops") {
        still = wave.frames == seen ? still + 1 : 0
        seen = wave.frames
        return still > 150
      }
    }
    try await drawsAgain()
    wave.isFrozen = true
    try await stops()
    wave.isFrozen = false
    try await drawsAgain()
    wave.isFrozen = true
    try await stops()
  }

  @Test func barsStandInsideTheirRoom() {
    for shape in InkWaveShape.allCases {
      let bars = Array(repeating: 1.0, count: shape.barCount)
      let size = CGSize(width: 320, height: 90)
      let box = InkWaveform.lines(bars, shape: shape, in: size).boundingRect
      #expect(box.minX >= 0 && box.maxX <= 320)
      #expect(box.minY >= 0 && box.maxY <= 90.001)
    }
  }

  @Test func drawsWaves() throws {
    let shot = try Snapshot.draw("voice") {
      VStack(alignment: .leading, spacing: 16) {
        InkWaveform(status: .speaking).frame(height: 160)
        InkWaveform(.hero, status: .listening).frame(height: 200)
        InkWaveform(.strip, status: .working).frame(height: 24)
        HStack {
          VoiceNote(url: nil, labels: VoiceNoteLabels(play: "Play", pause: "Pause"))
          VoiceNote(
            url: nil, labels: VoiceNoteLabels(play: "Play", pause: "Pause", remove: "Remove")) {}
        }
      }
      .environment(\.theoremInkWave) { frame in
        (0..<frame.count).map { 0.5 + 0.45 * sin(Double($0) * 0.7) }
      }
    }
    #expect(shot.hasInk)
  }
}
