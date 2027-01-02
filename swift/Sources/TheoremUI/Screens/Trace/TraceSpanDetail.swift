import SwiftUI
import Theorem
import TheoremWire

/// One step in full: who acted and how it ended, what went in and came out, its tokens, and then
/// every detail it recorded.
struct TraceSpanDetail: View {
  let span: Client.TraceSpanReading
  /// Beside the turn a step is closed. In its place, the button goes back.
  let isWide: Bool
  let onBack: () -> Void
  let onOpen: (String) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(4)) {
      header
      ForEach(span.panels, id: \.attribute) { panel in
        if panel.isFolded {
          FoldedPanel(panel: panel)
        } else {
          PanePanel(title: panel.title, help: panel.doc) { PanelBody(content: panel.body) }
        }
      }
      if let usage = span.record.usage {
        PanePanel(title: span.words.usage, help: span.words.usageDoc) {
          TraceEntryList(entries: usage)
        }
      }
      if !span.children.isEmpty {
        PanePanel(title: span.words.children, help: span.words.childrenDoc) { children }
      }
      TraceFold(title: words(.panelTraceDetails)) { details }
    }
    .padding(theme.space(4))
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var header: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      Button(action: onBack) {
        HStack(spacing: theme.space(1)) {
          IconView(isWide ? .close : .back, size: 14)
          Text(verbatim: words(isWide ? .panelTraceClose : .panelTraceBack))
        }
      }
      .buttonStyle(TheoremButtonStyle(.ghost))
      .keyboardShortcut(.cancelAction)
      .padding(.leading, -theme.space(3))
      HStack(alignment: .top, spacing: theme.space(2)) {
        IconView(span.mark.actor.icon, size: 16)
          .foregroundStyle(theme.colors.iconSecondary)
          .padding(.top, 2)
        VStack(alignment: .leading, spacing: theme.space(1)) {
          Text(verbatim: span.mark.name)
            .typeStyle(theme.type.body.with(weight: .semibold))
            .foregroundStyle(theme.colors.text)
            .accessibilityAddTraits(.isHeader)
          Text(
            verbatim: TraceWording.joined([
              span.mark.label, Formats.duration(span.mark.durationMs),
              span.mark.cost.map(Formats.usd), TraceWording.offset(span.offsetMs),
            ])
          )
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
          if let outcome = span.mark.outcome { OutcomeTag(outcome: outcome) }
        }
      }
      if let message = span.message {
        Text(verbatim: message)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.textSecondary)
          .textSelection(.enabled)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  private var children: some View {
    LazyVStack(alignment: .leading, spacing: 0) {
      ForEach(span.children, id: \.id) { child in
        TraceRow(icon: child.actor.icon, press: { onOpen(child.id) }) {
          Text(verbatim: child.name)
            .typeStyle(theme.type.body)
            .foregroundStyle(theme.colors.text)
            .lineLimit(1)
        } detail: {
          Text(verbatim: child.label)
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
        } end: {
          TraceMeasure(durationMs: child.durationMs, cost: nil)
        }
      }
    }
    .padding(.horizontal, -theme.space(2))
  }

  private var details: some View {
    let record = span.record
    return VStack(alignment: .leading, spacing: theme.space(3)) {
      TraceEntryList(entries: record.fields)
      ForEach(record.sections, id: \.key) { section in
        TraceFold(title: section.title ?? words(.panelTraceOther)) {
          TraceEntryList(entries: section.entries)
        }
      }
      if !record.events.isEmpty {
        TraceFold(title: span.words.events) {
          VStack(alignment: .leading, spacing: theme.space(3)) {
            ForEach(Array(record.events.enumerated()), id: \.offset) { _, event in
              eventRow(event)
            }
          }
        }
      }
      if !record.links.isEmpty {
        TraceFold(title: span.words.links) {
          VStack(alignment: .leading, spacing: theme.space(3)) {
            ForEach(Array(record.links.enumerated()), id: \.offset) { _, link in
              TraceEntryList(entries: link)
            }
          }
        }
      }
      if let resource = record.resource {
        TraceFold(title: span.words.resource) { TraceEntryList(entries: resource) }
      }
      if let metadata = record.metadata {
        TraceFold(title: span.words.metadata) { TraceEntryList(entries: metadata) }
      }
    }
  }

  private func eventRow(_ event: Client.TraceReadEvent) -> some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      FlowLayout(gap: theme.space(2), lineGap: 0) {
        Text(verbatim: event.label)
          .typeStyle(theme.type.body.with(weight: .medium))
          .foregroundStyle(theme.colors.text)
        TraceOffset(milliseconds: event.offsetMs)
      }
      .accessibilityElement(children: .combine)
      TraceEntryList(entries: event.entries)
    }
  }
}

