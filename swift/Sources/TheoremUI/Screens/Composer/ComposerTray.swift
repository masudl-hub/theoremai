import SwiftUI
import Theorem
import TheoremWire

/// What waits to send: the messages and the files.
struct TrayContent {
  let messages: [Client.ComposerPendingMessage]
  let files: [ClientFile]
  let voice: [ClientFile]

  @MainActor init?(_ content: ComposerContent) {
    // Answers on their way show under the call that asked, not here.
    messages = content.messages.filter { message in
      shared(true) { try Client.isEditable(Client.IsEditableMessage(draft: message.draft)) }
    }
    (files, voice) = (content.files, content.voice)
    guard !messages.isEmpty || !files.isEmpty || !voice.isEmpty else { return nil }
  }
}

/// What waits to send, above the field.
struct ComposerTray: View {
  let tray: TrayContent
  let model: ComposerModel
  let layout: ComposerLayout
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    TrayItems(tray: tray, model: model)
      .padding(theme.space(3))
      .modifier(TraySurface(isCard: layout == .row))
  }
}

private struct TraySurface: ViewModifier {
  let isCard: Bool
  @Environment(\.theoremTheme) private var theme

  func body(content: Content) -> some View {
    if isCard {
      content.modifier(FloatingCard(radius: theme.radius.chat, padding: 0))
    } else {
      content.overlay(alignment: .bottom) {
        Rectangle().fill(theme.colors.border).frame(height: 1)
      }
    }
  }
}

