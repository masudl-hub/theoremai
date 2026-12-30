import Testing
import TheoremWire

@testable import Theorem

/// The core takes what an app calls in the order in which the app calls it.
@Suite struct CallOrderTests {
  @Test @MainActor func twoPressesReachTheCoreInTheirOrder() async throws {
    let world = ScriptedWorld(endpoint: "/api/host")
    let host = HostController(world.connection, endpoint: "/api/host")
    var pressed: [String] = []
    for turn in 0..<150 {
      let names = ["first \(turn)", "second \(turn)"]
      pressed += names
      let presses = names.map { name in Task { try await host.run(name, .null) } }
      for press in presses { _ = try await press.value }
    }
    let ran = host.state.calls.map(\.name)
    #expect(ran == pressed || ran == pressed.reversed())
    await world.connection.shutDown()
  }
}
