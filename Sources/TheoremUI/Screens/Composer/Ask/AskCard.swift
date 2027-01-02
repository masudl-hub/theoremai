import SwiftUI
import Theorem
import TheoremWire

/// What a question's field is given.
@MainActor public struct AskField {
  public let question: Client.AskQuestion
  /// The answer so far. Nil too while it is only words of the person's own.
  public let answer: Client.AskAnswer?
  /// Whether the person tried to go on with an answer that does not fit.
  public let isInvalid: Bool
  /// Every file picked on the card. An upload's answer names them by their place here.
  public let files: [ClientFile]
  /// The photo and video types that the message can carry. With none, nothing can be added.
  public let accept: [String]
  /// Gives the question its answer. Nil takes it away.
  public let give: (Client.AskAnswer?) -> Void
  /// Keeps files for the question, in a slot when it has slots, and names them in its answer.
  public let upload: (_ files: [ClientFile], _ slot: String?) -> Void
  /// Does what the card's main button does.
  public let goOn: () -> Void
}

/// What a part of the card is given: where the card stands, and how to move it.
@MainActor public struct AskSlot {
  public let asked: Client.AskAsked
  public let question: Client.AskQuestion
  /// The question on screen, counted from 0.
  public let step: Int
  public let count: Int
  /// What the main button does now.
  public let action: Client.AskDraftAction
  /// The person's own words for the question.
  public let ownWords: String
  public let write: (String) -> Void
  /// Skips the card. Nil when it cannot be skipped.
  public let skip: (() -> Void)?
  /// Nil on the first question.
  public let back: (() -> Void)?
  public let primary: () -> Void
  /// The part as Theorem draws it.
  public let standard: AnyView
}

/// The parts of the card of questions that an app draws itself. One left out is Theorem's.
@MainActor public struct AskSlots {
  public typealias Slot = @MainActor (AskSlot) -> AnyView
  public var heading: Slot?
  public var progress: Slot?
  public var skip: Slot?
  public var somethingElse: Slot?
  public var back: Slot?
  public var primary: Slot?
  /// Fields by the kind of question.
  public var fields: [AskQuestionKind: @MainActor (AskField) -> AnyView] = [:]
  /// Whether "Something else" stands over its field, and not only in it.
  public var showsSomethingElseLabel = false

  public init() {}
}

/// A card of questions on its own, for an app that asks outside a chat's composer.
///
/// `TheoremChatComposer` turns into this card when the chat asks something.
public struct AskComposer: View {
  private let asked: Client.AskAsked
  private let accept: [String]
  private let slots: AskSlots
  private let draft: Client.AskDraft?
  private let onDraftChange: ((Client.AskDraft) -> Void)?
  private let onAnswer: (Client.AskSend) async -> [Client.AskIssue]
  @State private var model: AskModel
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - accept: The photo and video types that an upload takes.
  ///   - draft: The answers to open on, such as those kept from before.
  ///   - onDraftChange: Told of each change, to keep it.
  ///   - onAnswer: Sends the answers, or that the person skipped. It gives back what is wrong.
  public init(
    _ asked: Client.AskAsked, accept: [String] = [], slots: AskSlots = AskSlots(),
    draft: Client.AskDraft? = nil, onDraftChange: ((Client.AskDraft) -> Void)? = nil,
    onAnswer: @escaping (Client.AskSend) async -> [Client.AskIssue]
  ) {
    self.asked = asked
    self.accept = accept
    self.slots = slots
    self.draft = draft
    self.onDraftChange = onDraftChange
    self.onAnswer = onAnswer
    _model = State(initialValue: AskModel(asked, draft: draft))
  }

  public var body: some View {
    let _ = update()
    VStack(spacing: theme.space(2)) {
      AskCardFace(card: model, slots: slots) { EmptyView() }
        .id(model.draft.step)
        .background {
          RoundedRectangle(cornerRadius: theme.radius.chat, style: .circular).fill(
            theme.colors.popover
          )
          .themeShadow(theme.shadows.low)
        }
      if let status = model.status {
        ComposerStatusRow(status: status, dismiss: nil, layout: .stacked, draw: nil)
      }
    }
    .onChange(of: asked.callId) { model = AskModel(asked, draft: draft) }
  }

  private func update() {
    guard model.asked.callId == asked.callId else { return }
    model.asked = asked
    model.accept = accept
    model.onChange = onDraftChange
    model.onAnswer = onAnswer
  }
}

/// The question on screen and the buttons round it. Its owner gives it a new identity each step.
struct AskCardFace<Beside: View>: View {
  let card: AskModel
  let slots: AskSlots
  /// Stands beside the main button.
  @ViewBuilder let beside: Beside
  @FocusState private var takesDigits: Bool
  @AccessibilityFocusState private var isRead: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let question = card.question
    VStack(alignment: .leading, spacing: theme.space(4)) {
      HStack(alignment: .top, spacing: theme.space(2)) {
        part(slots.heading) { AskHeading(question: question) }
          .frame(maxWidth: .infinity, alignment: .leading)
          .whenLive { $0.accessibilityFocused($isRead) }
        part(slots.progress) { AskProgress(step: card.draft.step, count: card.count) }
        if let skip = card.skip {
          part(slots.skip) { IconButton(.close, label: words(.askSkip), size: 14, action: skip) }
            .padding(.top, -2)
        }
      }
      VStack(alignment: .leading, spacing: theme.space(1)) {
        AskFieldFace(field: field(question), own: slots.fields[question.kind])
        if card.takesOwnWords {
          part(slots.somethingElse) {
            AskSomethingElse(
              text: card.ownWords, showsLabel: slots.showsSomethingElseLabel,
              onChange: card.write, onSubmit: card.primary)
          }
          .padding(.leading, inset(question))
        }
      }
      HStack(spacing: theme.space(2)) {
        if let back = card.back {
          part(slots.back) {
            Button(words(.askBack), action: back).buttonStyle(TheoremButtonStyle(.ghost))
          }
        }
        Spacer(minLength: 0)
        beside
        part(slots.primary) {
          Button(primaryLabel, action: card.primary)
            .buttonStyle(TheoremButtonStyle(.primary, isLoading: card.isSending))
        }
      }
    }
    .padding(theme.space(4))
    .frame(maxWidth: .infinity, alignment: .leading)
    // Digits pick a choice while no field has the keyboard.
    .focusable(isSelect)
    .focused($takesDigits)
    .focusEffectDisabled()
    .onKeyPress(characters: .decimalDigits, phases: .down, action: pick)
    .onAppear {
      takesDigits = isSelect
      isRead = true
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel(card.asked.card.title)
  }

