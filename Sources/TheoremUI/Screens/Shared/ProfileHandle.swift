import Foundation
import Theorem
import TheoremWire

extension Wire.ProfileInterface {
  /// The name that the profile goes by, or nil for a profile that this app does not know.
  var handle: String? {
    switch self {
    case .text(let profile): profile.identity.handle
    case .image(let profile): profile.identity.handle
    case .transcription(let profile): profile.identity.handle
    case .speech(let profile): profile.identity.handle
    case .live(let profile): profile.identity.handle
    case .unknown: nil
    }
  }
  /// The profile's own words for some of the lines.
  var lines: Client.Labels? {
    switch self {
    case .text(let profile): Client.Labels(profile: profile.labels)
    case .image(let profile): Client.Labels(profile: profile.labels)
    case .transcription(let profile): Client.Labels(profile: profile.labels)
    case .speech(let profile): Client.Labels(profile: profile.labels)
    case .live(let profile): Client.Labels(profile: profile.labels)
    case .unknown: nil
    }
  }
}

extension Client.Labels {
  /// A profile's own words, or nil where it has none.
  init?(profile labels: [String: String]) {
    guard !labels.isEmpty, let data = try? JSONEncoder().encode(labels),
      let read = try? JSONDecoder().decode(Self.self, from: data)
    else { return nil }
    self = read
  }
}
