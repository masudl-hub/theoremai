import Foundation
import Testing
import Theorem

@testable import TheoremUI

@Suite struct PickedFilesTests {
  @Test @MainActor func aFileThatCannotBeReadIsNamed() async throws {
    let folder = FileManager.default.temporaryDirectory
    let there = folder.appending(path: "\(UUID().uuidString).txt")
    try Data("words".utf8).write(to: there)
    defer { try? FileManager.default.removeItem(at: there) }

    let picked = await ComposerFiles.read([there, folder.appending(path: "gone.pdf")])
    #expect(picked.files.map(\.name) == [there.lastPathComponent])
    #expect(picked.unread == ["gone.pdf"])
    #expect(picked.trouble == "gone.pdf couldn't be read.")

    let whole = await ComposerFiles.read([there])
    #expect(whole.trouble == nil)
  }

  @Test @MainActor func aDroppedFileThatCannotBeReadIsNamed() async {
    let gone = NSItemProvider()
    gone.suggestedName = "photo"
    gone.registerFileRepresentation(
      forTypeIdentifier: "public.png", fileOptions: [], visibility: .all
    ) { done in
      done(nil, false, CocoaError(.fileReadNoSuchFile))
      return nil
    }
    let picked = await ComposerFiles.read([gone])
    #expect(picked.files.isEmpty)
    #expect(picked.unread == ["photo"])
  }

  @Test @MainActor func filesThatAreNotTakenAreNamed() {
    let files = [("a.png", "image/png"), ("b.pdf", "application/pdf"), ("c.png", "image/png")].map {
      ClientFile(data: Data(), name: $0.0, type: $0.1)
    }
    let kinds = FileKinds(accept: ["image/*"])
    let taken = PickedFiles(files: files).taken(kinds, most: 1)
    #expect(taken.files.map(\.name) == ["a.png"])
    #expect(taken.refusals.count == 2 && taken.trouble?.contains("b.pdf") == true)
    #expect(PickedFiles(files: [files[0]]).taken(kinds, most: 1).trouble == nil)
  }
}
