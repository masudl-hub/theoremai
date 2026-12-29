import Foundation
import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor @Suite struct WorkingPillTests {
  private let start = Date(timeIntervalSince1970: 1_000)

  private func content(
    thinking: Bool = false, tools: [Client.RunningTool] = [], since: Date? = nil
  ) throws -> ComposerContent {
    let text = try #require(try ScenarioFiles.interfaces()["text"])
    let profile = try JSONDecoder().decode(
      Wire.ProfileInterfaceText.self, from: try JSONEncoder().encode(text))
    var content = ComposerContent(profile: profile)
    content.phase = .streaming
    content.isThinking = thinking
    content.runningTools = tools
    content.workingSince = since
    return content
  }

  private func said(_ content: ComposerContent, after seconds: Double = 5) -> ComposerWorking {
    ComposerWorking(
      ComposerActivity(content, labelCase: nil), since: content.workingSince,
      at: start.addingTimeInterval(seconds))
  }

  private let tools = [
    Client.RunningTool(callId: "a", label: "Reading the bed", tool: "read_bed"),
    Client.RunningTool(
      callId: "b", label: "Water bed", tool: "water_bed", unlabelledTool: "water_bed"),
  ]

  @Test func itSaysWhatTheReplyDoes() throws {
    let thinking = said(try content(thinking: true, since: start))
    #expect(thinking.text == "Thinking for 5s")
    #expect(thinking.doing == .thinking)
    #expect(thinking.elapsed == 5)
    #expect(thinking.duration == "5s")

    let other = said(try content(since: start))
    #expect(other.text == "Working for 5s")
    #expect(other.doing == .other)
  }

  @Test func aToolThatRunsComesBeforeTheThinking() throws {
    let working = said(try content(thinking: true, tools: tools, since: start))
    #expect(working.doing == .tool)
    #expect(working.text == "Working for 5s")
    #expect(working.tools.map(\.id) == ["a", "b"])
    #expect(working.tools.map(\.name) == ["read_bed", "water_bed"])
    #expect(working.tools.first?.label == "Reading the bed")
  }

  @Test func itSaysNoTimeUntilTheStartIsKnown() throws {
    let thinking = said(try content(thinking: true))
    #expect(thinking.text == "Thinking")
    #expect(thinking.elapsed == nil)
    #expect(thinking.duration == nil)
    #expect(said(try content()).text == "Working")
    #expect(said(try content(tools: tools)).text == "Working")
  }

  @Test func aStartAheadOfTheClockCountsFromZero() throws {
    #expect(said(try content(since: start), after: -3).elapsed == 0)
  }

  @Test func eachThingItSaysStaysForASecond() throws {
    let thinking = ComposerActivity(try content(thinking: true), labelCase: nil)
    let tool = ComposerActivity(try content(tools: tools), labelCase: nil)
    var held = HeldActivity(thinking, at: start)
    let soon = start.addingTimeInterval(0.25)
    #expect(held.says(tool) == thinking)
    #expect(held.wait(for: tool, at: soon) == 0.75)

    let later = start.addingTimeInterval(1)
    #expect(held.wait(for: tool, at: later) == 0)
    held.say(tool, at: later)
    #expect(held.says(tool) == tool)
    #expect(held.says(thinking) == tool)
    #expect(held.wait(for: thinking, at: later) == 1)
  }

  @Test func anotherToolIsSaidAtOnceAndKeepsTheTime() throws {
    let first = ComposerActivity(try content(tools: [tools[0]]), labelCase: nil)
    let both = ComposerActivity(try content(tools: tools), labelCase: nil)
    let other = ComposerActivity(try content(), labelCase: nil)
    var held = HeldActivity(first, at: start)
    let soon = start.addingTimeInterval(0.5)
    #expect(held.says(both) == both)
    #expect(held.wait(for: both, at: soon) == 0)
    held.say(both, at: soon)
    #expect(held.says(other) == both)
    #expect(held.wait(for: other, at: soon) == 0.5)
  }
}
