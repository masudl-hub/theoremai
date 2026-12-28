import Foundation
import SwiftUI
import Testing

@testable import TheoremUI

private let long = String(repeating: "Donaudampfschifffahrtsgesellschaft 👩🏽‍🚀 ", count: 6)
private let panelLabels = SidePanelLabels(
  name: "Trace", show: "Show", hide: "Hide", resize: "Resize")
private let approval = ApprovalLabels(
  approve: "Approve", deny: "Deny", input: "Input",
  code: CodeLabels(copy: "Copy", copied: "Copied", code: "Code"))

@MainActor @Suite struct PanelTests {
  @Test func aDraggedWidthStaysInRange() {
    func held(_ width: CGFloat, _ room: CGFloat) -> CGFloat {
      SplitPair<EmptyView, EmptyView>.held(width, room: room, least: 280, most: 0.5)
    }
    #expect(held(10, 1000) == 280)
    #expect(held(900, 1000) == 500)
    #expect(held(400, 1000) == 400)
    #expect(held(400, 300) == 280)
  }

  @Test func jsonRowsAreHeld() {
    #expect(JsonRequest.rows(of: "") == 8)
    #expect(JsonRequest.rows(of: String(repeating: "\n", count: 11)) == 12)
    #expect(JsonRequest.rows(of: String(repeating: "\n", count: 1_000_000)) == 24)
  }

  @Test func jsonBoxHoldsEightLines() throws {
    let shot = try Snapshot.draw("panels-json") { JsonRequest(.constant("{}"), label: "JSON") }
    // Two pixels a point, and at least 13 points a line.
    #expect(shot.light.height > 8 * 13 * 2)
  }

  @Test func rowsArriveOneAfterAnotherAndOnce() {
    let arrivals = Arrivals()
    let waits = (0..<14).map { arrivals.wait(for: AnyHashable($0), at: 1) }
    #expect(waits[0] == 0)
    #expect(waits[2] == 0.128)
    #expect(waits[13] == 0.64)
    #expect(arrivals.wait(for: AnyHashable(5), at: 1) == 0)
    #expect(arrivals.wait(for: AnyHashable("new"), at: 9) == 0)
    #expect(arrivals.hasSeen(AnyHashable(3)))
  }

  @Test func drawsCards() throws {
    let views = VStack(alignment: .leading, spacing: 16) {
      ApprovalCard(
        title: "Send the report?", access: .destructive, accessLabel: "Destructive",
        summary: "Sends mail to everyone.", input: "{\"to\": 1}", labels: approval) { _ in }
      ApprovalCard(
        title: long, access: .readOnly, accessLabel: long, summary: long, labels: approval,
        decided: .allow) { _ in }
      AuthChallengeCard(
        title: "Sign in to Linear", detail: "To read your issues", resource: "https://linear.app",
        scopes: ["read", "write", long], method: .authorize, actionLabel: "Authorize")
      AuthChallengeCard(
        title: "Key needed",
        method: .secret(name: "API key", placeholder: "Paste it", note: "It is not kept."),
        actionLabel: "Submit")
      AuthChallengeCard(title: "Done", method: .provided("Provided"), actionLabel: "")
      SignInAsk(continueLabel: "Continue", notNowLabel: "Not now") { _ in }
      SignedInLine("Signed in to Linear")
    }
    #expect(try Snapshot.draw("panels-cards") { views }.hasInk)
    #expect(
      try Snapshot.draw("panels-cards-huge", growth: 2.4, direction: .rightToLeft) { views }.hasInk)
  }

  @Test func drawsStates() throws {
    let shot = try Snapshot.draw("panels-states") {
      VStack(spacing: 24) {
        PaneState(icon: .trace, title: "No trace yet", message: "Send a message.") {
          Button("Go") {}.buttonStyle(TheoremButtonStyle(.primary))
        }
        PaneFailure(title: long, message: long)
        PaneLoading(label: "Loading", since: .now) { "\(Int($0)) s" }
        Disclosure(isExpanded: .constant(true)) { Text("Inside") } header: { Text("Open") }
        Disclosure(isExpanded: .constant(false)) { Text("Hidden") } header: { Text("Closed") }
        ComposerFold(Optional("Reply"), gap: 8) { Text($0) }
        ComposerFold(String?.none) { Text($0) }
        ComposerMorph(cover: Optional(1)) {
          Text("Covered").frame(height: 200)
        } coverView: { Text("Cover \($0)").frame(maxWidth: .infinity).padding().background(.teal) }
      }
    }
    #expect(shot.hasInk)
  }

  @Test func drawsPanels() throws {
    let shot = try Snapshot.draw("panels-side", width: 1000) {
      SidePanel(isOpen: .constant(true), width: .constant(nil), labels: panelLabels) {
        VStack {
          SidePanelToggle(isOpen: .constant(true), labels: panelLabels)
          Text("Content")
        }
      } panel: {
        PaneLayout(isWide: false, label: "A", detailLabel: "B", hasDetail: false) {
          PanePanel(title: "Tokens") { Text(verbatim: long) }.padding(12)
        } detail: { EmptyView() }
      }
      .frame(height: 400)
      RaisedPane { isWide in
        PaneLayout(isWide: isWide, label: "A", detailLabel: "B", hasDetail: true) {
          Text(verbatim: long).padding()
        } detail: {
          PanePanel(title: long) { Text("Detail") }.padding(12)
        }
      }
      .frame(height: 300)
    }
    #expect(shot.hasInk)
  }

  @Test func drawsConsoles() throws {
    let request = RequestCard(title: "Request") {
      SidePanelToggle(isOpen: .constant(false), labels: panelLabels)
    } content: {
      JsonRequest(.constant("{\n  \"text\": \"\(long)\"\n}"), label: "JSON", isInvalid: true)
      RunBar(
        note: "Fix the JSON first", isReady: false, isRunning: true, runLabel: "Run",
        runningLabel: "Running", stopLabel: "Stop", onRun: {}, onStop: {})
    }
    for (name, width) in [("wide", CGFloat(1000)), ("narrow", 390)] {
      let shot = try Snapshot.draw("panels-console-\(name)", width: width) {
        ConsoleFrame(resizeLabel: "Resize") {
          request
        } response: {
          ResponseColumn(label: "Response", isCentered: true) { PaneState(title: "Nothing yet") }
        }
        .frame(height: 620)
      }
      #expect(shot.hasInk)
    }
  }
}
