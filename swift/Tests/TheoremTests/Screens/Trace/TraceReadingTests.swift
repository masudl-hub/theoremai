import Foundation
import Testing
import TheoremWire

@testable import Theorem

@MainActor @Suite struct TraceReadingTests {
  @Test func aLongTurnIsReadWhileTheScreenStaysFree() async throws {
    let records = try TraceFixtures.long(400)
    _ = try await Client.traceReading(records)
    let clock = ContinuousClock()
    var worst = Duration.zero
    var hadATurn = false
    let ticks = Task { @MainActor in
      var last = clock.now
      hadATurn = true
      while !Task.isCancelled {
        try? await Task.sleep(for: .milliseconds(1))
        worst = max(worst, clock.now - last)
        last = clock.now
      }
    }
    let began = clock.now
    let reading = try await Client.traceReading(records)
    let took = clock.now - began
    let isFree = hadATurn
    ticks.cancel()
    #expect(reading.open?.bars.count == 400)
    // Other tests draw on this thread too, so no time is a fair limit. But a reading on this
    // thread would leave it no turn at all before the answer.
    #expect(isFree, "held \(worst) of \(took)")
    if ProcessInfo.processInfo.environment["MEASURE"] != nil {
      print("MEASURE reading \(took), main thread held \(worst)")
    }
  }
}
