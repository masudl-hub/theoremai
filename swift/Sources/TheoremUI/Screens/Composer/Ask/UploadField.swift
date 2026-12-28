import SwiftUI
import Theorem
import TheoremWire

/// Photos and videos for a question, in the places that it names.
struct UploadField: View {
  let question: Wire.QuestionMediaUpload
  let field: AskField
  @State private var previews = FilePreviews()
  /// What could not be read, by the place it was for.
  @State private var unread: [String: String] = [:]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let uploads = uploads
    let files = uploads.compactMap { file($0) }
    VStack(alignment: .leading, spacing: theme.space(3)) {
      HStack(alignment: .firstTextBaseline) {
        if question.min > 0 {
          AskNote(
            text: words(.askFilesRequired, ["min": .int(question.min)]),
            isWrong: field.isInvalid)
        }
        Spacer(minLength: theme.space(2))
        AskNote(
          text: words(
            .askFilesCount,
            ["count": .int(uploads.count), "max": .int(question.max)]))
      }
      if let slots = question.slots, !slots.isEmpty {
        ForEach(slots, id: \.id) { place($0, uploads) }
      } else {
        place(nil, uploads)
      }
    }
    .task(id: files.map(\.id)) { await previews.show(files) }
    .onDisappear { previews.clear() }
  }

  private var uploads: [Wire.MediaUploadValue] {
    guard case .mediaUpload(let answer) = field.answer else { return [] }
    return answer.value ?? []
  }

  private func file(_ upload: Wire.MediaUploadValue) -> ClientFile? {
    field.files.indices.contains(upload.attachment) ? field.files[upload.attachment] : nil
  }

  private func place(
    _ slot: Wire.SelectOption?, _ uploads: [Wire.MediaUploadValue]
  ) -> some View {
    let here = uploads.filter { $0.slotId == slot?.id }
    let isOff = field.accept.isEmpty || uploads.count >= question.max
    return VStack(alignment: .leading, spacing: theme.space(2)) {
      if let slot {
        HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
          OptionWords(label: slot.label, detail: slot.description)
          AskNote(text: Formats.number(Double(here.count)))
        }
      }
      if !here.isEmpty {
        FlowLayout {
          ForEach(here, id: \.attachment) { upload in
            if let file = file(upload) {
              FileTile(
                name: file.name, label: file.about, mimeType: file.type, url: previews[file],
                removeLabel: words(.astryxThumbnailRemove, ["label": .string(file.name)])
              ) { remove(upload) }
            }
          }
        }
      }
      MediaPicker(
        accept: field.accept, most: max(1, question.max - uploads.count),
        label: [
          slot?.label ?? question.label, words(field.accept.isEmpty ? .askNoFiles : .askDropFiles),
        ]
        .joined(separator: ", ")
      ) { picked in
        unread[slot?.id ?? ""] = picked.trouble
        if !picked.files.isEmpty { field.upload(picked.files, slot?.id) }
      }
      .disabled(isOff)
      if let unread = unread[slot?.id ?? ""] { AskNote(text: unread, isWrong: true) }
    }
  }

  private func remove(_ upload: Wire.MediaUploadValue) {
    let next = uploads.filter { $0 != upload }
    field.give(
      next.isEmpty
        ? nil : .mediaUpload(.init(questionId: question.id, mode: .answered, value: next)))
  }
}

/// A dashed box that takes files: by a press, or dropped on it.
private struct MediaPicker: View {
  let accept: [String]
  let most: Int
  let label: String
  let onFiles: (PickedFiles) -> Void
  @State private var opens: FileSource?
  @State private var isOver = false
  @Environment(\.isEnabled) private var isEnabled
  @Environment(\.drawsStill) private var isStill
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let kinds = FileKinds(accept: accept)
    Group {
      if isStill {
        face
      } else {
        Menu {
          ForEach(FileSource.available(kinds), id: \.self) { source in
            MenuRow(title: source.title, icon: source.icon) { opens = source }
          }
        } label: {
          face
        }
        .menuStyle(.button)
        .buttonStyle(PressableRowStyle())
        .menuIndicator(.hidden)
        .menuOrder(.fixed)
      }
    }
    .accessibilityLabel(label)
    .opacity(isEnabled ? 1 : 0.5)
    .whenLive {
      $0.onDrop(of: [.item], isTargeted: $isOver) { items in
        guard isEnabled else { return false }
        let files = items.filter(ComposerFiles.isFile)
        guard !files.isEmpty else { return false }
        Task {
          // The picker offers only what the profile takes. A drop can be anything.
          var read = await ComposerFiles.read(files).readable(kinds)
          read.files = Array(read.files.filter { kinds.takes($0.type) }.prefix(most))
          onFiles(read)
        }
        return true
      }
    }
    .modifier(FilePickers(opens: $opens, kinds: kinds, most: most, onFiles: onFiles))
  }

  private var face: some View {
    HStack(spacing: theme.space(2)) {
      IconView(.askAddImage).foregroundStyle(theme.colors.iconSecondary)
      AskNote(text: words(accept.isEmpty ? .askNoFiles : .askDropFiles))
    }
    .frame(maxWidth: .infinity, minHeight: 48)
    .modifier(RowSurface(fill: isOver ? .picked : .open))
  }
}
