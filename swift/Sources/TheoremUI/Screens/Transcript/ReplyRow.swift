import SwiftUI
import TheoremWire

/// A reply: how long it worked, what it asks, what it says, and its time.
struct ReplyRow: View {
  let row: Client.ChatRowAssistant
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      if let handle = row.name {
        if let slot = transcript.slots.name {
          slot(ChatReplyName(handle: handle, isStreaming: row.streaming))
        } else {
          Text(verbatim: handle).typeStyle(theme.type.supporting.with(weight: .semibold))
            .foregroundStyle(theme.colors.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
        }
      }
      VStack(alignment: .leading, spacing: theme.space(3)) {
        if let work = row.work {
          TurnStatus(
            work: work, trace: row.trace, hasTrace: row.hasTrace, isStreaming: row.streaming)
        }
        SignedInLines(rows: row.signedIn)
        ForEach(row.approvals, id: \.key) { ReplyApproval(row: $0) }
        ForEach(row.body.enumerated().map { Placed(place: $0, part: $1) }) { placed in
          ReplyPartView(part: placed.part, message: { blocks })
          SignedInLines(rows: placed.part.signedIn)
          if let slot = transcript.slots.afterPart {
            slot(
              ChatMessagePart(
                sender: .assistant, blocks: placed.part.blocks, message: blocks,
                isStreaming: row.streaming))
          }
        }
        ForEach(row.signIns, id: \.key) { ReplySignIn(row: $0) }
        if row.awaitsImage {
          AtMost(width: GeneratedGallery.widest) {
            PicturePulse(
              ratio: transcript.look.imageAspectRatio ?? 1,
              label: words(.transcriptGeneratingImage))
          }
        }
        if let slot = transcript.slots.reply {
          slot(ChatReply(blocks: blocks, host: row.host, isStreaming: row.streaming))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if !row.streaming {
        MessageChrome(
          sender: .assistant, at: row.at, copyText: row.copyText, host: row.host,
          blocks: { blocks }, notice: row.notice, usage: row.usage)
      }
    }
    .environment(\.isReplyStreaming, row.streaming)
    .modifier(RevealsDetails(isNewest: row.isNewest))
    .accessibilityElement(children: .contain)
    .accessibilityLabel(words(.astryxChatMessageMessageFrom, ["sender": "assistant"]))
  }

  private struct Placed: Identifiable {
    let place: Int
    let part: Client.ReplyPart
    var id: String { part.key ?? "at \(place)" }
  }

  private var blocks: [Wire.TranscriptBlock] {
    transcript.calls.blocks(row.blockIds) { row.body.flatMap(\.blocks) }
  }
}

extension Client.ReplyPart {
  fileprivate var signedIn: [Client.SignedInRow] {
    switch self {
    case .block(let part): part.signedIn
    case .tools(let part): part.signedIn
    case .ask(let part): part.signedIn
    case .renderable(let part): part.signedIn
    case .gallery(let part): part.signedIn
    case .sources(let part): part.signedIn
    case .unknown: []
    }
  }

  /// The blocks that the part draws, as the shared core names them.
  @MainActor fileprivate var blocks: [Wire.TranscriptBlock] {
    shared([]) { try Client.partBlocks(restated(self, as: Client.PartBlocksPart.self)) }
  }
}

private struct ReplyPartView: View {
  let part: Client.ReplyPart
  let message: () -> [Wire.TranscriptBlock]
  @Environment(\.transcript) private var transcript

  var body: some View {
    switch part {
    case .block(let part): BodyBlock(block: part.block, isStreaming: part.streaming)
    case .tools(let part): ToolRun(calls: part.calls)
    case .ask(let part): AskRun(part: part)
    case .renderable(let part):
      if let slot = transcript.slots.clientRenderable { slot(part.block) }
    case .gallery(let part):
      let files = part.blocks.map { GalleryFile(made: $0) }
      if transcript.look.drawsLargePictures {
        GeneratedGallery(files: files, ratio: transcript.look.imageAspectRatio)
      } else {
        MediaGallery(files: files)
      }
    case .sources(let part):
      let row = SourcesRow(citations: part.citations)
      if let slot = transcript.slots.sources {
        slot(
          ChatSources(
            citations: part.citations, blocks: part.blocks, message: message(),
            isStreaming: part.streaming),
          AnyView(row))
      } else {
        row
      }
    case .unknown: EmptyView()
    }
  }
}

/// Text that a reply or a thought writes.
struct ReplyMarkdown: View {
  let text: String
  let isStreaming: Bool
  var tone = MarkdownView.Tone.reply
  @Environment(\.transcript) private var transcript

  var body: some View {
    let density = tone == .thought ? .compact : transcript.look.density
    if let slot = transcript.slots.markdown {
      slot(ChatMarkdown(text: text, isStreaming: isStreaming, density: density, tone: tone))
    } else {
      MarkdownView(
        text, isStreaming: isStreaming, density: density, tone: tone, labels: .screens,
        detectLanguage: transcript.look.detectsCodeLanguage ? Self.language : nil)
    }
  }

