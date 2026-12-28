import SwiftUI
import TheoremWire

/// A file by its name, when nothing says where to load it.
struct MediaFileToken: View {
  let file: Client.ToolOutputRefPart

  var body: some View {
    FileToken(
      shared(file.uri) { try Client.mediaFileName(file.uri) }, detail: file.mimeType,
      icon: .file(ofType: file.mimeType))
  }
}

/// A file a tool sent that is no picture or video: a clip to play, or its name.
struct ReferencedMedia: View {
  let file: Client.ToolOutputRefPart
  @Environment(\.toolMediaAddresses) private var addresses

  var body: some View {
    Group {
      if file.mimeType.hasPrefix("audio/"), let url = addresses?.address(of: file).url {
        VoicePart(url: url, mimeType: file.mimeType, from: .assistant)
      } else {
        MediaFileToken(file: file)
      }
    }
    .task(id: file) { await addresses?.find([file]) }
  }
}

/// One file of a gallery: bytes at hand, or a saved file to find.
struct GalleryFile: Identifiable, Hashable {
  let id: String
  let mimeType: String
  var url: URL?
  var reference: Client.ToolOutputRefPart?
  /// What bytes at hand show. A saved file says it in `reference`.
  var shows: String?
  /// The name of a file that the person sent.
  var name: String?
  /// Whether a model made it, rather than a tool or the person.
  var isGenerated = false

  var isImage: Bool { mimeType.hasPrefix("image/") }

  @MainActor func item(at addresses: ToolMediaAddresses?) -> MediaItem {
    let said = name ?? description ?? kindName
    let saved = reference.map { file in
      shared(file.uri) { try Client.mediaFileName(file.uri) }
    }
    return MediaItem(
      id: id, kind: isImage ? .image : .video,
      url: url ?? reference.flatMap { addresses?.address(of: $0).url }, mimeType: mimeType,
      name: said, label: said, fallback: name ?? saved ?? kindName, caption: name)
  }

  /// What the reply says that the file shows.
  var description: String? {
    guard let said = reference?.description ?? shows else { return nil }
    let trimmed = said.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? nil : trimmed
  }

  @MainActor private var kindName: String {
    if isGenerated {
      return words(isImage ? .transcriptGeneratedImage : .transcriptGeneratedVideo)
    }
    return words(isImage ? .transcriptImage : .transcriptVideo)
  }
}

extension GalleryFile {
  init(_ file: Client.ToolOutputRefPart, id: String) {
    self.init(id: id, mimeType: file.mimeType, reference: file)
  }
}

/// Pictures and videos shown together. One viewer walks them all.
struct MediaGallery: View {
  let files: [GalleryFile]
  var alignment = HorizontalAlignment.leading
  @State private var open: Int?
  @Environment(\.toolMediaAddresses) private var addresses
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let items = files.map { $0.item(at: addresses) }
    let pictures = items.filter { $0.kind == .image }
    let videos = items.filter { $0.kind == .video }
    let shown = items.filter { $0.url != nil }
    VStack(alignment: alignment, spacing: theme.space(2)) {
      if !pictures.isEmpty {
        PictureGroup(pictures, alignment: alignment) { index in
          open = shown.firstIndex { $0.id == pictures[index].id }
        }
      }
      if !videos.isEmpty {
        FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
          ForEach(videos) { video in
            GalleryVideo(item: video) { open = shown.firstIndex { $0.id == video.id } }
          }
        }
      }
    }
    .screenMediaViewer(shown, index: $open)
    .task(id: files) { await addresses?.find(files.compactMap(\.reference)) }
  }
}

/// A video as a small square that opens it, or its name until it can be shown.
struct GalleryVideo: View {
  let item: MediaItem
  let onOpen: () -> Void

  var body: some View {
    if let url = item.url {
      FileTile(
        name: item.label, label: item.mimeType ?? "", mimeType: item.mimeType, url: url,
        onOpen: onOpen)
    } else {
      FileToken(item.fallback, detail: item.mimeType, icon: item.icon)
    }
  }
}
