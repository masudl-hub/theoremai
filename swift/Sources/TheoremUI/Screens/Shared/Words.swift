import Foundation
import TheoremWire

/// The line `key`, in the app's words. A view that shows it follows a change of the words.
@MainActor func words(_ key: LabelKey, _ values: [String: JSONValue] = [:]) -> String {
  values.isEmpty ? TheoremLabels.shared.text(key) : TheoremLabels.shared.text(key, values)
}

/// What a function of the shared core answers, or `other` when it fails. It fails only on a fault of
/// the package, so a debug build stops.
@MainActor func shared<Answer>(_ other: Answer, _ ask: () throws -> Answer) -> Answer {
  do { return try ask() } catch {
    assertionFailure("The shared core failed: \(error)")
    return other
  }
}

/// Numbers, sizes and times in the language of the screens.
@MainActor enum Formats {
  static var locale: Locale { TheoremLabels.shared.locale }

  static func number(_ value: Double) -> String {
    value.formatted(.number.precision(.fractionLength(0...3)).locale(locale))
  }
  /// A count shortened, as `1.2K`.
  static func compact(_ value: Double) -> String {
    value.formatted(
      .number.notation(.compactName).precision(.fractionLength(0...1)).locale(locale))
  }
  /// A share of one as a percentage.
  static func percent(_ share: Double) -> String {
    share.formatted(.percent.precision(.fractionLength(0)).locale(locale))
  }
  static func usd(_ value: Double) -> String {
    value.formatted(.currency(code: "USD").precision(.fractionLength(2...6)).locale(locale))
  }
  static func list(_ items: [String]) -> String {
    items.formatted(.list(type: .and).locale(locale))
  }
  /// A size, as `512B` or `1.5kB`: 1,024 bytes are one kilobyte, as on the web.
  static func bytes(_ count: Double) -> String {
    let isSmall = count < 1024
    let value = Measurement(
      value: isSmall ? count : count / 1024,
      unit: isSmall ? UnitInformationStorage.bytes : .kilobytes)
    return value.formatted(
      .measurement(
        width: .narrow, usage: .asProvided,
        numberFormatStyle: .number.precision(.fractionLength(0...1))
      ).locale(locale))
  }
  /// How long something took, from milliseconds.
  static func duration(_ milliseconds: Double) -> String {
    shared("") { try Client.workDuration(milliseconds) }
  }
}
