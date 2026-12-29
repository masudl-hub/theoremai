import SwiftUI
import Theorem
import TheoremWire

/// A kind of question that a card can ask.
public typealias AskQuestionKind = Client.AskTakesSomethingElseKind

/// The person's way through a card of questions: their answers, the question on screen, and which
/// answers did not fit when they tried to go on.
@MainActor @Observable final class AskModel {
  /// The view gives it anew each time it is drawn, so nothing watches it.
  @ObservationIgnored var asked: Client.AskAsked
  /// The photo and video types that the profile takes.
  @ObservationIgnored var accept: [String] = [] {
    didSet {
      accept = accept.filter { one in shared(false) { try Client.askUploadTakes(one) } }
    }
  }
  /// Sends the answers, and gives back what is wrong with them.
  @ObservationIgnored var onAnswer: (Client.AskSend) async -> [Client.AskIssue] = { _ in [] }
  @ObservationIgnored var onChange: ((Client.AskDraft) -> Void)?
  private(set) var draft: Client.AskDraft
  private(set) var invalid: Set<String> = []
  private(set) var isSending = false

  init(_ asked: Client.AskAsked, draft: Client.AskDraft? = nil) {
    self.asked = asked
    self.draft =
      draft
      ?? shared(Client.AskDraft(step: 0, answers: [:], files: [])) { try Client.askDraftStart() }
  }

  // MARK: Where the card stands

  var question: Client.AskQuestion {
    shared(.unknown(.null)) { try Client.askDraftQuestion(asked, draft: draft) }
  }
  var count: Int { asked.card.questions.count }
  var answer: Client.AskAnswer? { draft.answers[question.questionId] }
  var action: Client.AskDraftAction {
    shared(.submit) { try Client.askDraftAction(asked, draft: draft) }
  }
  var isInvalid: Bool { invalid.contains(question.questionId) }
  var ownWords: String { shared("") { try Client.askOwnWords(answer) } }
  var takesOwnWords: Bool {
    asked.allows.somethingElse
      && shared(false) { try Client.askTakesSomethingElse(question.kind) }
  }
  /// An answer that does not fit shows why in its field, so only a missing one is said here.
  var status: ComposerStatus? {
    isInvalid && answer == nil ? ComposerStatus(.error, words(.askInvalid)) : nil
  }

  // MARK: What the person does

  private func change(_ next: Client.AskDraft) {
    draft = next
    onChange?(next)
  }

  /// Gives the question its answer, with the words the person added kept. Nil takes it away.
  func give(_ answer: Client.AskAnswer?) { settle(answer, words: ownWords) }

  func write(_ words: String) { settle(answer, words: words) }

  private func settle(_ answer: Client.AskAnswer?, words: String) {
    let question = question
    let next = shared(answer) {
      try Client.askWithOwnWords(question, answer: answer, text: words)
    }
    invalid.remove(question.questionId)
    change(
      shared(draft) {
        guard let next else {
          return try Client.askDraftClear(draft, questionId: question.questionId)
        }
        return try Client.askDraftAnswer(draft, answer: next)
      })
  }

  func upload(_ files: [ClientFile], to slot: String?) {
    guard case .mediaUpload(let question) = question, !files.isEmpty else { return }
    invalid.remove(question.id)
    change(
      shared(draft) {
        try Client.askDraftUpload(
          draft,
          question: Client.AskDraftUploadQuestion(
            id: question.id, label: question.label, description: question.description,
            min: Double(question.min), max: Double(question.max), slots: question.slots),
          files: files, slotId: slot)
      })
  }

  private func go(to step: Int) {
    change(shared(draft) { try Client.askDraftGo(asked, draft: draft, step: Double(step)) })
  }

  var back: (() -> Void)? {
    draft.step == 0 ? nil : { [weak self] in self.map { $0.go(to: $0.draft.step - 1) } }
  }

  var skip: (() -> Void)? {
    guard asked.allows.skip else { return nil }
    return { [weak self] in
      guard let self, let sent = shared(nil, { try Client.askSkipped(self.asked) }) else { return }
      self.send(sent)
    }
  }

  /// Goes on, leaves the question to the model, or sends the card.
  func primary() {
    switch action {
    case .agentDecides:
      change(shared(draft) { try Client.askDraftDecide(asked, draft: draft) })
    case .next:
      let id = question.questionId
      let wrong = shared([]) { try Client.askDraftIssues(asked, draft: draft, questionId: id) }
      guard wrong.isEmpty else {
        invalid = [id]
        return
      }
      go(to: draft.step + 1)
    case .submit, .unknown:
      let wrong = shared([]) { try Client.askDraftIssues(asked, draft: draft) }
      if show(wrong) { return }
      guard let sent = shared(nil, { try Client.askDraftSend(asked, draft: draft) }) else { return }
      send(sent)
    }
  }

  private func send(_ sent: Client.AskSend) {
    guard !isSending else { return }
    isSending = true
    Task {
      show(await onAnswer(sent))
      isSending = false
    }
  }

  /// Goes to the first question whose answer is wrong. False when none is.
  @discardableResult private func show(_ issues: [Client.AskIssue]) -> Bool {
    let ids = Set(issues.compactMap(\.questionId))
    guard let first = asked.card.questions.firstIndex(where: { ids.contains($0.questionId) }) else {
      return false
    }
    go(to: first)
    invalid = ids
    return true
  }
}

extension Client.AskQuestion {
  private var head: (id: String, label: String, detail: String?, kind: AskQuestionKind) {
    switch self {
    case .textarea(let one): (one.id, one.label, one.description, .textarea)
    case .scale(let one): (one.id, one.label, one.description, .scale)
    case .number(let one): (one.id, one.label, one.description, .number)
    case .date(let one): (one.id, one.label, one.description, .date)
    case .select(let one): (one.id, one.label, one.description, .select)
    case .ranking(let one): (one.id, one.label, one.description, .ranking)
    case .allocation(let one): (one.id, one.label, one.description, .allocation)
    case .constraintList(let one): (one.id, one.label, one.description, .constraintList)
    case .mediaUpload(let one): (one.id, one.label, one.description, .mediaUpload)
    case .unknown: ("", "", nil, .unknown(""))
    }
  }
  var questionId: String { head.id }
  var heading: String { head.label }
  var detail: String? { head.detail }
  var kind: AskQuestionKind { head.kind }
}
