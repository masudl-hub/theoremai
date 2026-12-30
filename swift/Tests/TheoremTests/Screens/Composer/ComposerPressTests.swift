import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

/// A composer over values that change as a chat's do, and what it was asked to do, in order.
@MainActor @Observable private final class Desk {
  var content: ComposerContent
  @ObservationIgnored let canMove: Bool
  @ObservationIgnored var asked: [String] = []

  init(
    voice: Bool = false, canMove: Bool = true, _ change: (inout ComposerContent) -> Void = { _ in }
  ) throws {
    self.canMove = canMove
    let text = try #require(try ScenarioFiles.interfaces()[voice ? "voice" : "text"])
    let profile = try JSONDecoder().decode(
      Wire.ProfileInterfaceText.self, from: try JSONEncoder().encode(text))
    content = ComposerContent(profile: profile)
    change(&content)
  }

  var actions: ComposerActions {
    var actions = ComposerActions(
      draft: { [self] in content.draft = $0 },
      submit: { [self] in asked.append("submit") },
      stop: { [self] in asked.append("stop") })
    actions.files = { [self] in content.files = $0 }
    actions.voice = { [self] in content.voice = $0 }
    actions.editMessage = { [self] in asked.append("edit \($0)") }
    actions.sendMessage = { [self] in asked.append("send \($0.id)") }
    actions.removeMessage = { [self] in asked.append("remove \($0)") }
    if canMove {
      actions.moveMessage = { [self] in asked.append("move \($0) \($1 ? "up" : "down")") }
    }
    actions.answer = { [self] _ in
      asked.append("answer")
      return []
    }
    return actions
  }
}

private struct DeskView: View {
  let desk: Desk
  var body: some View { ChatComposerBar(desk.content, actions: desk.actions) }
}

/// A microphone that opens nothing.
@MainActor private final class QuietRecorder: VoiceRecording {
  var starts = 0
  let level = 0.4
  var onInterrupted: (() -> Void)?
  func start(_ format: VoiceFormat) async throws { starts += 1 }
  func finish() async throws -> Data { Data("sound".utf8) }
  func cancel() {}
}

/// What a press on each control of the composer does, found by the words VoiceOver reads.
@MainActor @Suite struct ComposerPressTests {
  private func waiting(_ id: String, saved: Bool = false) -> Client.ComposerPendingMessage {
    .init(
      id: id, kind: .queue, draft: .init(text: "Message \(id)"), createdAt: 1, updatedAt: 1,
      saved: saved ? .init(landsAs: [id]) : nil)
  }

  private func card(_ questions: [Client.AskQuestion], mayPass: Bool) -> Client.AskAsked {
    .init(
      callId: "c1", card: .init(title: "Your plant", questions: questions),
      allows: .init(agentDecides: mayPass, somethingElse: mayPass, skip: mayPass))
  }

  private let scale = Client.AskQuestion.scale(
    .init(id: "sure", label: "How sure are you?", minLabel: "Not at all", maxLabel: "Completely"))
  private let number = Client.AskQuestion.number(
    .init(id: "age", label: "How old is it?", min: 0, max: 30, step: 0.5, placeholder: 3))

  @Test func theButtonSendsThenStops() async throws {
    let desk = try Desk { $0.draft = ComposerDraft("Hi") }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    try screen.press(words(.astryxChatSendButtonSend))
    #expect(desk.asked == ["submit"])
    desk.content.draft = ComposerDraft()
    desk.content.phase = .streaming
    try await screen.waits(for: words(.astryxChatSendButtonStop))
    try screen.press(words(.astryxChatSendButtonStop))
    #expect(desk.asked == ["submit", "stop"])
  }

  @Test func anEmptyMessageIsNotSent() throws {
    let desk = try Desk()
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    #expect(screen.has(words(.astryxChatSendButtonSend)))
    #expect(!screen.isEnabled(words(.astryxChatSendButtonSend)))
  }

  @Test func aWaitingMessageDoesWhatItsButtonsSay() throws {
    let desk = try Desk { $0.messages = [waiting("1")] }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    try screen.press(words(.composerPendingEdit))
    try screen.press(words(.composerPendingRemove))
    #expect(desk.asked == ["edit 1", "remove 1"])
    // No action is given for this one, so it has no button.
    #expect(!screen.has(words(.composerPendingQueueAction)))
  }

