import Foundation
import os

/// Mixes what one sound output plays, each piece at its exact sample.
///
/// The pieces of one sample rate share a line, which the system turns into the output's own rate as
/// one stream: two pieces that follow each other have no seam. The first line is the clock.
final class Mixer: Sendable {
  static let sampleRate = 48000.0
  /// The rates that a buffer of the Web Audio standard may have.
  static let rates = 3000.0...768_000.0

  private struct Piece {
    let id: Int
    let samples: [Float]
    let at: Double
    /// The first frame, once the line has come past `play`.
    var start: Int64?
    var isOver = false
  }

  private struct Line {
    let rate: Double
    var pieces: [Piece] = []
    /// The next frame to render.
    var frame: Int64 = 0
    /// Whether it must first be set to the clock.
    var isLate = true

    init(rate: Double) {
      self.rate = rate
      pieces.reserveCapacity(256)
    }
  }

  private let lines: OSAllocatedUnfairLock<[Line]>
  private let ends: any DispatchSourceUserDataAdd

  /// `ended` is told on `queue` of each piece that was played to its end.
  init(on queue: DispatchQueue, ended: @escaping @Sendable (Int) -> Void) {
    lines = OSAllocatedUnfairLock(
      initialState: [Line(rate: Mixer.sampleRate), Line(rate: 24000)])
    ends = DispatchSource.makeUserDataAddSource(queue: queue)
    ends.setEventHandler { [weak self] in
      for id in self?.takeEnded() ?? [] { ended(id) }
    }
    ends.resume()
  }

  deinit { ends.cancel() }

  /// The rate of each line. The list only grows.
  var lineRates: [Double] { lines.withLock { $0.map(\.rate) } }

  /// How much was rendered, in seconds. It stands still while the system renders nothing.
  var time: Double { lines.withLock { Double($0[0].frame) } / Mixer.sampleRate }

  /// Gives the index of the line when it is a new one.
  func play(_ id: Int, _ samples: [Float], rate: Double, at: Double) -> Int? {
    let piece = Piece(id: id, samples: samples, at: min(max(at, 0), 1e9))
    return lines.withLock { lines in
      if let line = lines.firstIndex(where: { $0.rate == rate }) {
        lines[line].pieces.append(piece)
        return nil
      }
      lines.append(Line(rate: rate))
      lines[lines.count - 1].pieces.append(piece)
      return lines.count - 1
    }
  }

  func stop(_ id: Int) {
    // why: What the lock guards is let go outside it, so that the audio thread never waits for that.
    _ = take { $0.id == id }
  }

  /// The lines are rendered by a new engine from here on.
  func restart() {
    lines.withLock { lines in for line in lines.indices.dropFirst() { lines[line].isLate = true } }
  }

  private func takeEnded() -> [Int] { take(\.isOver).map(\.id) }

  private func take(_ isTaken: @Sendable (Piece) -> Bool) -> [Piece] {
    lines.withLock { lines in
      var taken: [Piece] = []
      for line in lines.indices where lines[line].pieces.contains(where: isTaken) {
        taken += lines[line].pieces.filter(isTaken)
        lines[line].pieces.removeAll(where: isTaken)
      }
      return taken
    }
  }

  /// Writes the next frames of a line, and gives whether there was anything to hear.
  ///
  /// invariant: This runs on the audio thread: it neither allocates nor frees.
  func render(_ index: Int, into out: UnsafeMutableBufferPointer<Float>) -> Bool {
    out.update(repeating: 0)
    let (isHeard, isOver) = lines.withLockUnchecked { lines -> (Bool, Bool) in
      var (isHeard, isOver) = (false, false)
      if index > 0, lines[index].isLate {
        let clock = Double(lines[0].frame) / Mixer.sampleRate * lines[index].rate
        lines[index].frame = max(lines[index].frame, Int64(clock.rounded()))
        lines[index].isLate = false
      }
      let (from, rate) = (lines[index].frame, lines[index].rate)
      let to = from + Int64(out.count)
      for piece in lines[index].pieces.indices where !lines[index].pieces[piece].isOver {
        let start =
          lines[index].pieces[piece].start
          ?? max(from, Int64((lines[index].pieces[piece].at * rate).rounded()))
        lines[index].pieces[piece].start = start
        let end = start + Int64(lines[index].pieces[piece].samples.count)
        let heard = max(from, start)..<max(from, start, min(to, end))
        for frame in heard {
          out[Int(frame - from)] += lines[index].pieces[piece].samples[Int(frame - start)]
        }
        if !heard.isEmpty { isHeard = true }
        if end <= to {
          lines[index].pieces[piece].isOver = true
          isOver = true
        }
      }
      lines[index].frame = to
      return (isHeard, isOver)
    }
    if isOver { ends.add(data: 1) }
    return isHeard
  }
}
