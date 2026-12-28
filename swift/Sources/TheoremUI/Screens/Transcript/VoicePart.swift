import SwiftUI
import TheoremWire

/// A voice note, or the sound a tool gave back.
public struct ChatVoiceNote: Sendable {
  public enum Sender: Sendable { case user, assistant }
  public let url: URL
  public let mimeType: String?
  /// Who it comes from.
  public let sender: Sender
}

/// A voice note as the app's `voice` slot draws it, else as Theorem does.
struct VoicePart: View {
  let url: URL?
  let mimeType: String?
  let from: ChatVoiceNote.Sender
  @Environment(\.transcript) private var transcript

  var body: some View {
    if let slot = transcript.slots.voice, let url {
      slot(ChatVoiceNote(url: url, mimeType: mimeType, sender: from), AnyView(standard))
    } else {
      standard
    }
  }

  private var standard: some View {
    let name: JSONValue = .string(
      shared("") {
        try Client.voiceNoteName(mimeType.flatMap { try Client.voiceFormatFromMime($0) })
      })
    return VoiceNote(
      url: url, mimeType: mimeType,
      labels: VoiceNoteLabels(
        play: words(.voiceNotePlay, ["name": name]),
        pause: words(.voiceNotePause, ["name": name])))
  }
}

/// The address of media that came as bytes or as a link.
enum MediaSource {
  static func url(mimeType: String, data: String?, uri: String?) -> URL? {
    if let uri {
      // A saved message names no file of this device.
      return URL(string: uri).flatMap {
        ["http", "https", "data"].contains($0.scheme?.lowercased()) ? $0 : nil
      }
    }
    return data.flatMap { URL(string: "data:\(mimeType);base64,\($0)") }
  }
}
