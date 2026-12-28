import Foundation
import Testing

@testable import TheoremUI

@Suite struct SignInPageTests {
  @Test(arguments: [
    "https://accounts.example/auth", "HTTPS://accounts.example/auth", "http://localhost:9000/auth",
    "http://127.0.0.1:9000/auth", "http://[::1]:9000/auth",
  ])
  func opens(_ address: String) throws {
    #expect(try #require(URL(string: address)).isSignInPage)
  }

  /// Plain `http` can be read on its way, and another scheme opens another app.
  @Test(arguments: [
    "http://accounts.example/auth", "http://localhost.accounts.example/auth",
    "https:accounts.example/auth", "https:/accounts.example/auth", "myapp://auth",
    "javascript:alert(1)", "file:///etc/hosts", "/auth",
  ])
  func staysClosed(_ address: String) throws {
    #expect(!(try #require(URL(string: address)).isSignInPage))
  }
}