  // why: Markdown is read while a view is drawn, which is on the main thread.
  private static let language: @Sendable (String) -> String? = { code in
    MainActor.assumeIsolated { shared(nil) { try Client.detectedCodeLanguage(code) } }
  }
}

private struct BodyBlock: View {
  let block: Wire.TranscriptBlock
  let isStreaming: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    switch block {
    case .text(let text): ReplyMarkdown(text: text.text, isStreaming: isStreaming)
    case .thought(let thought): ThoughtLine(text: thought.text, isStreaming: isStreaming)
    case .structured(let result):
      if let value = result.value { ShapedData(value, title: "") }
    case .media(let media): MediaPart(media: media)
    case .userText, .userFile, .tool, .toolEnd, .clientRenderable, .grounding, .citation, .evidence,
      .guardrail, .lateResults, .resumed, .error, .turnDone, .unknown:
      EmptyView()
    }
  }
}

private struct MediaPart: View {
  let media: Wire.TranscriptBlockMedia
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let uri = media.uri {
      ReferencedMedia(
        file: .saved(
          media.type, or: .document, media.mimeType, uri, media.metadata,
          description: media.description))
    } else if media.mimeType.hasPrefix("audio/") {
      VoicePart(
        url: MediaSource.url(mimeType: media.mimeType, data: media.data, uri: nil),
        mimeType: media.mimeType, from: .assistant)
    } else {
      Text(verbatim: media.mimeType).typeStyle(theme.type.body)
        .foregroundStyle(theme.colors.textSecondary)
        .fixedSize(horizontal: false, vertical: true)
    }
  }
}

extension GalleryFile {
  fileprivate init(made file: Client.MediaBlock) {
    self.init(
      id: file.id, mimeType: file.mimeType,
      url: file.uri == nil
        ? MediaSource.url(mimeType: file.mimeType, data: file.data, uri: nil) : nil,
      reference: file.uri.map {
        .saved(
          file.type, or: .document, file.mimeType, $0, file.metadata, description: file.description)
      }, shows: file.description, isGenerated: file.fromTool != true && file.sent != true)
  }
}

/// Pictures that a profile makes: each as wide as the column, at its own shape.
private struct GeneratedGallery: View {
  static let widest: CGFloat = 512
  let files: [GalleryFile]
  let ratio: Double?
  @State private var open: Int?
  @Environment(\.toolMediaAddresses) private var addresses
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let items = files.map { $0.item(at: addresses) }
    let shown = items.filter { $0.url != nil }
    VStack(alignment: .leading, spacing: theme.space(2)) {
      ForEach(Array(zip(files, items)), id: \.0.id) { file, item in
        let show = { open = shown.firstIndex { $0.id == item.id } }
        if !file.isImage {
          GalleryVideo(item: item, onOpen: show)
        } else if item.url == nil {
          FileToken(item.fallback, detail: item.mimeType, icon: item.icon)
        } else {
          PictureCard(
            opener(item, of: file), maxWidth: Self.widest,
            placeholder: file.reference == nil
              ? .shape(ratio: ratio ?? 1, label: words(.transcriptGeneratingImage)) : .words,
            onOpen: show)
        }
      }
    }
    .screenMediaViewer(shown, index: $open)
    .task(id: files) { await addresses?.find(files.compactMap(\.reference)) }
  }

  /// The card's button says what it opens. In the viewer the picture has only its name.
  private func opener(_ item: MediaItem, of file: GalleryFile) -> MediaItem {
    var item = item
    if file.isGenerated, file.description == nil {
      item.label = words(.transcriptOpenGeneratedImage)
    }
    return item
  }
}

private struct SourcesRow: View {
  let citations: [Client.SourceCitation]

  var body: some View {
    if !citations.isEmpty {
      CitationRow(
        citations.map {
          CitationItem(
            id: $0.key, title: $0.title, url: $0.href.flatMap(URL.init(string:)), site: $0.site)
        }, label: words(.transcriptSources),
        itemLabel: {
          words(.astryxCitationLabel, ["number": .int($0), "title": .string($1)])
        },
        moreLabel: { words(.transcriptSourcesMore, ["count": .int($0)]) })
    }
  }
}

/// How long the reply works or worked. It opens on the steps it took.
private struct TurnStatus: View {
  let work: Client.ReplyWork
  let trace: [Client.TraceRow]
  let hasTrace: Bool
  let isStreaming: Bool
  @State private var isOpen: Bool
  /// Whether the person had the steps open before the reply went on.
  @State private var wasOpen: Bool

  init(work: Client.ReplyWork, trace: [Client.TraceRow], hasTrace: Bool, isStreaming: Bool) {
    self.work = work
    self.trace = trace
    self.hasTrace = hasTrace
    self.isStreaming = isStreaming
    _isOpen = State(initialValue: isStreaming)
    _wasOpen = State(initialValue: false)
  }

