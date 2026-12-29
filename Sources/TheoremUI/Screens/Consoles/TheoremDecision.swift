import SwiftUI
import Theorem
import TheoremWire

/// A decision: its state as fields or as JSON, a button that decides, and the answers.
///
/// ```swift
/// @State private var decision = DecisionController(connection)
///
/// TheoremDecision(decision)
/// ```
///
/// The app keeps the controller. When the profile records traces, a button opens the trace.
public struct TheoremDecision: View {
  private let decision: DecisionController
  private let defaultState: String
  private let defaultImages: [String: Client.DecisionAsset]
  private let questionText: [String: String]
  private let hasColumns: Bool
  private let isTraceOpen: Binding<Bool>?
  private let onQuestion: ((String) -> Void)?
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - defaultState: the JSON that the state starts with.
  ///   - defaultImages: the images that are there at the start, by the name that the state gives
  ///     them. The person can add more, and they go with each decision.
  ///   - questionText: the text of each question by its id, which shows with its answer. The host
  ///     does not send a question's instructions, so only what is given here shows.
  ///   - hasColumns: puts the request beside what comes back, where both fit.
  ///   - isTraceOpen: whether the trace is open, for an app with a control of its own.
  ///   - onQuestion: opens a question where it is set up. Each answer then has a button for it.
  public init(
    _ decision: DecisionController, defaultState: String = "{}",
    defaultImages: [String: Client.DecisionAsset] = [:], questionText: [String: String] = [:],
    hasColumns: Bool = false, isTraceOpen: Binding<Bool>? = nil,
    onQuestion: ((String) -> Void)? = nil
  ) {
    self.decision = decision
    self.defaultState = defaultState
    self.defaultImages = defaultImages
    self.questionText = questionText
    self.hasColumns = hasColumns
    self.isTraceOpen = isTraceOpen
    self.onQuestion = onQuestion
  }

  public var body: some View {
    Described(iface: decision.state.iface, failure: decision.state.describeFailure) { iface in
      DecisionConsole(
        decision: decision, iface: iface, defaultState: defaultState, defaultImages: defaultImages,
        questionText: questionText, hasColumns: hasColumns, onQuestion: onQuestion
      )
      .id(ObjectIdentifier(decision))
      .theoremTrace(
        [decision.traces], isRecorded: iface.observability?.record == true, isOpen: isTraceOpen,
        hasRow: true)
    }
    .background(theme.colors.body)
    .theoremSurface(toolMedia: .all)
    .task(id: ObjectIdentifier(decision)) { decision.follow() }
  }
}

private struct DecisionConsole: View {
  let decision: DecisionController
  let iface: Client.DecisionInterface
  let questionText: [String: String]
  let hasColumns: Bool
  let onQuestion: ((String) -> Void)?
  @State private var text: String
  @State private var form: RequestForm
  @State private var images: [String: Client.DecisionAsset]
  @State private var input: JSONObject
  // Later edits do not draw the answers again.
  @State private var asked: TheoremDecisionAnswers.Asked?

  init(
    decision: DecisionController, iface: Client.DecisionInterface, defaultState: String,
    defaultImages: [String: Client.DecisionAsset], questionText: [String: String],
    hasColumns: Bool, onQuestion: ((String) -> Void)?
  ) {
    self.decision = decision
    self.iface = iface
    self.questionText = questionText
    self.hasColumns = hasColumns
    self.onQuestion = onQuestion
    _text = State(initialValue: defaultState)
    _form = State(initialValue: JSONValue(json: defaultState) == nil ? .json : .fields)
    _images = State(initialValue: defaultImages)
    _input = State(
      initialValue: iface.build?.input.map { schema in
        shared([:]) { try Client.sampleFromSchema(schema) }
      } ?? [:])
  }

  var body: some View {
    let check = StateCheck(text, most: iface.maxStateBytes)
    let missing = missing
    ConsolePage(
      requestLabel: words(.decisionState), hasResponse: hasResponse, hasColumns: hasColumns,
      request: { request(check, missing: missing) }, response: { response })
  }

  private var isDeciding: Bool { decision.state.status == .deciding }
  private var hasResponse: Bool {
    decision.state.failure != nil || decision.state.result != nil || isDeciding
  }

  private var missing: [String] {
    guard let schema = iface.build?.input else { return [] }
    return shared([]) { try Client.missingFields(schema, value: .object(input)) }
  }

