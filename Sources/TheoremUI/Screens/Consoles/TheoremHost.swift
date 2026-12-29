import GameController
import SwiftUI
import Theorem
import TheoremWire

/// A host's tools, each run by a person and not by a model: the request as fields or as JSON, a
/// button that runs it, and what came back.
///
/// ```swift
/// @State private var host = HostController(connection)
///
/// TheoremHost(host)
/// ```
///
/// The app keeps the controller. When the host records traces, a button opens the trace.
public struct TheoremHost: View {
  private let host: HostController
  private let media: ToolMediaAddresses?
  private let hasColumns: Bool
  private let isTraceOpen: Binding<Bool>?
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - media: gives the address of a file that a tool returned as a reference. Without it the
  ///     reference shows as a named file.
  ///   - hasColumns: puts the request beside what comes back, where both fit.
  ///   - isTraceOpen: whether the trace is open, for an app with a control of its own.
  public init(
    _ host: HostController, media: ToolMediaAddresses? = nil, hasColumns: Bool = false,
    isTraceOpen: Binding<Bool>? = nil
  ) {
    self.host = host
    self.media = media
    self.hasColumns = hasColumns
    self.isTraceOpen = isTraceOpen
  }

  public var body: some View {
    Described(iface: host.state.iface, failure: host.state.describeFailure) { iface in
      HostConsoleView(host: host, iface: iface, hasColumns: hasColumns)
        .id(ObjectIdentifier(host))
        .theoremTrace(
          [host.traces], isRecorded: iface.observability?.record == true, isOpen: isTraceOpen,
          hasRow: true)
    }
    .background(theme.colors.body)
    .theoremSurface(toolMedia: .all, media: media)
    .task(id: ObjectIdentifier(host)) { host.follow() }
  }
}

/// How many earlier calls are listed.
private let mostEarlier = 8

private struct HostConsoleView: View {
  let host: HostController
  let iface: Client.HostInterface
  let hasColumns: Bool
  @State private var picked: String?
  @State private var drafts: [String: String] = [:]
  @State private var shownId: String?
  @State private var form = RequestForm.fields

  init(host: HostController, iface: Client.HostInterface, hasColumns: Bool) {
    self.host = host
    self.iface = iface
    self.hasColumns = hasColumns
    _picked = State(initialValue: iface.tools.first?.name)
  }

  var body: some View {
    let desk = desk
    let calls = Dictionary(host.state.calls.map { ($0.id, $0) }) { first, _ in first }
    let shown = desk?.shown.flatMap { calls[$0.id] }
    let earlier = (desk?.earlier ?? []).prefix(mostEarlier).compactMap { calls[$0.id] }
    ConsolePage(
      requestLabel: words(.hostRequest), hasResponse: shown != nil || !earlier.isEmpty,
      hasColumns: hasColumns,
      request: {
        if let desk, let tool = desk.tool {
          request(tool, text: desk.text, shown: shown)
        } else {
          PaneState(title: words(.hostNoTools)).frame(maxWidth: .infinity)
        }
      },
      response: {
        ResponseColumn(
          label: words(.hostResponse),
          isCentered: earlier.isEmpty && shown.map { CallOutcome.isWaiting($0) } == true
        ) {
          if let shown {
            CallOutcome(call: shown) { answer in Task { await host.answer(shown.id, answer) } }
              .id(shown.id)
          }
          if !earlier.isEmpty { EarlierCalls(calls: earlier, onPick: show) }
        }
      })
  }

  private var desk: Client.HostConsole? {
    // why: The core only sorts the calls, and what they hold can be megabytes.
    let calls = host.state.calls.map { call in
      Client.TheoremHostCall(
        id: call.id, name: call.name, input: .null, events: [], call: nil, progress: nil,
        isRunning: call.isRunning, failure: nil, answering: nil, startedAt: call.startedAt,
        elapsedMs: call.elapsedMs)
    }
    return shared(nil) {
      try Client.hostConsoleView(
        tools: iface.tools, picked: picked, drafts: drafts, calls: calls, shownId: shownId)
    }
  }