  var body: some View {
    WorkWords(work: work) { said in
      if hasTrace {
        Disclosure(isExpanded: $isOpen) {
          TraceList(rows: trace)
        } header: {
          StatusWords(said: said, isStreaming: isStreaming)
        }
      } else {
        StatusWords(said: said, isStreaming: isStreaming)
      }
    }
    .onChange(of: isStreaming) { _, streams in
      if streams { wasOpen = isOpen }
      isOpen = streams || (isOpen && wasOpen)
    }
  }
}

private struct StatusWords: View {
  let said: String
  let isStreaming: Bool
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let slot = transcript.slots.status {
      slot(ChatWorkStatus(words: said, isStreaming: isStreaming))
    } else {
      Text(verbatim: said).typeStyle(theme.type.supporting, tabular: true)
        .foregroundStyle(theme.colors.textSecondary)
        .fixedSize(horizontal: false, vertical: true)
    }
  }
}

/// The words for how long a reply works, counted each second.
private struct WorkWords<Content: View>: View {
  let work: Client.ReplyWork
  @ViewBuilder let content: (String) -> Content
  @State private var now = Date()
  @State private var kept = Kept<Client.WorkStatus, String>()

  var body: some View {
    let elapsed = work.since.map { max(0, now.timeIntervalSince1970 * 1000 - $0) }
    let status = Client.WorkStatus(
      phase: work.phase == .working ? .working : .worked, elapsedMs: elapsed ?? work.elapsedMs)
    let said = kept(status) { shared("") { try Client.workStatusLabel(status) } }
    Group { if !said.isEmpty { content(said) } }
      .task(id: work.since) {
        guard let since = work.since else { return }
        while !Task.isCancelled {
          now = Date()
          let part = (now.timeIntervalSince1970 * 1000 - since)
            .truncatingRemainder(dividingBy: 1000)
          try? await Task.sleep(for: .milliseconds(max(50, 1000 - part)))
        }
      }
  }
}

private struct TraceList: View {
  let rows: [Client.TraceRow]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      ForEach(Array(rows.enumerated()), id: \.element.key) { _, row in
        switch row {
        case .tools(let run): ToolRun(calls: run.calls)
        case .text(let said):
          ReplyMarkdown(text: said.text, isStreaming: said.streaming, tone: .thought)
        case .unknown: EmptyView()
        }
      }
    }
    .padding(.top, theme.space(1))
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// A thought in the reply's own body, as one line that opens.
private struct ThoughtLine: View {
  let text: String
  let isStreaming: Bool
  @State private var isOpen = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Disclosure(isExpanded: $isOpen) {
      ReplyMarkdown(text: text, isStreaming: isStreaming, tone: .thought)
    } header: {
      let line = text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
      Text(verbatim: words(.transcriptThought, ["text": .string(line)]))
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .lineLimit(1)
    }
  }
}

private struct ReplyApproval: View {
  let row: Client.ApprovalRow
  @Environment(\.transcript) private var transcript

  var body: some View {
    let decided: ApprovalAnswer? =
      switch row.decided {
      case .allow: .allow
      case .deny: .deny
      case .unknown, nil: nil
      }
    ToolApproval(
      gate: row.gate, toolName: row.block.tool.name, agent: transcript.agent,
      input: transcript.look.showToolData ? .object(row.block.tool.arguments) : nil,
      decided: decided, takesAnswers: transcript.canAnswer,
      onAnswer: { transcript.calls.actions.resolveGate?($0) })
  }
}

private struct ReplySignIn: View {
  let row: Client.SignInRow
  @Environment(\.transcript) private var transcript

  var body: some View {
    if let slot = transcript.slots.signIn {
      slot(
        .asking(
          ChatSignIn.Asking(
            tool: row.block.tool, challenge: row.gate.authChallenge, answering: answering,
            answer: transcript.canAnswer ? answer : nil)), AnyView(standard))
    } else {
      standard
    }
  }

  private var answering: SignInAnswer? {
    switch row.answering {
    case .auth: .signIn
    case .deny: .notNow
    case .unknown, nil: nil
    }
  }

  private var answer: @MainActor (GateAnswer) -> Void {
    let calls = transcript.calls
    return { calls.actions.resolveGate?($0) }
  }

  private var standard: some View {
    SignInQuestion(
      challenge: row.gate.authChallenge, answering: answering,
      takesAnswers: transcript.canAnswer, onAnswer: answer)
  }
}

private struct SignedInLines: View {
  let rows: [Client.SignedInRow]
  @Environment(\.transcript) private var transcript

  var body: some View {
    ForEach(rows, id: \.key) { row in
      let line = SignedInLine(
        words(.gateAuthSignedIn, ["service": .string(row.signedIn.service)]))
      if let slot = transcript.slots.signIn {
        slot(.signedIn(tool: row.tool, row.signedIn), AnyView(line))
      } else {
        line
      }
    }
  }
}
