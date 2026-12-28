import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor @Suite(.serialized) struct HostConsoleTests {
  private static let described = """
    {"type":"host","id":"h","observability":{"record":true},"tools":[
    {"name":"find_order","description":"Look an order up","kind":"function","access":"read-only",
    "permission":"auto","inputSchema":{"type":"object","required":["id"],"properties":{
    "id":{"type":"string","minLength":1,"default":"A-17","description":"The order's number"},
    "deep":{"type":"boolean"},"limit":{"type":"number","minimum":1,"maximum":50,"default":2.5},
    "status":{"enum":["open","closed","lost"]},"tags":{"type":"array","items":{"type":"string"}},
    "since":{"type":"string","format":"date"}}},"outputSchema":{"type":"object"}},
    {"name":"delete_order","description":"Delete it","kind":"http","access":"destructive",
    "permission":"always_confirm","inputSchema":{"type":"object","properties":{}},"outputSchema":{}}]}
    """

  private static func line(_ name: String, _ phase: String) -> String {
    #"{"type":"tool","tool":{"name":"\#(name)","callId":"c1","operationId":"op-1",\#(phase)}}"#
      + "\n"
  }
  private static func start(_ name: String) -> String {
    line(name, #""arguments":{},"stepId":"s1""#)
  }
  private static let done = #"{"type":"done"}"# + "\n"

  @Test func aCallRunsAndShowsItsResult() async throws {
    let reply =
      Self.start("find_order")
      + Self.line(
        "find_order",
        #""at":1,"phase":"complete","output":{"id":"A-17","total":42.5,"items":["tea","\#(longWord)"]}"#
      )
      + Self.done
    let world = try await ConsoleWorld(Self.described) { _, _ in ("200 OK", reply) }
    let host = HostController(world.connection)
    let stage = Stage(height: 2_000) { TheoremHost(host) }
    try await until("the profile") { host.state.iface != nil }
    stage.settle(0.3)
    #expect(!stage.says(words(.toolAccessDestructive)))
    #expect(stage.press(words(.hostRun)), "\(stage.said)")
    try await until("the call") { host.state.calls.first?.isRunning == false }
    stage.settle(0.4)
    #expect(world.bodies.first?["name"] == "find_order")
    #expect(world.bodies.first?["input"]?["id"] == "A-17")
    #expect(stage.says("42.5"), "\(stage.said)")
    #expect(stage.press(words(.hostRun)))
    try await until("a second call") { host.state.calls.filter { !$0.isRunning }.count == 2 }
    stage.settle(0.3)
    #expect(stage.says(words(.hostEarlier)))
    try await drawConsole("host", height: 2_000) { TheoremHost(host) }
  }

  @Test func aCallThatWaitsAtAGateTakesTheAnswer() async throws {
    let gate =
      Self.start("delete_order")
      + Self.line(
        "delete_order",
        #""at":1,"phase":"gate","gate":{"kind":"permission","tool":"delete_order","permission":"always_confirm"}"#
      )
    let settled =
      Self.line("delete_order", #""at":2,"phase":"complete","output":{"deleted":true}"#) + Self.done
    let described = """
      {"type":"host","id":"h","tools":[{"name":"delete_order","description":"Delete it","kind":"http",
      "access":"destructive","permission":"always_confirm",
      "inputSchema":{"type":"object","properties":{}},"outputSchema":{}}]}
      """
    let world = try await ConsoleWorld(described) { path, _ in
      ("200 OK", path.hasSuffix("invoke") ? settled : gate)
    }
    let host = HostController(world.connection)
    let stage = Stage(height: 1_000) { TheoremHost(host) }
    try await until("the profile") { host.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.says(words(.toolAccessDestructive)), "\(stage.said)")
    #expect(stage.press(words(.hostRun)))
    try await until("the gate") { host.state.calls.first?.isRunning == false }
    stage.settle(0.6)
    #expect(!stage.says("Deleted"))
    try await drawStage("host-gate", stage: stage)
    #expect(stage.press(words(.gateApprovalApprove)), "\(stage.said)")
    try await until("the answer") { world.bodies.last?["decision"] == "approve" }
    try await until("the result") { stage.says("Deleted") }
    #expect(stage.element(words(.gateApprovalApprove)) == nil)
    #expect(world.reports.all.isEmpty)
  }

  @Test func aCallThatFailsSaysWhy() async throws {
    let world = try await ConsoleWorld(Self.described) { _, _ in
      ("403 Forbidden", #"{"error":"You cannot see this order.","errorKind":"auth"}"#)
    }
    let host = HostController(world.connection)
    let stage = Stage(height: 1_800) { TheoremHost(host) }
    try await until("the profile") { host.state.iface != nil }
    stage.settle(0.3)
    stage.press(words(.hostRun))
    try await until("the call") { host.state.calls.first?.isRunning == false }
    stage.settle(0.4)
    let failure = try #require(host.state.calls.first?.failure)
    #expect(stage.says(failure.error), "\(stage.said)")
  }

  @Test func aHostWithNoToolsSaysSo() async throws {
    let world = try await ConsoleWorld(#"{"type":"host","id":"h","tools":[]}"#)
    let host = HostController(world.connection)
    let stage = Stage { TheoremHost(host) }
    try await until("the profile") { host.state.iface != nil }
    stage.settle(0.3)
    #expect(stage.says(words(.hostNoTools)))
    #expect(stage.element(words(.hostRun)) == nil)
  }
}
