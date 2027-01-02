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
    let moves = shared(Client.ComposerPendingMoves(up: false, down: false)) {
      try Client.composerPendingMoves(all, id: message.id)
    }
    let plan = shared(
      Client.PendingPlan(state: .queue, label: "", description: "", buttons: [])
    ) { try Client.pendingPlan(message, moves: moves) }
    let isSteer = plan.state == .steer
    let text = shared("") { try Client.composerPendingPreview(message) }
    HStack(spacing: theme.space(1)) {
      IconView(icon(plan.state), size: 14)
        .foregroundStyle(isSteer ? theme.colors.info : theme.colors.iconSecondary)
        .frame(width: side, height: side)
        .background(
          isSteer ? theme.colors.infoMuted : theme.colors.neutral,
          in: RoundedRectangle(cornerRadius: theme.radius.inner, style: .circular)
        )
        .help(plan.description)
      Text(verbatim: text)
        .typeStyle(theme.type.supporting)
        .lineLimit(1)
        .truncationMode(.tail)
        .frame(maxWidth: .infinity, alignment: .leading)
        .help(text)
        .accessibilityLabel("\(plan.label), \(text)")
        .accessibilityHint(plan.description)
      HStack(spacing: 0) {
        ForEach(plan.buttons, id: \.does) { row in
          if let press = press(row.does) { button(press.icon, row.label, action: press.action) }
        }
      }
    }
    .accessibilityElement(children: .contain)
  }

  private func icon(_ state: Client.PendingPlanState) -> TheoremIcon {
    switch state {
    case .saved: .send
    case .steer: .steer
    case .stash: .stash
    case .queue, .unknown: .queue
    }
  }

  /// Nil for a button that the app gives nothing to do.
  private func press(
    _ does: Client.PendingPress
  ) -> (icon: TheoremIcon, action: () -> Void)? {
    let act = model.act
    let id = message.id
    switch does {
    case .edit: return act.editMessage.map { edit in (.edit, { edit(id) }) }
    case .queue: return act.queueMessage.map { queue in (.queueStashed, { queue(id) }) }
    case .sendNow: return act.sendMessage.map { [message] send in (.send, { send(message) }) }
    case .moveUp: return act.moveMessage.map { move in (.moveUp, { move(id, true) }) }
    case .moveDown: return act.moveMessage.map { move in (.moveDown, { move(id, false) }) }
    case .remove: return act.removeMessage.map { remove in (.remove, { remove(id) }) }
    case .unknown: return nil
    }
  }

  private func button(
    _ icon: TheoremIcon, _ label: String, action: @escaping () -> Void
  ) -> some View {
    IconButton(icon, label: label, size: 14, action: action)
  }
}
