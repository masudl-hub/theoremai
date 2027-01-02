import CoreTransferable
import ImageIO
import SwiftUI
import Theorem
import TheoremWire
import UniformTypeIdentifiers

/// The kinds of file a profile takes, for the system's pickers.
struct FileKinds: Equatable {
  let accept: [String]

  var types: [UTType] {
    let types = accept.compactMap(Self.type)
    return types.isEmpty ? [.item] : types
  }

  private static func type(_ mime: String) -> UTType? {
    switch mime.lowercased() {
    case "image/*": .image
    case "video/*": .movie
    case "audio/*": .audio
    case "text/*": .text
    case "*/*": .item
    case let one where one.hasPrefix("."): UTType(filenameExtension: String(one.dropFirst()))
    case let one: UTType(mimeType: one)
    }
  }

  var hasImages: Bool { has("image/") }
  var hasVideos: Bool { has("video/") }

  private func has(_ start: String) -> Bool {
    accept.contains { $0 == "*/*" || $0.lowercased().hasPrefix(start) }
  }

  func takes(_ mime: String) -> Bool {
    let mime = mime.lowercased()
    return accept.contains { one in
      let one = one.lowercased()
      return one == "*/*" || one == mime
        || (one.hasSuffix("/*") && mime.hasPrefix(one.dropLast()))
    }
  }

  /// The file, or a JPEG of it where the profile takes no photo in the camera's own format. A web
  /// page gets the same from its browser.
  nonisolated func readable(_ file: ClientFile) -> ClientFile {
    guard ["image/heic", "image/heif"].contains(file.type.lowercased()), !takes(file.type),
      takes("image/jpeg"),
      let source = CGImageSourceCreateWithData(file.data as CFData, nil)
    else { return file }
    let data = NSMutableData()
    guard
      let end = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)
    else { return file }
    let quality = [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary
    CGImageDestinationAddImageFromSource(end, source, 0, quality)
    guard CGImageDestinationFinalize(end) else { return file }
    let name = (file.name as NSString).deletingPathExtension + ".jpg"
    return ClientFile(
      data: data as Data, name: name, type: "image/jpeg", lastModified: file.lastModified)
  }
}

/// What a pick, a paste or a drop gave.
struct PickedFiles: Sendable {
  var files: [ClientFile] = []
  /// The names of those that could not be read, such as one that is still in iCloud.
  var unread: [String] = []
  /// Why some of those that were read were not taken.
  var refusals: [String] = []

  /// Says which could not be read or taken, or `nil`.
  @MainActor var trouble: String? {
    var said = refusals
    if !unread.isEmpty {
      said.insert(
        words(.embeddingUnreadable, ["name": .string(unread.joined(separator: ", "))]), at: 0)
    }
    return said.isEmpty ? nil : said.joined(separator: " ")
  }

  /// Those of a kind that is asked for, up to `most`, with a word on the others.
  @MainActor func taken(_ kinds: FileKinds, most: Int) -> PickedFiles {
    var taken = self
    taken.files = files.filter { file in
      if kinds.takes(file.type) { return true }
      taken.refusals.append(
        words(.astryxFileInputErrorInvalidType, ["fileName": .string(file.name)]))
      return false
    }
    if taken.files.count > most {
      taken.files = Array(taken.files.prefix(most))
      taken.refusals.append(words(.astryxFileInputErrorMaxFiles, ["maxFiles": .int(most)]))
    }
    return taken
  }

  func readable(_ kinds: FileKinds) -> PickedFiles {
    PickedFiles(files: files.map(kinds.readable), unread: unread)
  }

  mutating func add(_ file: ClientFile?, name: @autoclosure () -> String) {
    if let file { files.append(file) } else { unread.append(name()) }
  }
}

extension UTType? {
  /// Names a file without a name by its kind, in the words of the system.
  var kindName: String { self?.localizedDescription ?? UTType.data.localizedDescription ?? "" }
}

/// Reads files that were picked, pasted or dropped.
enum ComposerFiles {
  static func isFile(_ item: NSItemProvider) -> Bool { type(of: item) != nil }

