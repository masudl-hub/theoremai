import SwiftUI

/// A picture, a video or a clip, with the words that go with it.
public struct MediaItem: Identifiable, Sendable, Hashable {
  public enum Kind: Sendable, Hashable { case image, video, audio }

  public let id: String
  public var kind: Kind
  /// Where the bytes are: a web address, a file or a `data:` address. Nil while it is not known.
  public var url: URL?
  public var mimeType: String?
  /// What the picture shows, for VoiceOver.
  public var name: String
  /// What a tap on it does.
  public var label: String
  /// The words that stand in for it until it is read, and where it cannot be.
  public var fallback: String
  public var caption: String?

  public init(
    id: String, kind: Kind = .image, url: URL?, mimeType: String? = nil, name: String,
    label: String, fallback: String, caption: String? = nil
  ) {
    self.id = id
    self.kind = kind
    self.url = url
    self.mimeType = mimeType
    self.name = name
    self.label = label
    self.fallback = fallback
    self.caption = caption
  }

  var icon: TheoremIcon {
    switch kind {
    case .image: .fileImage
    case .video: .fileVideo
    case .audio: .fileAudio
    }
  }
}

extension TheoremIcon {
  /// The icon of a file of this type.
  public static func file(ofType mimeType: String?) -> TheoremIcon {
    switch mimeType?.split(separator: "/").first?.lowercased() {
    case "image": .fileImage
    case "video": .fileVideo
    case "audio": .fileAudio
    default: .fileDocument
    }
  }
}
