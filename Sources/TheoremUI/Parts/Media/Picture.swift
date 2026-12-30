import ImageIO
import SwiftUI

/// A decoded picture: one frame, or the frames of an animation.
struct Picture: Sendable {
  let frames: [CGImage]
  /// How long each frame shows, in seconds.
  let delays: [Double]
  /// The size the file says it has, in pixels.
  let size: CGSize

  var duration: Double { delays.reduce(0, +) }

  init(image: CGImage) {
    frames = [image]
    delays = [0]
    size = CGSize(width: image.width, height: image.height)
  }

  /// Reads `data`, no larger than `side` pixels. Nil where it is no picture.
  init?(data: Data, side: CGFloat = 2048) {
    let options = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithData(data as CFData, options) else { return nil }
    let count = CGImageSourceGetCount(source)
    guard count > 0 else { return nil }
    let kept = min(count, 150)
    let limit = kept > 1 ? min(side, 640) : side
    let read =
      [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceShouldCacheImmediately: true,
        kCGImageSourceThumbnailMaxPixelSize: limit,
      ] as CFDictionary
    var frames: [CGImage] = []
    var delays: [Double] = []
    for index in 0..<kept {
      guard let frame = CGImageSourceCreateThumbnailAtIndex(source, index, read) else { continue }
      frames.append(frame)
      delays.append(Self.delay(of: source, at: index))
      // Only an animation has delays. The pages of another file are not frames.
      if index == 0, delays[0] == 0 { break }
    }
    guard let first = frames.first else { return nil }
    self.frames = frames
    self.delays = delays
    size = Self.size(of: source) ?? CGSize(width: first.width, height: first.height)
  }

  private init(_ picture: Picture, size: CGSize) {
    frames = picture.frames
    delays = picture.delays
    self.size = size
  }

  /// The same picture, for a file that gives another size than its pixels.
  func sized(_ size: CGSize) -> Picture { Picture(self, size: size) }

  func frame(at time: Double) -> CGImage {
    guard frames.count > 1, duration > 0 else { return frames[0] }
    var left = time.truncatingRemainder(dividingBy: duration)
    for (index, delay) in delays.enumerated() {
      left -= delay
      if left < 0 { return frames[index] }
    }
    return frames[frames.count - 1]
  }

  private static func size(of source: CGImageSource) -> CGSize? {
    guard
      let values = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = values[kCGImagePropertyPixelWidth] as? CGFloat,
      let height = values[kCGImagePropertyPixelHeight] as? CGFloat
    else { return nil }
    let turn = values[kCGImagePropertyOrientation] as? Int ?? 1
    return turn >= 5 ? CGSize(width: height, height: width) : CGSize(width: width, height: height)
  }

  private static func delay(of source: CGImageSource, at index: Int) -> Double {
    guard let values = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any]
    else { return 0 }
    let kinds: [(CFString, CFString)] = [
      (kCGImagePropertyGIFDictionary, kCGImagePropertyGIFUnclampedDelayTime),
      (kCGImagePropertyPNGDictionary, kCGImagePropertyAPNGUnclampedDelayTime),
      (kCGImagePropertyWebPDictionary, kCGImagePropertyWebPUnclampedDelayTime),
    ]
    for (kind, key) in kinds {
      if let delay = (values[kind] as? [CFString: Any])?[key] as? Double {
        return delay < 0.011 ? 0.1 : delay
      }
    }
    return 0
  }
}

/// Fetches the bytes of a picture.
public typealias PictureFetch = @Sendable (URL) async throws -> Data

private struct PictureFetchKey: EnvironmentKey {
  static let defaultValue: PictureFetch = { url in
    if url.scheme == "data" || url.isFileURL { return try Data(contentsOf: url) }
    // To a file, so that a huge reply does not fill the memory.
    let (file, response) = try await URLSession.shared.download(from: url)
    defer { try? FileManager.default.removeItem(at: file) }
    if let status = (response as? HTTPURLResponse)?.statusCode, !(200..<300).contains(status) {
      throw URLError(.badServerResponse)
    }
    let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
    guard size <= 64 << 20 else { throw URLError(.dataLengthExceedsMaximum) }
    return try Data(contentsOf: file)
  }
}

extension EnvironmentValues {
  /// How pictures are fetched. An app replaces it to add a header or a cache of its own.
  ///
  /// It gets the address of every picture, those that a model wrote included. Check the host before
  /// you add a token.
  public var theoremPictureFetch: PictureFetch {
    get { self[PictureFetchKey.self] }
    set { self[PictureFetchKey.self] = newValue }
  }
}

/// Pictures that were read, kept until memory runs short.
@MainActor final class PictureCache {
  static let shared = PictureCache()

  private final class Entry {
    let picture: Picture
    init(_ picture: Picture) { self.picture = picture }
  }

  private let entries = NSCache<NSURL, Entry>()

  init() { entries.totalCostLimit = 128 << 20 }

  func picture(at url: URL) -> Picture? { entries.object(forKey: url as NSURL)?.picture }

  func keep(_ picture: Picture, at url: URL) {
    let bytes = picture.frames.reduce(0) { $0 + $1.bytesPerRow * $1.height }
    entries.setObject(Entry(picture), forKey: url as NSURL, cost: bytes)
  }

  func load(_ url: URL, fetch: PictureFetch) async throws -> Picture {
    if let picture = picture(at: url) { return picture }
    let data = try await fetch(url)
    var picture = await Task.detached(priority: .userInitiated) { Picture(data: data) }.value
    if picture == nil, VectorPicture.reads(data) { picture = await VectorPicture.picture(of: data) }
    guard let picture else { throw URLError(.cannotDecodeContentData) }
    keep(picture, at: url)
    return picture
  }
}

/// How far a picture has come.
enum PictureState {
  case loading, failed
  case loaded(Picture)
}

/// A picture that fills the size it is given, moving where it is an animation.
struct PictureFace: View {
  let picture: Picture
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    if picture.frames.count > 1, !reducesMotion {
      let step = max(1.0 / 30, picture.delays.min() ?? 0.1)
      TimelineView(.animation(minimumInterval: step)) { context in
        image(picture.frame(at: context.date.timeIntervalSinceReferenceDate))
      }
    } else {
      image(picture.frames[0])
    }
  }

  private func image(_ frame: CGImage) -> some View {
    Image(decorative: frame, scale: 1).resizable().interpolation(.high)
  }
}
