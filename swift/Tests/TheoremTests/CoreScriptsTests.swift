import Foundation
import Testing

@testable import Theorem

@Test func theCoreScriptsAreInThePackage() throws {
  for url in CoreScripts.all { #expect(try Data(contentsOf: url).count > 10_000) }
}

/// The scripts are built and not kept in git, so every other test could run an old core and pass.
@Test(.enabled(if: RealServer.isHere, "needs the Theorem repo"))
func theCoreScriptsAreWhatTheCodeMakesNow() async throws {
  let (status, said) = try await RealServer.run(["run", "-A", "scripts/swift-bundle.ts", "--check"])
  #expect(status == 0, "\(said)")
}
