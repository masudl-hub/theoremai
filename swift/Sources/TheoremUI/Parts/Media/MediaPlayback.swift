import AVFoundation
import SwiftUI
import UniformTypeIdentifiers

/// An address that the system's player can open. A file made for it goes when nothing holds this.
final class Playable: Sendable {
  let url: URL
  private let isOwn: Bool

  init(_ url: URL, isOwn: Bool = false) {
    self.url = url
    self.isOwn = isOwn
  }

  deinit {
    if isOwn { try? FileManager.default.removeItem(at: url) }
  }
}

enum PlayableMedia {
  /// The address itself, or a temporary file with the bytes of a `data:` address.
  static func open(_ url: URL, mimeType: String?) async throws -> Playable {
    guard url.scheme == "data" else { return Playable(url) }
    return try await Task.detached(priority: .userInitiated) {
      try file(for: url, mimeType: mimeType)
    }.value
  }

  static func file(for url: URL, mimeType: String?) throws -> Playable {
    let data = try Data(contentsOf: url)
    guard !data.isEmpty else { throw URLError(.zeroByteResource) }
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appending(path: UUID().uuidString).appendingPathExtension(
      fileExtension(for: mimeType ?? type(of: url)))
    #if os(iOS)
      // An open file stays readable, so a clip plays on when the phone locks.
      try data.write(to: file, options: [.atomic, .completeFileProtectionUnlessOpen])
    #else
      try data.write(to: file, options: .atomic)
    #endif
    return Playable(file, isOwn: true)
  }

  /// Emptied once per launch: an app that was ended left its files.
  private static let folder: URL = {
    let app = Bundle.main.bundleIdentifier ?? ProcessInfo.processInfo.processName
    let folder = FileManager.default.temporaryDirectory.appending(path: "theorem-media-\(app)")
    try? FileManager.default.removeItem(at: folder)
    return folder
  }()

  /// The type a `data:` address names.
  static func type(of url: URL) -> String? {
    let head = url.absoluteString.prefix(200).dropFirst("data:".count)
    let type = head.prefix { $0 != ";" && $0 != "," }
    return type.isEmpty ? nil : String(type)
  }

  private static func fileExtension(for mimeType: String?) -> String {
    guard let plain = mimeType?.split(separator: ";").first else { return "bin" }
    return UTType(mimeType: String(plain))?.preferredFilenameExtension ?? "bin"
  }
}

/// Plays one clip or video, and says whether it plays.
@MainActor @Observable final class MediaPlayback {
  private(set) var player: AVPlayer?
  private(set) var isPlaying = false
  private(set) var hasFailed = false
  @ObservationIgnored private var source: URL?
  @ObservationIgnored private var playable: Playable?
  @ObservationIgnored private var watches: [Task<Void, Never>] = []

  /// Opens `url`, ready to play. Does nothing where it is open already.
  func open(_ url: URL?, mimeType: String?) async {
    guard source != url || player == nil else { return }
    close()
    source = url
    guard let url else {
      hasFailed = true
      return
    }
    do {
      let playable = try await PlayableMedia.open(url, mimeType: mimeType)
      guard source == url, !Task.isCancelled else { return }
      self.playable = playable
      watch(AVPlayer(url: playable.url))
    } catch {
      if source == url { hasFailed = true }
    }
  }

  func toggle() {
    guard let player else { return }
    if isPlaying { player.pause() } else { player.play() }
  }

  func play() { player?.play() }

  func pause() { player?.pause() }

  func close() {
    for watch in watches { watch.cancel() }
    watches = []
    player?.pause()
    player = nil
    playable = nil
    source = nil
    isPlaying = false
    hasFailed = false
  }

  private func watch(_ player: AVPlayer) {
    self.player = player
    guard let item = player.currentItem else { return }
    watches = [
      Task { [weak self] in
        for await status in player.publisher(for: \.timeControlStatus).values {
          self?.isPlaying = status != .paused
        }
      },
      Task { [weak self] in
        for await status in item.publisher(for: \.status).values where status == .failed {
          self?.hasFailed = true
          self?.isPlaying = false
        }
      },
      Task {
        let ends = NotificationCenter.default.notifications(
          named: AVPlayerItem.didPlayToEndTimeNotification, object: item
        ).map { _ in true }
        for await _ in ends {
          player.pause()
          await player.seek(to: .zero)
        }
      },
    ]
  }
}

extension Picture {
  /// The first frame of a video.
  static func poster(of url: URL, mimeType: String?) async throws -> Picture {
    let playable = try await PlayableMedia.open(url, mimeType: mimeType)
    defer { withExtendedLifetime(playable) {} }
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: playable.url))
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 1280, height: 1280)
    return Picture(image: try await generator.image(at: .zero).image)
  }
}