  @ViewBuilder private func request(_ check: StateCheck, missing: [String]) -> some View {
    let fields = form == .fields ? check.state : nil
    let isReady = check.isReady && missing.isEmpty
    let label = words(.decisionState)
    RequestCard(title: label) {
      RequestFormPicker(
        Binding {
          fields == nil ? .json : .fields
        } set: {
          form = $0
        },
        hasFields: check.state != nil, label: words(.decisionShape),
        fieldsLabel: words(.decisionFields), jsonLabel: words(.dataJson))
    } content: {
      if let schema = iface.build?.input {
        SchemaFields(schema: schema, value: input) { input = $0 }
      }
      if let fields {
        StateFields(
          value: fields, label: label,
          images: StateImages(images: images) { images[$0] = $1 }
        ) { text = pretty($0) }
      } else {
        JsonRequest($text, label: label, isInvalid: !check.isReady)
      }
      if takesImages, let named = shared(nil, { try Client.stateFields(fields) }) {
        ImageDrop(
          label: words(.decisionAddImage), hint: words(.decisionAddImageHint), hasMany: true
        ) { read in add(read, to: named) }
      }
      RunBar(
        note: missing.isEmpty
          ? check.note
          : words(.hostMissing, ["fields": .string(missing.joined(separator: ", "))]),
        isReady: isReady, isRunning: isDeciding, runLabel: words(.decisionDecide),
        runningLabel: words(.decisionDeciding), stopLabel: words(.decisionStop),
        onRun: { if isReady, let state = check.state { decide(state) } },
        onStop: { decision.cancel() })
    }
  }

  private var takesImages: Bool {
    !images.isEmpty || iface.questions.contains { $0.type == .box }
  }

  private func add(
    _ read: [(file: ClientFile, image: Client.DecisionAsset)], to named: JSONObject
  ) {
    // why: Reading takes time, and the state may have changed since.
    let state = JSONValue(json: text)?.object ?? named
    guard
      let next = try? Client.droppedImages(
        read.map { .init(file: $0.file, image: $0.image) },
        held: .init(images: images, host: iface.images, state: state))
    else { return }
    images = next.images
    text = pretty(.object(next.state))
  }

  private func decide(_ state: JSONValue) {
    let sent = shared([:]) { try Client.namedImages(images, state: state) }
    asked = .init(images: (iface.images ?? [:]).merging(sent) { $1 }, state: state)
    let built: JSONValue? = iface.build?.input == nil ? nil : .object(input)
    Task { await decision.decide(state, assets: sent.isEmpty ? nil : sent, input: built) }
  }

  @ViewBuilder private var response: some View {
    let state = decision.state
    let isWaiting = isDeciding && state.result == nil
    ResponseColumn(
      label: words(.decisionAnswers), isCentered: isWaiting && state.failure == nil
    ) {
      if let failure = state.failure { FailureBanner(title: failure.error) }
      if isWaiting {
        ClockedLoading(label: words(.decisionDeciding), startedAt: state.startedAt)
      }
      if let result = state.result {
        TheoremDecisionAnswers(
          iface: asking(result.questions), result: result, elapsedMs: state.elapsedMs,
          isStale: isDeciding, asked: asked, questionText: questionText, onQuestion: onQuestion)
      }
    }
  }

  private func asking(_ questions: [Client.DecisionQuestionView]?) -> Client.DecisionInterface {
    var asked = iface
    if let questions { asked.questions = questions }
    return asked
  }
}

/// JSON on several lines, for a person to read and edit.
@MainActor func pretty(_ value: JSONValue) -> String { shared("") { try Client.json(value) } }

/// The text of a state as what a decision sends, measured as the host measures it.
@MainActor private struct StateCheck {
  let state: JSONValue?
  let isReady: Bool
  let note: String?

  init(_ text: String, most: Double?) {
    state = JSONValue(json: text)
    guard let state else {
      isReady = false
      note = words(.decisionInvalidJson)
      return
    }
    guard state != .null else {
      isReady = false
      note = words(.decisionNullState)
      return
    }
    guard let most else {
      isReady = true
      note = nil
      return
    }
    let size = Double(state.byteCount)
    let limit = JSONValue.string(Formats.bytes(most))
    isReady = size <= most
    note =
      isReady
      ? words(.decisionStateSize, ["size": .string(Formats.bytes(size)), "limit": limit])
      : words(.decisionTooLarge, ["limit": limit])
  }
}
