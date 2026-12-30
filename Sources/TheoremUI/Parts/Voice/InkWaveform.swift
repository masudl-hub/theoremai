import SwiftUI

/// What a call or a clip is doing, as the wave shows it. The raw values are the shared client's.
public enum InkWaveStatus: String, Sendable, Hashable {
  case disconnected, connecting, reconnecting, connected, ready, listening, speaking, working, error
}

/// How loud each side is, from 0 to 1.
public struct InkWaveLevels: Sendable, Hashable {
  public var input: Double
  public var output: Double

  public init(input: Double = 0, output: Double = 0) {
    self.input = input
    self.output = output
  }
}

/// One frame of a wave, for the shared function that works out how tall its bars are.
public struct InkWaveFrame: Sendable, Hashable {
  /// How many bars to give a height.
  public var count: Int
  public var milliseconds: Double
  public var status: InkWaveStatus
  public var levels: InkWaveLevels
  public var isToolActive: Bool
  public var isFrozen: Bool
}

/// Gives each bar of a frame its height, from 0 to 1.
public typealias InkWaveHeights = @MainActor @Sendable (InkWaveFrame) -> [Double]

private struct InkWaveKey: EnvironmentKey {
  static let defaultValue: InkWaveHeights = { frame in
    Array(repeating: InkWaveMotion.rest, count: frame.count)
  }
}

extension EnvironmentValues {
  /// How tall the bars of every wave are. Set it once, to the shared client's function.
  public var theoremInkWave: InkWaveHeights {
    get { self[InkWaveKey.self] }
    set { self[InkWaveKey.self] = newValue }
  }
}

/// The room a wave is drawn for.
public enum InkWaveShape: Sendable, Hashable, CaseIterable {
  /// Keeps its shape, and grows its lines with it.
  case standard
  /// Fills a large room.
  case hero
  /// A small card or a button.
  case pill
  /// A long, low line.
  case strip

  public var barCount: Int {
    switch self {
    case .standard, .pill: 21
    case .hero: 45
    case .strip: 120
    }
  }

  var view: CGSize {
    switch self {
    case .standard: CGSize(width: 480, height: 320)
    case .hero: CGSize(width: 960, height: 720)
    case .pill: CGSize(width: 480, height: 120)
    case .strip: CGSize(width: 1600, height: 48)
    }
  }
}

/// Vertical lines that stand on one edge and move with a voice.
public struct InkWaveform: View {
  private let shape: InkWaveShape
  private let status: InkWaveStatus
  private let isToolActive: Bool
  private let isFrozen: Bool
  private let levels: @MainActor () -> InkWaveLevels
  @State private var motion = InkWaveMotion()
  @State private var isResting = false
  @Environment(\.theoremInkWave) private var heights
  @Environment(\.drawsStill) private var isStill
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `levels` is read on each frame, so a voice moves the bars with no new view.
  public init(
    _ shape: InkWaveShape = .standard, status: InkWaveStatus = .disconnected,
    isToolActive: Bool = false, isFrozen: Bool = false,
    levels: @escaping @MainActor () -> InkWaveLevels = { InkWaveLevels() }
  ) {
    self.shape = shape
    self.status = status
    self.isToolActive = isToolActive
    self.isFrozen = isFrozen
    self.levels = levels
  }

  public var body: some View {
    let isPaused = isStill || (isFrozen && isResting)
    TimelineView(.animation(paused: isPaused)) { timeline in
      let now = timeline.date.timeIntervalSinceReferenceDate
      Canvas { context, size in
        let targets = heights(frame(at: now))
        if isStill {
          motion.settle(at: targets, count: shape.barCount)
        } else {
          motion.step(
            to: targets, count: shape.barCount, at: now,
            ease: isFrozen ? 0.2 : reducesMotion ? 0.04 : 0.14)
        }
        context.stroke(
          Self.lines(motion.bars, shape: shape, in: size), with: .foreground,
          style: StrokeStyle(lineWidth: shape == .standard ? 2 * Self.scale(shape, size) : 2))
      }
    }
    .task(id: isFrozen) { await restWhenSettled() }
    .accessibilityHidden(true)
  }

  /// Stops the frames of a frozen wave once its bars stand still.
  ///
  /// why: this looks from outside the frames. An `onChange` of the frame's date runs more than once
  /// in a frame when the system draws the screen again, as it does while the app is inactive.
  private func restWhenSettled() async {
    isResting = false
    while isFrozen, !isResting {
      do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
      isResting = motion.isSettled
    }
  }

  private func frame(at now: Double) -> InkWaveFrame {
    InkWaveFrame(
      count: shape.barCount, milliseconds: now.truncatingRemainder(dividingBy: 86_400) * 1000,
      status: status, levels: isFrozen ? InkWaveLevels() : levels(), isToolActive: isToolActive,
      isFrozen: isFrozen)
  }

  private static func scale(_ shape: InkWaveShape, _ size: CGSize) -> CGFloat {
    min(size.width / shape.view.width, size.height / shape.view.height)
  }

  /// The bars as lines, up from the foot of `size`.
  static func lines(_ bars: [Double], shape: InkWaveShape, in size: CGSize) -> Path {
    guard !bars.isEmpty, size.width > 0, size.height > 0 else { return Path() }
    let view = shape.view
    let stroke: CGFloat = 2
    let count = CGFloat(bars.count)
    let gap = (view.width - stroke * count) / (count + 1)
    let fit = scale(shape, size)
    let keeps = shape == .standard
    let across = keeps ? fit : size.width / view.width
    let up = keeps ? fit : size.height / view.height
    let start = keeps ? (size.width - view.width * fit) / 2 : 0
    var path = Path()
    for (index, bar) in bars.enumerated() {
      let x = start + (gap + CGFloat(index) * (stroke + gap) + stroke / 2) * across
      path.move(to: CGPoint(x: x, y: size.height))
      path.addLine(to: CGPoint(x: x, y: size.height - CGFloat(bar) * (view.height - 4) * up))
    }
    return path
  }
}

/// The bars' heights between frames.
@MainActor final class InkWaveMotion {
  nonisolated static let rest = 0.06

  private(set) var bars: [Double] = []
  private(set) var isSettled = false
  private var last: Double?

  /// Moves each bar a share of its way, `ease` of it in a sixtieth of a second.
  func step(to targets: [Double], count: Int, at now: Double, ease: Double) {
    fit(count)
    let passed = min(max(now - (last ?? now - 1.0 / 60), 0), 0.1)
    last = now
    let share = 1 - pow(1 - ease, passed * 60)
    var most = 0.0
    for index in bars.indices {
      let target = Self.height(targets, index)
      bars[index] += (target - bars[index]) * share
      most = max(most, abs(target - bars[index]))
    }
    isSettled = most < 0.002
  }

  func settle(at targets: [Double], count: Int) {
    fit(count)
    for index in bars.indices { bars[index] = Self.height(targets, index) }
    isSettled = true
  }

  private func fit(_ count: Int) {
    if bars.count != count { bars = Array(repeating: Self.rest, count: count) }
  }

  private static func height(_ targets: [Double], _ index: Int) -> Double {
    guard index < targets.count, targets[index].isFinite else { return rest }
    return min(max(targets[index], 0), 1)
  }
}