  private func request(
    _ tool: Client.HostToolView, text: String, shown: Client.TheoremHostCall?
  ) -> some View {
    let check = HostRequestCheck(tool, text: text)
    let fields = form == .fields ? check.input : nil
    let label = words(.hostRequest)
    return RequestCard(title: label) {
      RequestFormPicker(
        Binding {
          fields == nil ? .json : .fields
        } set: {
          form = $0
        },
        hasFields: check.input != nil, label: words(.decisionShape),
        fieldsLabel: words(.decisionFields), jsonLabel: words(.dataJson))
    } content: {
      ToolPicker(tools: iface.tools, tool: tool) { picked = $0 }
      if let fields {
        SchemaFields(schema: .object(tool.inputSchema), value: fields) {
          drafts[tool.name] = pretty(.object($0))
        }
        .id(tool.name)
      } else {
        JsonRequest(
          Binding {
            text
          } set: {
            drafts[tool.name] = $0
          }, label: label,
          isInvalid: check.input == nil)
      }
      RunBar(
        note: check.isReady ? shortcut : check.note, isReady: check.isReady,
        isRunning: shown?.isRunning == true, runLabel: words(.hostRun),
        runningLabel: words(.hostRunning), stopLabel: words(.hostStop),
        onRun: {
          guard check.isReady, let input = check.input, shown?.isRunning != true else { return }
          run(tool, input)
        },
        onStop: { if let shown { host.cancel(shown.id) } })
    }
  }

  /// Nil where there is no keyboard to press it on.
  private var shortcut: String? {
    #if os(iOS)
      guard GCKeyboard.coalesced != nil else { return nil }
    #endif
    return words(.hostShortcut)
  }

  private func run(_ tool: Client.HostToolView, _ input: JSONObject) {
    Task {
      // why: The controller tells the app's connection about a fault, so there is nothing to add.
      if let id = try? await host.run(tool.name, .object(input)) { shownId = id }
    }
  }

  private func show(_ call: Client.TheoremHostCall) {
    picked = call.name
    drafts[call.name] = pretty(call.input ?? .object([:]))
    shownId = call.id
  }
}

/// The text of a request as the input that a call sends, and what it still needs.
@MainActor private struct HostRequestCheck {
  let input: JSONObject?
  let note: String?
  var isReady: Bool { note == nil }

  init(_ tool: Client.HostToolView, text: String) {
    input = JSONValue(json: text)?.object
    guard let input else {
      note = words(.decisionInvalidJson)
      return
    }
    let missing = shared([]) {
      try Client.missingFields(.object(tool.inputSchema), value: .object(input))
    }
    note =
      missing.isEmpty
      ? nil : words(.hostMissing, ["fields": .string(missing.joined(separator: ", "))])
  }
}

private struct ToolPicker: View {
  let tools: [Client.HostToolView]
  let tool: Client.HostToolView
  let onPick: (String) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      NamedField(label: words(.hostTool)) {
        MenuChoice(
          label: words(.hostTool), options: tools.map(option), picked: tool.name,
          hasSearch: tools.count > 8, onPick: onPick)
      }
      if let access {
        Text(verbatim: access)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(isDestructive ? theme.colors.textError : theme.colors.textWarning)
          .padding(.horizontal, theme.space(2))
          .padding(.vertical, theme.space(0.5))
          .background(
            isDestructive ? theme.colors.errorMuted : theme.colors.warningMuted,
            in: RoundedRectangle(cornerRadius: theme.radius.inner))
      }
    }
  }

  private var isDestructive: Bool { tool.access == .destructive }

  /// What the tool can change. A tool that only reads has no line.
  private var access: String? {
    switch tool.access {
    case .readWrite: words(.toolAccessReadWrite)
    case .destructive: words(.toolAccessDestructive)
    case .readOnly, .unknown: nil
    }
  }

  private func option(_ tool: Client.HostToolView) -> MenuOption {
    let (kind, icon): (String?, TheoremIcon?) =
      switch tool.kind {
      case .function: (words(.hostKindFunction), .toolFunction)
      case .http: (words(.hostKindHttp), .toolHttp)
      case .mcp: (words(.hostKindMcp), .toolMcp)
      case .agent: (words(.hostKindAgent), .toolAgent)
      case .unknown: (nil, nil)
      }
    let detail = [kind, tool.description].compactMap(\.self).filter { !$0.isEmpty }
    return MenuOption(
      id: tool.name, name: tool.name, detail: detail.joined(separator: " · "), icon: icon)
  }
}

