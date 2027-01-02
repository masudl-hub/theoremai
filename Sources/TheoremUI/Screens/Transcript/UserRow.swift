import SwiftUI
import TheoremWire

/// A message that the person sent.
struct UserRow: View {
  let row: Client.ChatRowUser
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let inBubble = row.hasDetailsInBubble ? row.parts.indices.last : nil
    BubbleSide {
      VStack(alignment: .trailing, spacing: theme.space(1)) {
        ForEach(Array(row.parts.enumerated()), id: \.offset) { index, part in
          switch part {
          case .pictures(let pictures):
            MediaGallery(
              files: pictures.blocks.map { GalleryFile(sent: $0) }, alignment: .trailing)
            if transcript.slots.afterPart != nil {
              ForEach(pictures.blocks, id: \.id) {
                after(.userFile(Wire.TranscriptBlockUserFile($0)))
              }
            }
          case .block(let sent):
            switch sent.block {
            case .userText(let text):
              UserBubble(text: text) {
                after(sent.block)
              } details: {
                if index == inBubble { chrome }
              }
            case .userFile(let file):
              UserFileView(file: file)
              after(sent.block)
            case .thought, .text, .tool, .toolEnd, .clientRenderable, .structured, .media,
              .grounding, .citation, .evidence, .guardrail, .lateResults, .resumed, .error,
              .turnDone, .unknown:
              EmptyView()
            }
          case .unknown: EmptyView()
          }
        }
        if inBubble == nil { chrome }
      }
    }
    .modifier(RevealsDetails(isNewest: row.isNewest, status: row.status))
    .accessibilityElement(children: .contain)
    .accessibilityLabel(words(.astryxChatMessageMessageFrom, ["sender": "user"]))
  }

  private var chrome: some View {
    MessageChrome(
      sender: .user, at: row.at, copyText: row.copyText, host: row.host, blocks: { blocks },
      status: row.status, notice: row.notice, notSent: row.notSent)
  }

  private var blocks: [Wire.TranscriptBlock] {
    transcript.calls.blocks(row.blockIds) {
      row.parts.flatMap { part -> [Wire.TranscriptBlock] in
        switch part {
        case .pictures(let pictures):
          pictures.blocks.map { .userFile(Wire.TranscriptBlockUserFile($0)) }
        case .block(let sent): [sent.block]
        case .unknown: []
        }
      }
    }
  }

  @ViewBuilder private func after(_ block: Wire.TranscriptBlock) -> some View {
    if let slot = transcript.slots.afterPart {
      slot(ChatMessagePart(sender: .user, blocks: [block], message: blocks, isStreaming: false))
    }
  }
}

/// Holds a sent message to four fifths of the row, at its end.
private struct BubbleSide<Content: View>: View {
  @ViewBuilder let content: Content

  var body: some View {
    ShareOfWidth(share: 0.8) { content }.frame(maxWidth: .infinity, alignment: .trailing)
  }
}

/// Offers one view a share of the width, but `least` where there is that much.
struct ShareOfWidth: Layout {
  let share: CGFloat
  var least: CGFloat = 280

  private func offer(_ proposal: ProposedViewSize) -> ProposedViewSize {
    guard let width = proposal.width, width.isFinite else { return proposal }
    return ProposedViewSize(width: max(width * share, min(width, least)), height: proposal.height)
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize { subviews.first?.sizeThatFits(offer(proposal)) ?? .zero }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) { subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size)) }
}

/// Gives words the width of one line where they fit on it, and else all the width there is.
///
/// why: A text that wraps asks for the width of its longest line only. A bubble on the web keeps
/// its whole width then.
private struct FitWords: Layout {
  private func size(_ proposal: ProposedViewSize, _ words: LayoutSubview?) -> CGSize {
    guard let words else { return .zero }
    let one = words.sizeThatFits(.unspecified)
    guard let width = proposal.width, width.isFinite, one.width > width else { return one }
    return CGSize(
      width: width, height: words.sizeThatFits(ProposedViewSize(width: width, height: nil)).height)
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize { size(proposal, subviews.first) }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) { subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size)) }
}

private struct UserBubble<After: View, Details: View>: View {
  let text: Wire.TranscriptBlockUserText
  @ViewBuilder let after: After
  @ViewBuilder let details: Details
  @Environment(\.transcript) private var transcript
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .trailing, spacing: theme.space(1)) {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        FitWords { said.foregroundStyle(theme.colors.text) }
        after
      }
      .padding(.vertical, theme.space(3))
      .padding(.horizontal, theme.space(4))
      .background(
        theme.colors.neutral,
        in: RoundedRectangle(cornerRadius: theme.radius.chat, style: .circular))
      details.padding(.horizontal, theme.space(4))
    }
  }

  @ViewBuilder private var said: some View {
    if let ref = transcript.slots.ref, let parts = text.parts {
      RefText(
        parts.compactMap { part in
          switch part {
          case .text(let words): .text(words.text)
          case .ref(let named): .ref(ref(named))
          case .unknown: nil
          }
        })
    } else {
      Text(verbatim: text.text + LineEnd.joiners).typeStyle(theme.type.body).textSelection(.enabled)
    }
  }
}

/// A sent file that is no picture: a voice note to play, or its name.
private struct UserFileView: View {
  let file: Wire.TranscriptBlockUserFile
  @Environment(\.toolMediaAddresses) private var addresses

  var body: some View {
    let url =
      saved.map { addresses?.address(of: $0).url }
      ?? MediaSource.url(mimeType: file.mimeType, data: file.data, uri: nil)
    Group {
      if file.mimeType.hasPrefix("audio/"), let url {
        VoicePart(url: url, mimeType: file.mimeType, from: .user)
      } else {
        FileToken(file.name, detail: file.mimeType, icon: .file(ofType: file.mimeType))
      }
    }
    .task(id: file.id) { if let saved { await addresses?.find([saved]) } }
  }

  private var saved: Client.ToolOutputRefPart? {
    file.uri.map {
      .saved(
        file.type, or: file.kind == .userVoice ? .audio : .document, file.mimeType, $0,
        file.metadata)
    }
  }
}

extension GalleryFile {
  fileprivate init(sent file: Client.UserAttachmentBlock) {
    self.init(
      id: file.id, mimeType: file.mimeType,
      url: file.uri == nil
        ? MediaSource.url(mimeType: file.mimeType, data: file.data, uri: nil) : nil,
      reference: file.uri.map {
        .saved(file.type, or: .document, file.mimeType, $0, file.metadata)
      }, name: file.name)
  }
}

extension Wire.TranscriptBlockUserFile {
  fileprivate init(_ file: Client.UserAttachmentBlock) {
    var own: JSONObject?
    if case .object(let host) = file.host { own = host }
    self.init(
      id: file.id, host: own, kind: file.kind, name: file.name, mimeType: file.mimeType,
      sizeBytes: file.sizeBytes, data: file.data, uri: file.uri, type: file.type,
      metadata: file.metadata)
  }
}
