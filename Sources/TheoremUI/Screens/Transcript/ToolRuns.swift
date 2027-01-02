import SwiftUI
import TheoremWire

/// Tool calls side by side: one is its own row, more fold under the latest.
struct ToolRun: View {
  let calls: [Client.ToolCallRow]
  @Environment(\.transcript) private var transcript
  @Environment(\.isReplyStreaming) private var isStreaming

  var body: some View {
    if let slot = transcript.slots.toolCalls {
      slot(ChatToolCalls(calls: calls, isStreaming: isStreaming))
    } else {
      ToolRunList(calls: calls)
    }
  }
}

private struct ToolRunList: View {
  let calls: [Client.ToolCallRow]
  @State private var isOpen = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if calls.count == 1, let call = calls.first {
      ToolRow(call: call)
    } else if let latest = calls.last {
      let count = words(.astryxChatToolCallsGroupLabel, ["count": .int(calls.count)])
      Disclosure(isExpanded: $isOpen) {
        VStack(alignment: .leading, spacing: 0) {
          ForEach(calls, id: \.key) { ToolRow(call: $0) }
        }
        .padding(.leading, theme.space(2))
        .frame(maxWidth: .infinity, alignment: .leading)
      } header: {
        if isOpen {
          HStack(spacing: theme.space(2)) {
            IconView(.toolGroup, size: 14).foregroundStyle(theme.colors.iconSecondary)
              .accessibilityHidden(true)
            Text(verbatim: count).typeStyle(theme.type.body)
              .foregroundStyle(theme.colors.textSecondary)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        } else {
          HStack(spacing: theme.space(2)) {
            ToolRowFace(call: latest, showsEnd: false)
            HStack(spacing: theme.space(1)) {
              IconView(.toolGroup, size: 12)
              Text(verbatim: Formats.number(Double(calls.count)))
                .typeStyle(theme.type.supporting, tabular: true)
            }
            .foregroundStyle(theme.colors.textSecondary)
            .fixedSize()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(count)
          }
        }
      }
    }
  }
}

/// One call. It opens on what it ran with and what came back.
private struct ToolRow: View {
  let call: Client.ToolCallRow
  @State private var isOpen = false
  @Environment(\.transcript) private var transcript

  var body: some View {
    if transcript.look.showToolData {
      Disclosure(isExpanded: $isOpen) {
        ToolDetail(call: call)
      } header: {
        ToolRowFace(call: call)
      }
    } else {
      ToolRowFace(call: call).frame(minHeight: 32)
    }
  }
}

private struct ToolRowFace: View {
  let call: Client.ToolCallRow
  var showsEnd = true
  @Environment(\.theoremTheme) private var theme
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    HStack(spacing: theme.space(2)) {
      ToolStatusMark(status: call.status, error: call.errorMessage)
      // why: At the largest sizes one line holds too little of both to tell calls apart.
      let layout =
        typeSize.isAccessibilitySize
        ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
        : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: theme.space(2)))
      layout {
        Text(verbatim: call.name).typeStyle(theme.type.body.with(weight: .semibold))
          .foregroundStyle(theme.colors.text)
          .layoutPriority(1)
        if let target = call.target, !target.isEmpty {
          Text(verbatim: target).typeStyle(theme.type.body)
            .foregroundStyle(theme.colors.textSecondary)
            .help(target)
        }
      }
      .lineLimit(1)
      .frame(maxWidth: .infinity, alignment: .leading)
      if showsEnd { end }
    }
  }

  @ViewBuilder private var end: some View {
    HStack(spacing: theme.space(2)) {
      if call.status == .complete, let duration = call.duration { Text(verbatim: duration) }
      if let usage = call.usage { Text(verbatim: shared("") { try Client.usageLine(usage) }) }
    }
    .typeStyle(theme.type.supporting, tabular: true)
    .foregroundStyle(theme.colors.textSecondary)
    .lineLimit(1)
    .fixedSize()
  }
}

/// How a call stands, as an icon that VoiceOver says.
private struct ToolStatusMark: View {
  let status: Client.ToolCallRowStatus
  let error: String?
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Group {
      switch status {
      case .running, .pending: ProgressView().controlSize(.small)
      case .complete: IconView(.success, size: 14).foregroundStyle(theme.colors.iconSecondary)
      case .error:
        IconView(.error, size: 14)
          .foregroundStyle(transcript.look.failureColor ?? theme.colors.error).help(error ?? "")
      case .unknown: Color.clear
      }
    }
    .frame(width: 16, height: 16)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(said)
  }

  private var said: String {
    switch status {
    case .running: words(.astryxChatToolCallsStatusRunning)
    case .pending: words(.astryxChatToolCallsStatusPending)
    case .complete: words(.astryxChatToolCallsStatusComplete)
    case .error:
      if let error, !error.isEmpty {
        words(.astryxChatToolCallsError, ["message": .string(error)])
      } else {
        words(.astryxChatToolCallsStatusError)
      }
    case .unknown: ""
    }
  }
}

private struct ToolDetail: View {
  let call: Client.ToolCallRow
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let tool = call.tool
    VStack(alignment: .leading, spacing: theme.space(2)) {
      caption(tool.name)
      if let edited = tool.edited {
        ShapedData(.object(edited.to), title: words(.transcriptToolInputEdited))
      } else {
        ShapedData(.object(tool.arguments), title: words(.transcriptToolInput))
      }
      if let steps = call.steps, !steps.isEmpty {
        caption(words(.transcriptToolSteps))
        ToolRun(calls: steps)
      }
      switch tool.state {
      case .error(let failed):
        ShapedData(detail(of: failed.failure), title: words(.transcriptToolError))
      case .complete(let done):
        if let output = done.output { ShapedData(output, title: words(.transcriptToolOutput)) }
      case .running, .gate, .cancel, .background, .unknown, nil: EmptyView()
      }
    }
    .padding(.leading, theme.space(6))
    .padding(.bottom, theme.space(2))
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func caption(_ text: String) -> some View {
    Text(verbatim: text).typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .fixedSize(horizontal: false, vertical: true)
  }

  private func detail(of failure: Wire.ToolFailure) -> JSONValue {
    var shown: JSONObject = [
      "code": .string(failure.code), "kind": .string(failure.kind.rawValue),
      "message": .string(failure.message),
    ]
    if let details = failure.details { shown["details"] = details }
    return .object(shown)
  }
}

/// A card's call, what the person answered, and how the answers fared.
struct AskRun: View {
  let part: Client.ReplyPartAsk
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      ToolRun(calls: [part.call])
      if let sent = part.answers {
        let list = AskAnswersList(
          card: part.asked.card, response: sent.response, files: sent.files,
          labels: transcript.look.labels, dateText: transcript.slots.askDate)
        if let slot = transcript.slots.askAnswers {
          slot(
            ChatAskAnswers(
              tool: part.call.tool, card: part.asked.card, response: sent.response,
              files: sent.files, delivery: sent.delivery),
            AnyView(list))
        } else {
          list
        }
        switch sent.delivery {
        case .sending: DeliveryMark(status: .sending)
        case .notSent:
          if let id = sent.messageId {
            NotSentLine(
              notice: Client.NotSentNotice(id: id, reason: sent.reason ?? "", isEditable: false))
          }
        case .sent, .unknown: EmptyView()
        }
        if let stopped = sent.stopped {
          NoticeLine(notice: Client.TurnNotice(kind: .stopped, text: stopped))
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