/// What a call waits on, or what came of it.
private struct CallOutcome: View {
  let call: Client.TheoremHostCall
  let onAnswer: (GateAnswer) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if Self.isWaiting(call) {
      ClockedLoading(label: activity, startedAt: call.startedAt)
    } else {
      VStack(alignment: .leading, spacing: theme.space(3)) {
        if case .gate(let state) = call.call?.state {
          ToolGateCard(
            gate: state.gate, toolName: call.name, input: call.input, answer: call.answering,
            onAnswer: onAnswer)
        }
        if Self.isSettled(call) { settled }
      }
    }
  }

  private var settled: some View {
    ArrivalStream {
      VStack(alignment: .leading, spacing: theme.space(3)) {
        if let failure = Self.failure(call) {
          FailureBanner(title: failure.title, message: failure.description).arrives("failure")
        }
        if case .complete(let state) = call.call?.state {
          ToolResult(state.output ?? .null, parts: (state.parts ?? []).compactMap(media))
        }
        if !call.isRunning {
          Text(verbatim: finished)
            .typeStyle(theme.type.body)
            .foregroundStyle(theme.colors.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
            .arrives("activity")
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private var finished: String {
    guard let elapsed = call.elapsedMs else { return activity }
    return words(
      .hostFinished,
      ["activity": .string(activity), "duration": .string(Formats.duration(elapsed))])
  }

  private var activity: String {
    shared(call.name) {
      guard let tool = call.call else {
        return try Client.toolNameLabel(call.name, words: call.name)
      }
      let label = try Client.toolCallLabel(tool)
      // why: The core gives the tool's own words or its name, and only its own words are cased.
      let name = try Client.toolCallLabel(
        Client.ToolCall(name: tool.name, callId: tool.callId, arguments: [:]))
      return label == name
        ? try Client.toolNameLabel(tool.name)
        : try Client.toolLabelText(label, labelCase: TheoremLabels.shared.toolLabelCase)
    }
  }

  private func media(_ part: Client.ToolOutputPart) -> Client.ResultMedia? {
    switch part {
    case .text: Client.ResultMedia(type: "text")
    case .file(let file):
      Client.ResultMedia(
        type: file.type.rawValue, mimeType: file.mimeType, data: file.data, uri: file.uri,
        metadata: file.metadata)
    case .unknown: nil
    }
  }

  private static func failure(_ call: Client.TheoremHostCall) -> Client.HostCallFailure? {
    shared(nil) { try Client.hostCallFailure(call.standing) }
  }

  private static func isSettled(_ call: Client.TheoremHostCall) -> Bool {
    if !call.isRunning { return true }
    if case .complete = call.call?.state { return true }
    return failure(call) != nil
  }

  /// Whether there is nothing to show yet but how long the call has run.
  static func isWaiting(_ call: Client.TheoremHostCall) -> Bool {
    if case .gate = call.call?.state { return false }
    return !isSettled(call)
  }
}

extension Client.TheoremHostCall {
  /// The part of a call that says how it stands, without what it returned.
  fileprivate var standing: Client.HostCallState {
    var call = call
    if case .complete(var state) = call?.state {
      state.output = nil
      state.parts = nil
      call?.state = .complete(state)
    }
    return Client.HostCallState(call: call, failure: failure, isRunning: isRunning)
  }
}

/// The calls that ran before the one shown. A press shows one again, with its request.
private struct EarlierCalls: View {
  let calls: [Client.TheoremHostCall]
  let onPick: (Client.TheoremHostCall) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: words(.hostEarlier))
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .accessibilityAddTraits(.isHeader)
      ForEach(calls, id: \.id) { call in
        if call.id != calls.first?.id { Rectangle().fill(theme.colors.border).frame(height: 1) }
        EarlierCall(call: call) { onPick(call) }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct EarlierCall: View {
  let call: Client.TheoremHostCall
  let onPick: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let (status, color) = standing
    let time = Formats.time(Date(timeIntervalSince1970: call.startedAt / 1_000))
    Button(action: onPick) {
      HStack(spacing: theme.space(2)) {
        CallDot(color: color, isPulsing: call.isRunning)
        Text(verbatim: call.name)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.text)
          .multilineTextAlignment(.leading)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(verbatim: time)
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
          .layoutPriority(1)
      }
      .padding(.vertical, theme.space(1.5))
      .frame(minHeight: EntryField.height)
    }
    .buttonStyle(PressableRowStyle())
    .accessibilityLabel([call.name, status, time].joined(separator: ", "))
  }

  private var standing: (String, ThemeColor) {
    let status = shared(Client.HostCallStatus.cancel) { try Client.hostCallStatus(call.standing) }
    return switch status {
    case .running: (words(.hostStatusRunning), theme.colors.accent)
    case .background: (words(.hostStatusBackground), theme.colors.accent)
    case .gate: (words(.hostStatusGate), theme.colors.warning)
    case .complete: (words(.hostStatusComplete), theme.colors.success)
    case .error: (words(.hostStatusError), theme.colors.error)
    case .cancel, .unknown: (words(.hostStatusCancel), theme.colors.neutral)
    }
  }
}

private struct CallDot: View {
  let color: ThemeColor
  let isPulsing: Bool
  @State private var isFaint = false
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    let pulses = isPulsing && !reducesMotion
    Circle()
      .fill(color)
      .frame(width: 8, height: 8)
      .opacity(pulses && isFaint ? 0.35 : 1)
      .animation(
        pulses ? .easeInOut(duration: 0.8).repeatForever(autoreverses: true) : .default,
        value: isFaint
      )
      .onChange(of: pulses, initial: true) { isFaint = pulses }
  }
}