  private static func type(of item: NSItemProvider) -> UTType? {
    let types = item.registeredTypeIdentifiers.compactMap { UTType($0) }
    if types.contains(.fileURL) { return .fileURL }
    // Text and links that are dragged are words, not files.
    return types.first {
      $0.conforms(to: .data) && !$0.conforms(to: .url)
        && !($0.conforms(to: .text) && item.suggestedName == nil)
    }
  }

  @MainActor static func read(_ items: [NSItemProvider]) async -> PickedFiles {
    var picked = PickedFiles()
    for item in items where isFile(item) {
      picked.add(await read(item), name: item.suggestedName ?? type(of: item).kindName)
    }
    return picked
  }

  @MainActor private static func read(_ item: NSItemProvider) async -> ClientFile? {
    guard let type = type(of: item) else { return nil }
    let name = item.suggestedName
    return await withCheckedContinuation { done in
      if type == .fileURL {
        _ = item.loadObject(ofClass: URL.self) { url, _ in
          done.resume(returning: url.flatMap { try? ClientFile(contentsOf: $0) })
        }
        return
      }
      item.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
        done.resume(returning: url.flatMap { file(at: $0, type: type, name: name) })
      }
    }
  }

  /// The file at `url`, whose name is a random one when the system wrote it.
  static func file(at url: URL, type: UTType, name: String?) -> ClientFile? {
    var name = name ?? url.lastPathComponent
    if (name as NSString).pathExtension.isEmpty, let end = type.preferredFilenameExtension {
      name += ".\(end)"
    }
    return try? ClientFile(contentsOf: url, name: name, type: type.preferredMIMEType)
  }

  static func read(_ urls: [URL]) async -> PickedFiles {
    await Task.detached {
      var picked = PickedFiles()
      for url in urls { picked.add(try? ClientFile(contentsOf: url), name: url.lastPathComponent) }
      return picked
    }.value
  }
}

/// A photo or a video from the person's library.
struct LibraryFile: Transferable {
  let file: ClientFile

  static var transferRepresentation: some TransferRepresentation {
    FileRepresentation(importedContentType: .movie) { try LibraryFile($0) }
    FileRepresentation(importedContentType: .image) { try LibraryFile($0) }
  }

  private init(_ received: ReceivedTransferredFile) throws {
    file = try ClientFile(contentsOf: received.file)
  }
}

/// The places on this device that files come from.
@MainActor enum FileSource: Hashable, CaseIterable {
  case library, camera, files

  static func available(_ kinds: FileKinds) -> [FileSource] {
    allCases.filter { source in
      switch source {
      case .library: kinds.hasImages || kinds.hasVideos
      case .camera: kinds.hasImages && CameraSheet.isAvailable
      case .files: true
      }
    }
  }

  var title: String {
    switch self {
    case .library: words(.capturePageLibrary)
    case .camera: words(.capturePagePhoto)
    case .files: words(.composerAttachThisDevice)
    }
  }

  var icon: TheoremIcon {
    switch self {
    case .library: .fileImage
    case .camera: .camera
    case .files: .attachThisDevice
    }
  }
}

/// Asks the person for files: the button, its menu, and what each choice opens.
struct AttachButton: View {
  let kinds: FileKinds
  /// The words and the press of the choice of another device.
  var anotherDevice: (title: String, open: () -> Void)?
  let onFiles: @MainActor (PickedFiles) -> Void
  @State private var opens: FileSource?
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    let label = words(.composerAttach)
    let sources = FileSource.available(kinds)
    Group {
      if sources.count == 1, let only = sources.first, anotherDevice == nil {
        Button {
          opens = only
        } label: {
          IconView(.attach)
        }
        .buttonStyle(RoundStyle())
        .accessibilityLabel(label)
        .help(label)
      } else {
        ComposerMenu(label: label) {
          ForEach(sources, id: \.self) { source in
            MenuRow(title: source.title, icon: source.icon) { opens = source }
          }
          if let anotherDevice {
            MenuRow(
              title: anotherDevice.title, icon: .anotherDevice, action: anotherDevice.open)
          }
        } face: {
          IconView(.attach)
        }
      }
    }
    .opacity(isEnabled ? 1 : 0.5)
    .modifier(FilePickers(opens: $opens, kinds: kinds, onFiles: onFiles))
  }
}
