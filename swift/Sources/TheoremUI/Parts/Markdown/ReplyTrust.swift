import SwiftUI

/// The hosts whose pictures a reply can load by itself.
///
/// The address of a picture can carry words of the conversation to its host, and text that a model
/// read can make it write such an address.
public enum PictureHosts: Sendable, Hashable {
  /// Every host, as on the web.
  case any
  /// These hosts, such as `cdn.example.com`. A picture on another host loads when the person taps it.
  case only(Set<String>)

  func allow(_ url: URL) -> Bool {
    guard case .only(let hosts) = self else { return true }
    guard let host = url.host()?.lowercased() else { return false }
    return hosts.contains { $0.lowercased() == host }
  }
}

enum LinkSchemes {
  /// What a link can open unless the app names more.
  static let usual: Set<String> = ["http", "https", "mailto", "tel"]
}

private struct LinkSchemesKey: EnvironmentKey {
  static let defaultValue = LinkSchemes.usual
}

private struct PictureHostsKey: EnvironmentKey {
  static let defaultValue = PictureHosts.only([])
}

extension EnvironmentValues {
  var linkSchemes: Set<String> {
    get { self[LinkSchemesKey.self] }
    set { self[LinkSchemesKey.self] = newValue }
  }
  var pictureHosts: PictureHosts {
    get { self[PictureHostsKey.self] }
    set { self[PictureHostsKey.self] = newValue }
  }
}

extension View {
  /// Lets links in a reply open these schemes too, such as `myapp`. Web, mail and phone links
  /// always work. A link with another scheme shows as plain text.
  public func theoremLinks(alsoOpen schemes: Set<String>) -> some View {
    environment(\.linkSchemes, LinkSchemes.usual.union(schemes.map { $0.lowercased() }))
  }

  /// Says which hosts the pictures in a reply's text can load from by themselves. Without it, each
  /// picture loads when the person taps it. Pictures that a tool returns always load.
  public func theoremPictures(from hosts: PictureHosts) -> some View {
    environment(\.pictureHosts, hosts)
  }
}

extension Set<String> {
  /// Whether a link may open `url`. An address with no scheme is for the app to read.
  func opens(_ url: URL) -> Bool {
    guard let scheme = url.scheme?.lowercased() else { return true }
    return contains(scheme)
  }
}
