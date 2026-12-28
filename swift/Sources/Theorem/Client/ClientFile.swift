import Foundation
import UniformTypeIdentifiers
import os

/// A file that a message, an answer or a host takes. A copy of it shares its bytes.
///
/// As JSON it is only a name for the bytes this app holds, so do not save it: save `data`.
public struct ClientFile: Hashable, Sendable, Identifiable {
  public let name: String
  /// The media type, such as `image/jpeg`.
  public let type: String
  public let lastModified: Date
  let held: HeldFile

  public var id: String { held.id }
  /// In bytes.
  public var size: Int { held.data.count }
  public var data: Data { held.data }

  public init(data: Data, name: String, type: String, lastModified: Date = .now) {
    (self.name, self.type, self.lastModified) = (name, type, lastModified)
    held = HeldFile(data)
  }

  /// Reads a file, also one that the person picked outside the app. Later changes to it, or its
  /// removal, do not reach this one. Its type is that of its name when `type` is left out.
  public init(contentsOf url: URL, name: String? = nil, type: String? = nil) throws {
    let isScoped = url.startAccessingSecurityScopedResource()
    defer { if isScoped { url.stopAccessingSecurityScopedResource() } }
    // why: A mapped file that another app cuts short ends this one, so a clone is mapped. It costs
    // no space, and its bytes last until the map goes, also after its name does.
    let files = FileManager.default
    let clone = files.temporaryDirectory.appending(path: "theorem-\(UUID().uuidString)")
    try files.copyItem(at: url, to: clone)
    defer { try? files.removeItem(at: clone) }
    let data = try Data(contentsOf: clone, options: .mappedIfSafe)
    let modified = try? url.resourceValues(forKeys: [.contentModificationDateKey])
    self.init(
      data: data, name: name ?? url.lastPathComponent,
      type: type ?? UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
        ?? "application/octet-stream",
      lastModified: modified?.contentModificationDate ?? .now)
  }

  public static func == (one: ClientFile, other: ClientFile) -> Bool { one.id == other.id }
  public func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

extension ClientFile: Codable {
  private enum Key: String, CodingKey {
    case mark = "$theorem"
    case id, name, type, size, lastModified
  }

  public func encode(to encoder: any Encoder) throws {
    // why: What is encoded may be all that is left of the file until its reader has it.
    HeldFiles.shared.send(held)
    var fields = encoder.container(keyedBy: Key.self)
    try fields.encode("file", forKey: .mark)
    try fields.encode(id, forKey: .id)
    try fields.encode(name, forKey: .name)
    try fields.encode(type, forKey: .type)
    try fields.encode(size, forKey: .size)
    try fields.encode((lastModified.timeIntervalSince1970 * 1000).rounded(), forKey: .lastModified)
  }

  public init(from decoder: any Decoder) throws {
    let fields = try decoder.container(keyedBy: Key.self)
    let id = try fields.decode(String.self, forKey: .id)
    name = try fields.decode(String.self, forKey: .name)
    type = try fields.decode(String.self, forKey: .type)
    let ms = try fields.decode(Double.self, forKey: .lastModified)
    lastModified = Date(timeIntervalSince1970: ms / 1000)
    guard let held = HeldFiles.shared.find(id) else {
      throw DecodingError.dataCorruptedError(
        forKey: .id, in: fields, debugDescription: "The file \(name) is no longer held")
    }
    self.held = held
  }
}

/// The bytes of a file, for as long as Swift or the core has the file.
final class HeldFile: Sendable {
  let id: String
  let data: Data

  init(_ data: Data) {
    (id, self.data) = (UUID().uuidString, data)
    HeldFiles.shared.add(self)
  }

  deinit { HeldFiles.shared.remove(id) }
}

/// Every file held now, by its id. All engines share it.
final class HeldFiles: Sendable {
  static let shared = HeldFiles()

  private struct Weak: Sendable { weak var file: HeldFile? }
  private struct State: Sendable {
    var files: [String: Weak] = [:]
    /// Files on their way into a core or out of one, and until when they are kept for that.
    var sent: [String: (file: HeldFile, until: ContinuousClock.Instant)] = [:]
    var isSweeping = false
  }

  /// How long a file that nothing else holds may take to reach its reader.
  private let travel: Duration
  private let state = OSAllocatedUnfairLock(initialState: State())

  init(travel: Duration = .seconds(30)) { self.travel = travel }

  func add(_ file: HeldFile) { state.withLock { $0.files[file.id] = Weak(file: file) } }
  func remove(_ id: String) { state.withLock { $0.files[id] = nil } }
  func find(_ id: String) -> HeldFile? { state.withLock { $0.files[id]?.file } }

  /// Keeps a file until it had time to reach the other side.
  func send(_ file: HeldFile) {
    let mustSweep = state.withLock { state in
      state.sent[file.id] = (file, .now + travel)
      defer { state.isSweeping = true }
      return !state.isSweeping
    }
    if mustSweep { sweepLater() }
  }

  private func sweepLater() {
    Task.detached(priority: .utility) { [self] in
      while true {
        try? await Task.sleep(for: travel)
        // why: A file that goes calls `remove`, which takes the lock, so it goes after the lock does.
        let (gone, isDone) = state.withLock { state in
          let gone = state.sent.filter { $0.value.until <= .now }
          for id in gone.keys { state.sent[id] = nil }
          state.isSweeping = !state.sent.isEmpty
          return (gone.values.map(\.file), state.sent.isEmpty)
        }
        withExtendedLifetime(gone) {}
        if isDone { return }
      }
    }
  }
}
