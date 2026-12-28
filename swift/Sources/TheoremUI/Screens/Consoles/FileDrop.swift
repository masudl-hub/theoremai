import SwiftUI
import Theorem
import TheoremWire
import UniformTypeIdentifiers

/// Asks for files, from a menu or dropped. It hands over only files of a type in `accept`, and says
/// when it leaves one out.
struct FileDrop: View {
  let label: String
  let hint: String
  let accept: [String]
  var hasMany = false
  /// What is wrong with the files that came last.
  var error: String?
  let onFiles: @MainActor ([ClientFile]) -> Void
  @State private var opens: FileSource?
  @State private var isOver = false
  @State private var refused: String?
  /// Says which files could not be read, such as one that is still in iCloud.
  @State private var trouble: String?
  @Environment(\.drawsStill) private var isStill
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let kinds = FileKinds(accept: accept)
    VStack(alignment: .leading, spacing: theme.space(1)) {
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
      .accessibilityHint(hint == label ? "" : hint)
      if let shown = refused.map({
        words(.astryxFileInputErrorInvalidType, ["fileName": .string($0)])
      })
        ?? trouble ?? error
      {
        FieldError(text: shown)
      }
    }
    .whenLive {
      $0.onDrop(of: [.item], isTargeted: $isOver) { items in
        let files = items.filter(ComposerFiles.isFile)
        guard !files.isEmpty else { return false }
        Task { take(await ComposerFiles.read(files).readable(kinds)) }
        return true
      }
    }
    .modifier(FilePickers(opens: $opens, kinds: kinds, most: hasMany ? 100 : 1, onFiles: take))
  }

  private var face: some View {
    HStack(spacing: theme.space(2)) {
      IconView(.askAddImage).foregroundStyle(theme.colors.iconSecondary)
      AskNote(text: hint)
    }
    .frame(maxWidth: .infinity, minHeight: 48)
    .modifier(RowSurface(fill: isOver ? .picked : .open))
  }

  private func take(_ given: PickedFiles) {
    let picked = hasMany ? given.files : Array(given.files.prefix(1))
    let taken = picked.filter { Self.takes($0, accept: accept) }
    refused = picked.first { !Self.takes($0, accept: accept) }?.name
    trouble = given.trouble
    if !taken.isEmpty { onFiles(taken) }
  }

  /// Whether `accept` names the file's type or the end of its name.
  static func takes(_ file: ClientFile, accept: [String]) -> Bool {
    let name = file.name.lowercased()
    return FileKinds(accept: accept).takes(file.type)
      || accept.contains { $0.hasPrefix(".") && name.hasSuffix($0.lowercased()) }
  }
}

/// Asks for images that a decision can be sent, and reads them.
struct ImageDrop: View {
  let label: String
  let hint: String
  var hasMany = false
  let onImages: @MainActor ([(file: ClientFile, image: Client.DecisionAsset)]) -> Void
  @State private var refused: String?

  var body: some View {
    FileDrop(
      label: label, hint: hint,
      accept: shared("") { try Client.imageAccept }.split(separator: ",").map {
        $0.trimmingCharacters(in: .whitespaces)
      },
      hasMany: hasMany,
      error: refused.map { words(.decisionImageBad, ["file": .string($0)]) },
      onFiles: read)
  }

  private func read(_ files: [ClientFile]) {
    refused = nil
    Task {
      var held: [(file: ClientFile, image: Client.DecisionAsset)] = []
      for file in files {
        if let image = try? await Client.readImage(file) {
          held.append((file, image))
        } else {
          refused = file.name
        }
      }
      if !held.isEmpty { onImages(held) }
    }
  }
}