  private var isSelect: Bool { card.question.kind == .select }

  private func field(_ question: Client.AskQuestion) -> AskField {
    AskField(
      question: question, answer: card.answer.flatMap { $0.isOwnWords ? nil : $0 },
      isInvalid: card.isInvalid, files: card.draft.files, accept: card.accept, give: card.give,
      upload: card.upload, goOn: card.primary)
  }

  private func pick(_ press: SwiftUI.KeyPress) -> SwiftUI.KeyPress.Result {
    guard case .select(let question) = card.question, press.modifiers.isEmpty,
      let place = Int(press.characters), (1...9).contains(place), place <= question.options.count
    else { return .ignored }
    SelectField.toggle(question.options[place - 1].id, of: question, in: field(card.question))
    return .handled
  }

  private var primaryLabel: String {
    shared(words(.askSubmit)) {
      try Client.askPrimaryLabel(card.action, submitLabel: card.asked.card.submitLabel)
    }
  }

  /// Where the words of the rows over it start.
  private func inset(_ question: Client.AskQuestion) -> CGFloat {
    switch question {
    case .select(let one): one.multiple == true ? theme.space(2) : theme.space(10)
    case .date, .ranking: theme.space(2)
    case .textarea, .scale, .number, .allocation, .constraintList, .mediaUpload, .unknown: 0
    }
  }

  @ViewBuilder private func part(
    _ slot: AskSlots.Slot?, @ViewBuilder _ standard: () -> some View
  ) -> some View {
    if let slot {
      slot(
        AskSlot(
          asked: card.asked, question: card.question, step: card.draft.step, count: card.count,
          action: card.action, ownWords: card.ownWords, write: card.write, skip: card.skip,
          back: card.back, primary: card.primary, standard: AnyView(standard())))
    } else {
      standard()
    }
  }
}

private struct AskHeading: View {
  let question: Client.AskQuestion
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(verbatim: question.heading)
        .typeStyle(theme.type.label)
        .foregroundStyle(theme.colors.text)
        .accessibilityAddTraits(.isHeader)
      if let detail = question.detail {
        Text(verbatim: detail)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
  }
}

private struct AskProgress: View {
  let step: Int
  let count: Int
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if count > 1 {
      Text(
        verbatim: words(
          .askProgress, ["step": .int(step + 1), "count": .int(count)])
      )
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(theme.colors.textSecondary)
      .fixedSize()
      .frame(minHeight: 24)
    }
  }
}

private struct AskSomethingElse: View {
  let text: String
  let showsLabel: Bool
  let onChange: (String) -> Void
  let onSubmit: () -> Void
  @State private var typed: String?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let label = words(.askSomethingElse)
    VStack(alignment: .leading, spacing: theme.space(1)) {
      if showsLabel {
        Text(verbatim: label)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .accessibilityHidden(true)
      }
      LineField(
        text: Binding(
          get: { typed ?? text },
          set: {
            typed = $0
            onChange($0)
          }), placeholder: words(.askSomethingElsePlaceholder), label: label, onSubmit: onSubmit)
    }
    // Another answer can take the person's words away, as the model's choice does.
    .onChange(of: text) { _, text in if text.isEmpty { typed = nil } }
  }
}

/// A field of one line. Return goes on.
struct LineField: View {
  @Binding var text: String
  let placeholder: String
  let label: String
  let onSubmit: () -> Void
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  var body: some View {
    Group {
      if isStill {
        Text(verbatim: text.isEmpty ? placeholder : text)
          .foregroundStyle(text.isEmpty ? theme.colors.textSecondary : theme.colors.text)
          .frame(maxWidth: .infinity, alignment: .leading)
      } else {
        TextField(
          label, text: $text,
          prompt: Text(verbatim: placeholder).foregroundStyle(theme.colors.textSecondary)
        )
        .textFieldStyle(.plain)
        .foregroundStyle(theme.colors.text)
        .onSubmit(onSubmit)
      }
    }
    .typeStyle(theme.type.body)
    .lineLimit(1)
    .padding(.horizontal, theme.space(2))
    .padding(.vertical, theme.space(1.5))
    .background(theme.colors.neutral, in: RoundedRectangle(cornerRadius: 8, style: .circular))
  }
}

extension Client.AskAnswer {
  /// Whether it is only the person's own words, with nothing picked.
  var isOwnWords: Bool {
    switch self {
    case .number(let one), .scale(let one): one.mode == .somethingElse
    case .select(let one), .ranking(let one): one.mode == .somethingElse
    case .date(let one): one.mode == .somethingElse
    case .allocation(let one): one.mode == .somethingElse
    case .constraintList(let one): one.mode == .somethingElse
    case .textarea, .mediaUpload, .unknown: false
    }
  }
}