  @Test func waitingMessagesChangePlaces() throws {
    let desk = try Desk { $0.messages = [waiting("1"), waiting("2")] }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    try screen.press(words(.composerPendingMoveUp))
    try screen.press(words(.composerPendingMoveDown))
    #expect(desk.asked == ["move 2 up", "move 1 down"])
  }

  @Test func messagesThatCannotMoveHaveNoButtonsForIt() throws {
    let desk = try Desk(canMove: false) { $0.messages = [waiting("1"), waiting("2")] }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    #expect(screen.has(words(.composerPendingEdit)))
    #expect(!screen.has(words(.composerPendingMoveUp)))
    #expect(!screen.has(words(.composerPendingMoveDown)))
  }

  @Test func aMessageTheHostHasCannotBeChanged() throws {
    let desk = try Desk { $0.messages = [waiting("1", saved: true)] }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    #expect(screen.said.contains { $0.contains("Message 1") })
    #expect(!screen.has(words(.composerPendingEdit)))
  }

  @Test func aFileIsTakenOut() throws {
    let desk = try Desk {
      $0.files = ["leaf.png", "root.png"].map {
        ClientFile(data: Data(count: 900), name: $0, type: "image/png")
      }
    }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    try screen.press(words(.astryxThumbnailRemove, ["label": .string("leaf.png")]))
    #expect(desk.content.files.map(\.name) == ["root.png"])
  }

  @Test func aVoiceNoteIsRecordedAndStopped() async throws {
    let recorder = QuietRecorder()
    let desk = try Desk(voice: true)
    let screen = Screen { DeskView(desk: desk).environment(\.voiceRecorder) { recorder } }
    defer { screen.close() }
    try screen.press(words(.composerRecord))
    try await screen.waits(for: words(.composerStopRecording))
    #expect(recorder.starts == 1)
    try screen.press(words(.composerStopRecording))
    try await until("the note to wait") { desk.content.voice.count == 1 }
  }

  @Test func aProfileWithoutVoiceHasNoMicrophone() throws {
    let desk = try Desk()
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    #expect(!screen.has(words(.composerRecord)))
  }

  @Test func questionsAreAnsweredOneByOne() async throws {
    var sent: [Client.AskSend] = []
    let screen = Screen {
      AskComposer(card([scale, number], mayPass: false)) {
        sent.append($0)
        return []
      }
    }
    defer { screen.close() }
    #expect(!screen.has(words(.askSkip)) && !screen.has(words(.askAgentDecides)))
    try screen.press("4")
    try await until("an answer opens the next") { screen.isEnabled(words(.askNext)) }
    try screen.press(words(.askNext))
    try await screen.waits(for: words(.askMore))
    try screen.press(words(.askMore))
    try await until("the last answer to stand") { screen.isEnabled(words(.askSubmit)) }
    try screen.press(words(.askSubmit))
    try await until("the answers to go") { sent.count == 1 }
    let answers = "\(try #require(sent.first).response)"
    #expect(answers.contains("4") && answers.contains("3.5"))
  }

  @Test func questionsStandInTheComposersPlace() async throws {
    let desk = try Desk { $0.asked = card([scale], mayPass: true) }
    let screen = Screen { DeskView(desk: desk) }
    defer { screen.close() }
    #expect(!screen.has(words(.astryxChatSendButtonSend)))
    // The first press leaves the question to the model, and the second sends the card.
    try screen.press(words(.askAgentDecides))
    try await screen.waits(for: words(.askSubmit))
    #expect(desk.asked.isEmpty)
    try screen.press(words(.askSubmit))
    try await until("the answer to go") { desk.asked == ["answer"] }
  }

  @Test func theCallsBarSendsWhatIsTyped() throws {
    var sent: [String] = []
    func bar(isDisabled: Bool) -> Screen {
      Screen {
        LiveComposerBar(text: .constant("Look"), handle: "botanist", isDisabled: isDisabled) {
          sent.append($0)
        }
      }
    }
    let open = bar(isDisabled: false)
    defer { open.close() }
    try open.press(words(.astryxChatSendButtonSend))
    #expect(sent == ["Look"])
    let shut = bar(isDisabled: true)
    defer { shut.close() }
    #expect(!shut.isEnabled(words(.astryxChatSendButtonSend)))
  }
}
