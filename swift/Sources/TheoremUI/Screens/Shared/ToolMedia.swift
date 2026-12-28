import Foundation
import Observation
import SwiftUI
import TheoremWire

/// Turns a file that a tool named into an address to load, such as a signed one. Nil when there is
/// none: the file then shows by its name. Without this, every such file shows by its name.
public typealias ResolveMedia = @Sendable (Client.ToolOutputRefPart) async -> URL?

/// The addresses of the files that tools named. Each is asked for once; one that gave no address is
/// asked for again the next time it shows.
@MainActor @Observable public final class ToolMediaAddresses {
  enum Address: Equatable {
    case asking, none
    case found(URL)
    var url: URL? { if case .found(let url) = self { url } else { nil } }
  }

  @ObservationIgnored private let resolve: ResolveMedia?
  private var known: [String: Address] = [:]

  public init(_ resolve: ResolveMedia? = nil) { self.resolve = resolve }

  private static func key(_ file: Client.ToolOutputRefPart) -> String {
    [file.type.rawValue, file.mimeType, file.uri].joined(separator: "\n")
  }

  /// What is known of the file now.
  func address(of file: Client.ToolOutputRefPart) -> Address {
    guard resolve != nil else { return .none }
    return known[Self.key(file)] ?? .asking
  }

  func find(_ files: [Client.ToolOutputRefPart]) async {
    guard let resolve else { return }
    await withTaskGroup(of: (String, URL?).self) { group in
      for file in files {
        let key = Self.key(file)
        if known[key]?.url != nil { continue }
        group.addTask { (key, await resolve(file)) }
      }
      for await (key, url) in group where !Task.isCancelled {
        known[key] = url.map(Address.found) ?? Address.none
      }
    }
  }
}

private struct ToolMediaKey: EnvironmentKey {
  static let defaultValue: ToolMediaAddresses? = nil
}

private struct ToolMediaShownKey: EnvironmentKey {
  static let defaultValue = Client.ToolMediaShown.sent
}

extension EnvironmentValues {
  var toolMediaAddresses: ToolMediaAddresses? {
    get { self[ToolMediaKey.self] }
    set { self[ToolMediaKey.self] = newValue }
  }
  /// Which files of tools show: those sent to the person, or also those only the model read.
  var toolMediaShown: Client.ToolMediaShown {
    get { self[ToolMediaShownKey.self] }
    set { self[ToolMediaShownKey.self] = newValue }
  }
}
