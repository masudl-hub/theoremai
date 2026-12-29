import Foundation
import Testing

@testable import TheoremUI

@MainActor @Suite struct FieldTests {
  @Test func aNumberOutsideTheRangeCountsAsTheNearestEnd() {
    let range = NumberRange(minimum: 2, maximum: 5)
    #expect([1, 3, 9].map { range.nearest(to: $0) } == [2, 3, 5])
    #expect(range.accepted(9) == nil && range.accepted(5) == 5 && range.accepted(nil) == nil)
    let whole = NumberRange(isInteger: true, minimum: 1.5, maximum: 4.5)
    #expect(whole.nearest(to: 0) == 2 && whole.nearest(to: 9) == 4 && whole.nearest(to: 2.5) == nil)
    #expect(NumberRange(minimum: 5, maximum: 2).nearest(to: 3) == nil)
  }

  @Test func aNumberIsReadAndWrittenInTheReadersLanguage() {
    let german = NumberReader(locale: Locale(identifier: "de_DE"))
    #expect(german.number("1,5") == 1.5 && german.text(1.5) == "1,5")
    #expect(german.number("") == nil && german.number("-") == nil)
  }

  @Test func aWordIsInTheListInAnyCase() {
    #expect(TokensField.holds("Fern", in: ["moss", " fern "]))
    #expect(!TokensField.holds("Fern", in: ["ferns"]))
  }
}
