import AVFoundation
import CryptoKit
import SwiftUI
import UniformTypeIdentifiers

/// Finds an address that the system's player can open.
enum PlayableMedia {
  /// The address itself, or a temporary file with the bytes of a `data:` address.
  static func url(for url: URL, mimeType: String?) async throws -> URL {
    guard url.scheme == "data" else { return url }
    return try await Task.detached(priority: .userInitiated) {
      try file(for: url, mimeType: mimeType)
    }.value
  }

  static func file(for url: URL, mimeType: String?) throws -> URL {
    let data = try Data(contentsOf: url)
    guard !data.isEmpty else { throw URLError(.zeroByteResource) }
    let name = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    let folder = FileManager.default.temporaryDirectory.appending(path: "theorem-media")
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appending(path: name).appendingPathExtension(
      fileExtension(for: mimeType ?? type(of: url)))
    if !FileManager.default.fileExists(atPath: file.path) {
      try data.write(to: file, options: .atomic)
    }
    return file
  }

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
      let playable = try await PlayableMedia.url(for: url, mimeType: mimeType)
      guard source == url, !Task.isCancelled else { return }
      watch(AVPlayer(url: playable))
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
    let playable = try await PlayableMedia.url(for: url, mimeType: mimeType)
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: playable))
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 1280, height: 1280)
    return Picture(image: try await generator.image(at: .zero).image)
  }
}
