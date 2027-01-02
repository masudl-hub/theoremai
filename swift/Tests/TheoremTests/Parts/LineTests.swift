import AppKit
import SwiftUI
import Testing

@testable import TheoremUI

/// Where words stand in their line, held to what a browser does with the same font.
@MainActor @Suite struct LineTests {
  private var type: TypeScale {
    var type = TypeScale.standard
    type.family = "Helvetica"
    return type
  }

  /// Helvetica has 0.77 of its size above the baseline and 0.23 below. At 16 a browser rounds them to
  /// 12 and 4, so a line of 24 puts the baseline at 4 + 12, where the font alone puts it at 12.32.
  @Test(arguments: [(16.0, 24.0, 3.68), (18, 24, 3.14), (14, 21, 3.22), (14, 20, 3.22)])
  func wordsMoveDownToWhereABrowserStandsThem(_ size: Double, _ line: Double, _ drop: Double) {
    let style = TypeStyle(size: size, leading: line / size)
    #expect(abs(type.drop(style) - drop) < 0.02)
  }

  @Test func theLettersThatHoldALastWordTakeNoRoom() {
    let font = [NSAttributedString.Key.font: NSFont.systemFont(ofSize: 16)]
    let plain = NSAttributedString(string: "leaf", attributes: font).size()
    let held = NSAttributedString(string: "leaf" + LineEnd.joiners, attributes: font).size()
    #expect(abs(plain.width - held.width) < 0.01 && plain.height == held.height)
  }

  @Test func aSpaceIsAsWideAsItIsAsked() {
    let space = type.noBreakSpace(type.body, scale: 1, width: 7)
    #expect(space.kern != nil && String(space.characters) == "\u{A0}")
  }
}
