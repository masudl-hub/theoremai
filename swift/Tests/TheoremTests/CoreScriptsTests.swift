import Foundation
import Testing

@testable import Theorem

@Test func theCoreScriptsAreInThePackage() throws {
  for url in CoreScripts.all { #expect(try Data(contentsOf: url).count > 10_000) }
}
