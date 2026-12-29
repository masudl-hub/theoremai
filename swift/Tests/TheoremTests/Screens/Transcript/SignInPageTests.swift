import Foundation
import Testing

@testable import Theorem

@MainActor @Suite struct SignInPageTests {
  @Test(arguments: [
    "https://accounts.example/auth", "HTTPS://accounts.example/auth", "http://localhost:9000/auth",
    "http://127.0.0.1:9000/auth", "http://[::1]:9000/auth",
  ])
  func opens(_ address: String) throws {
    #expect(try Client.signInPage(address) != nil)
  }

  /// Plain `http` can be read on its way, and another scheme opens another app.
  @Test(arguments: [
    "http://accounts.example/auth", "http://localhost.accounts.example/auth",
    "https:accounts.example/auth", "https:/accounts.example/auth", "myapp://auth",
    "javascript:alert(1)", "file:///etc/hosts", "/auth",
  ])
  func staysClosed(_ address: String) throws {
    #expect(try Client.signInPage(address) == nil)
  }

  /// One answer goes at a time, and a key has to be there.
  @Test func aButtonIsOffWhileItCanDoNothing() throws {
    let key = Client.SignInKeyField(name: "Key", placeholder: "")
    #expect(try !Client.signInButtons(.init(key: key), typed: " ").canSignIn)
    #expect(try Client.signInButtons(.init(key: key), typed: "k").canSignIn)
    #expect(try !Client.signInButtons(.init(), typed: "k").canSignIn)
    let sending = try Client.signInButtons(.init(key: key), typed: "k", answering: .deny)
    #expect(!sending.canSignIn && !sending.canDecline)
  }
}