/// A part that starts closed under its title.
private struct TraceFold<Content: View>: View {
  let title: String
  @ViewBuilder let content: () -> Content
  @State private var isOpen = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Disclosure(isExpanded: $isOpen) {
      content().padding(.top, theme.space(2))
    } header: {
      Text(verbatim: title)
        .typeStyle(theme.type.body.with(weight: .medium))
        .foregroundStyle(theme.colors.text)
        .multilineTextAlignment(.leading)
    }
  }
}

/// Messages and tools can be many, so they start closed, with how many there are.
private struct FoldedPanel: View {
  let panel: Client.TracePanel
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    TraceFold(title: title) {
      PanelBody(content: panel.body)
        .padding(theme.space(3))
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
          theme.colors.surface,
          in: RoundedRectangle(cornerRadius: theme.radius.card, style: .circular))
    }
  }

  private var title: String {
    switch panel.body {
    case .messages(let body): counted(panel.title, body.messages.count)
    case .tools(let body): counted(panel.title, body.tools.count)
    case .prose, .data, .texts, .unknown: panel.title
    }
  }

  private func counted(_ title: String, _ count: Int) -> String {
    shared(title) { try Client.countedTitle(title, count: Double(count)) }
  }
}

private struct PanelBody: View {
  let content: Client.TracePanelBody
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch content {
    case .prose(let prose): TraceProse(text: prose.text)
    case .data(let data): ShapedData(data.value ?? .null, title: "")
    case .messages(let list):
      LazyVStack(alignment: .leading, spacing: theme.space(3)) {
        ForEach(Array(list.messages.enumerated()), id: \.offset) { _, message in
          VStack(alignment: .leading, spacing: theme.space(2)) {
            WordTag(message.role)
            ForEach(Array(message.parts.enumerated()), id: \.offset) { _, part in
              MessagePart(part: part)
            }
          }
        }
      }
    case .texts(let list):
      VStack(alignment: .leading, spacing: theme.space(3)) {
        ForEach(Array(list.texts.enumerated()), id: \.offset) { _, text in TraceProse(text: text) }
      }
    case .tools(let list):
      LazyVStack(alignment: .leading, spacing: theme.space(3)) {
        ForEach(Array(list.tools.enumerated()), id: \.offset) { _, tool in offer(tool) }
      }
    case .unknown: EmptyView()
    }
  }

  private func offer(_ tool: Client.TraceToolOffer) -> some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: tool.name)
        .typeStyle(theme.type.body.with(weight: .medium))
        .foregroundStyle(theme.colors.text)
      if let description = tool.description {
        Text(verbatim: description)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.textSecondary)
      }
      if let parameters = tool.parameters { ShapedData(parameters, title: "") }
    }
  }
}

/// One part of a message: its text, a call of a tool, or what a tool gave back.
private struct MessagePart: View {
  let part: Client.TraceMessagePart
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch part {
    case .text(let text): TraceProse(text: text.text)
    case .call(let call):
      Text(verbatim: call.name)
        .typeStyle(theme.type.body.with(weight: .medium))
        .foregroundStyle(theme.colors.text)
      ShapedData(call.input ?? .null, title: "")
    case .data(let data): ShapedData(data.value ?? .null, title: "")
    case .unknown: EmptyView()
    }
  }
}

/// Text as it was sent, with its own lines.
private struct TraceProse: View {
  let text: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: text)
      .typeStyle(theme.type.body)
      .foregroundStyle(theme.colors.text)
      .textSelection(.enabled)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
  }
}