private struct TrayItems: View {
  let tray: TrayContent
  let model: ComposerModel
  @State private var previews = FilePreviews()
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let tiles = tray.files.filter(\.isTile)
    let others = tray.files.filter { !$0.isTile }
    VStack(alignment: .leading, spacing: theme.space(2)) {
      ForEach(tray.messages, id: \.id) { PendingRow(message: $0, all: tray.messages, model: model) }
      if !tiles.isEmpty || !tray.voice.isEmpty {
        FlowLayout {
          ForEach(tiles) { file in
            FileTile(
              name: file.name, label: file.about, mimeType: file.type, url: previews[file],
              removeLabel: words(.astryxThumbnailRemove, ["label": .string(file.name)])
            ) { model.remove(file) }
          }
          ForEach(tray.voice) { note in
            if let own = model.options.voice {
              own(.waiting(note, remove: model.removeVoice))
            } else {
              VoiceNote(url: previews[note], mimeType: note.type, labels: .shown(note.type)) {
                model.removeVoice()
              }
              .padding(.top, 6)
              .padding(.trailing, 6)
            }
          }
        }
      }
      if !others.isEmpty {
        FlowLayout {
          ForEach(others) { file in
            FileToken(
              file.name, detail: file.about, icon: .file(ofType: file.type),
              removeLabel: words(.astryxTokenRemove, ["label": .string(file.name)])
            ) { model.remove(file) }
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .task(id: (tiles + tray.voice).map(\.id)) { await previews.show(tiles + tray.voice) }
    .onDisappear { previews.clear() }
  }
}

extension VoiceNoteLabels {
  /// The words of a note, which name it by its format.
  @MainActor static func shown(_ mimeType: String?) -> VoiceNoteLabels {
    let name: JSONValue = .string(
      shared("") {
        try Client.voiceNoteName(mimeType.flatMap { try Client.voiceFormatFromMime($0) })
      })
    return VoiceNoteLabels(
      play: words(.voiceNotePlay, ["name": name]), pause: words(.voiceNotePause, ["name": name]),
      remove: words(.voiceNoteRemove, ["name": name]))
  }
}

extension ClientFile {
  /// Whether it shows as a picture.
  var isTile: Bool { type.hasPrefix("image/") || type.hasPrefix("video/") }
  @MainActor var about: String { "\(type) \(Formats.bytes(Double(size)))" }
}

/// The addresses that pending files are drawn and played from. A picture or a player reads a file,
/// and a pending one is only in memory.
@MainActor @Observable final class FilePreviews {
  private var urls: [String: URL] = [:]

  subscript(file: ClientFile) -> URL? { urls[file.id] }

  func show(_ files: [ClientFile]) async {
    let ids = Set(files.map(\.id))
    for (id, url) in urls where !ids.contains(id) {
      forget(url)
      urls[id] = nil
    }
    for file in files where urls[file.id] == nil {
      let url = await Task.detached { Self.write(file) }.value
      guard !Task.isCancelled else {
        if let url { forget(url) }
        return
      }
      urls[file.id] = url
    }
  }

  func clear() {
    urls.values.forEach(forget)
    urls = [:]
  }

  private func forget(_ url: URL) { try? FileManager.default.removeItem(at: url) }

  nonisolated private static func write(_ file: ClientFile) -> URL? {
    let end = (file.name as NSString).pathExtension
    let url = FileManager.default.temporaryDirectory
      .appending(path: "theorem-preview-\(UUID().uuidString)\(end.isEmpty ? "" : ".\(end)")")
    do {
      try file.data.write(to: url)
      return url
    } catch { return nil }
  }
}

/// A message that waits, and what can be done with it.
private struct PendingRow: View {
  let message: Client.ComposerPendingMessage
  let all: [Client.ComposerPendingMessage]
  let model: ComposerModel
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let side = 24 * max(1, min(growth, 2))
    let kind = kind
    let text = shared("") { try Client.composerPendingPreview(message) }
    HStack(spacing: theme.space(1)) {
      IconView(kind.icon, size: 14)
        .foregroundStyle(message.kind == .steer ? theme.colors.info : theme.colors.iconSecondary)
        .frame(width: side, height: side)
        .background(
          message.kind == .steer ? theme.colors.infoMuted : theme.colors.neutral,
          in: RoundedRectangle(cornerRadius: theme.radius.inner)
        )
        .help(words(kind.detail))
      Text(verbatim: text)
        .typeStyle(theme.type.supporting)
        .lineLimit(1)
        .truncationMode(.tail)
        .frame(maxWidth: .infinity, alignment: .leading)
        .help(text)
        .accessibilityLabel("\(words(kind.label)), \(text)")
        .accessibilityHint(words(kind.detail))
      // The host has a saved message already, so nothing here can change it.
      if message.saved == nil { actions }
    }
    .accessibilityElement(children: .contain)
  }

  private var kind: (icon: TheoremIcon, label: LabelKey, detail: LabelKey) {
    if message.saved != nil {
      return (.send, .composerPendingSaved, .composerPendingSavedDescription)
    }
    return switch message.kind {
    case .steer: (.steer, .composerPendingSteer, .composerPendingSteerDescription)
    case .stash: (.stash, .composerPendingStash, .composerPendingStashDescription)
    case .queue, .unknown: (.queue, .composerPendingQueue, .composerPendingQueueDescription)
    }
  }

  private var actions: some View {
    let moves = shared(Client.ComposerPendingMoves(up: false, down: false)) {
      try Client.composerPendingMoves(all, id: message.id)
    }
    let act = model.act
    return HStack(spacing: 0) {
      if let edit = act.editMessage {
        button(.edit, .composerPendingEdit) { edit(message.id) }
      }
      if message.kind == .stash, let queue = act.queueMessage {
        button(.queueStashed, .composerPendingQueueAction) { queue(message.id) }
      }
      if let send = act.sendMessage {
        button(.send, .composerPendingSendNow) { send(message) }
      }
      if let move = act.moveMessage {
        if moves.up { button(.moveUp, .composerPendingMoveUp) { move(message.id, true) } }
        if moves.down { button(.moveDown, .composerPendingMoveDown) { move(message.id, false) } }
      }
      if let remove = act.removeMessage {
        button(.remove, .composerPendingRemove) { remove(message.id) }
      }
    }
  }

  private func button(
    _ icon: TheoremIcon, _ label: LabelKey, action: @escaping () -> Void
  ) -> some View {
    IconButton(icon, label: words(label), size: 14, action: action)
  }
}
