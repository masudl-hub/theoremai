import AuthenticationServices
import SwiftUI

/// A page where the person signs in to what a tool needs.
public struct SignInRequest: Hashable, Sendable {
  /// The service's own page.
  public let url: URL
  /// The service, as the card names it.
  public let service: String
  /// Where the host keeps this sign-in.
  public let slot: String
}

typealias SignInOpener = @MainActor (SignInRequest) async -> Bool

private struct SignInOpenerKey: EnvironmentKey {
  static let defaultValue: SignInOpener? = nil
}

private struct SignInSchemeKey: EnvironmentKey {
  static let defaultValue: String? = nil
}

extension EnvironmentValues {
  var signInOpener: SignInOpener? {
    get { self[SignInOpenerKey.self] }
    set { self[SignInOpenerKey.self] = newValue }
  }
  var signInScheme: String? {
    get { self[SignInSchemeKey.self] }
    set { self[SignInSchemeKey.self] = newValue }
  }
}

extension View {
  /// Says how the system's sign-in sheet knows that the person signed in: the page that saves the
  /// sign-in on your server then opens an address with this scheme, such as `myapp://signed-in`.
  /// Without it, the sheet still opens, but closing it never counts as signed in.
  public func theoremSignInCallback(scheme: String) -> some View {
    environment(\.signInScheme, scheme)
  }

  /// Opens sign-in pages your own way, in place of the system's sheet. Return `true` once your
  /// server has saved the sign-in, and `false` when the person gave up.
  public func theoremSignIn(
    _ open: @escaping @MainActor (SignInRequest) async -> Bool
  ) -> some View {
    environment(\.signInOpener, open)
  }
}

/// Opens a sign-in, and holds that one is open.
struct SignInAction<Content: View>: View {
  let request: SignInRequest?
  let onSignedIn: () -> Void
  @ViewBuilder let content: (_ isOpen: Bool, _ open: @escaping () -> Void) -> Content
  @State private var task: Task<Void, Never>?
  @Environment(\.signInOpener) private var opener
  @Environment(\.signInScheme) private var scheme
  @Environment(\.webAuthenticationSession) private var session

  var body: some View {
    content(task != nil, open)
      .onDisappear { task?.cancel() }
  }

  private func open() {
    guard let request, task == nil else { return }
    task = Task {
      let isSignedIn = await isSignedIn(request)
      if isSignedIn, !Task.isCancelled { onSignedIn() }
      task = nil
    }
  }

  private func isSignedIn(_ request: SignInRequest) async -> Bool {
    if let opener { return await opener(request) }
    do {
      let callback = try await session.authenticate(
        using: request.url, callbackURLScheme: scheme ?? Self.noScheme)
      return scheme != nil && !SignInCallback.isRefused(callback)
    } catch {
      return false
    }
  }

  // why: The sheet needs a scheme. No page opens this one.
  private static var noScheme: String { "theorem-no-callback" }
}

enum SignInCallback {
  /// Whether the callback carries OAuth's `error`, as when the person refused.
  static func isRefused(_ url: URL) -> Bool {
    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    return items.contains { $0.name == "error" }
  }
}
