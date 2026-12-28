import Foundation
import SwiftUI
import Testing

@testable import Theorem
@testable import TheoremUI

@MainActor struct FormatTests {
  @Test func numbersReadAsOnTheWeb() {
    #expect(Formats.compact(1_234) == "1.2K")
    #expect(Formats.percent(0.256) == "26%")
    #expect(Formats.usd(0.000123) == "$0.000123")
    #expect(Formats.usd(2) == "$2.00")
    #expect(Formats.bytes(512) == "512B")
    #expect(Formats.bytes(1536) == "1.5kB")
  }

  /// The wave asks the core on each frame of the screen, so it may take only a little of one.
  @Test func aFrameOfTheWaveIsQuick() {
    let clock = ContinuousClock()
    var last: [Double] = []
    let took = clock.measure {
      for frame in 0..<200 {
        last = SharedWave.heights(
          InkWaveFrame(
            count: 40, milliseconds: Double(frame) * 16, status: .speaking,
            levels: InkWaveLevels(input: 0.1, output: 0.6), isToolActive: false, isFrozen: false))
      }
    }
    #expect(last.count == 40)
    #expect(last.contains { $0 > 0 })
    #expect(took / 200 < .milliseconds(4))
  }
}
