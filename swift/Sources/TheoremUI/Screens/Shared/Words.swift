import Foundation
import TheoremWire

/// The line `key`, in the app's words. A view that shows it follows a change of the words.
@MainActor func words(_ key: LabelKey, _ values: JSONObject = [:]) -> String {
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

  /// A half rounds up, as a browser rounds it. Foundation's own rule makes 12.5% read 12%.
  private nonisolated static let half = FloatingPointRoundingRule.toNearestOrAwayFromZero

  static func number(_ value: Double) -> String {
    value.formatted(.number.precision(.fractionLength(0...3)).rounded(rule: half).locale(locale))
  }
  /// A number with two digits after the point at most.
  static func decimal(_ value: Double) -> String {
    value.formatted(.number.precision(.fractionLength(0...2)).rounded(rule: half).locale(locale))
  }
  /// A number with no grouping, so that ids and years read as written.
  static func plain(_ value: Double) -> String {
    let style = FloatingPointFormatStyle<Double>.number.grouping(.never).rounded(rule: half)
      .locale(locale)
    return value == value.rounded()
      ? value.formatted(style.precision(.fractionLength(0)))
      : value.formatted(style.precision(.significantDigits(1...6)))
  }
  /// A number as a field first shows it for editing: whole, and without grouping.
  nonisolated static func typed(_ value: Double, locale: Locale) -> String {
    value.formatted(
      .number.grouping(.never).precision(.fractionLength(0...15)).rounded(rule: half)
        .locale(locale))
  }
  /// A count shortened, as `1.2K`.
  static func compact(_ value: Double) -> String {
    value.formatted(
      .number.notation(.compactName).precision(.fractionLength(0...1)).rounded(rule: half)
        .locale(locale))
  }
  /// A share of one as a percentage.
  static func percent(_ share: Double) -> String {
    share.formatted(.percent.precision(.fractionLength(0)).rounded(rule: half).locale(locale))
  }
  static func usd(_ value: Double) -> String {
    value.formatted(
      .currency(code: "USD").precision(.fractionLength(2...6)).rounded(rule: half).locale(locale))
  }
  static func list(_ items: [String]) -> String {
    items.formatted(.list(type: .and).locale(locale))
  }
  /// A size, as `512B` or `1.5kB`: 1,024 bytes are one kilobyte, as on the web.
  static func bytes(_ count: Double) -> String {
    let isSmall = count < 1024
    return size(
      isSmall ? count : count / 1024, isSmall ? .bytes : .kilobytes, width: .narrow, digits: 0...1)
  }
  /// Whole kilobytes, as `200 kB`.
  static func kilobytes(_ count: Double) -> String {
    size(count, .kilobytes, width: .abbreviated, digits: 0...0)
  }
  private static func size(
    _ value: Double, _ unit: UnitInformationStorage,
    width: Measurement<UnitInformationStorage>.FormatStyle.UnitWidth, digits: ClosedRange<Int>
  ) -> String {
    Measurement(value: value, unit: unit).formatted(
      .measurement(
        width: width, usage: .asProvided,
        numberFormatStyle: .number.precision(.fractionLength(digits)).rounded(rule: half)
      ).locale(locale))
  }

  /// A day as the locale shortens it, as `Sep 21, 2026`, read at midnight UTC: a bare date is a
  /// calendar day, and read elsewhere it slips one.
  static func day(_ date: Date) -> String { writer(.medium, .none, in: .gmt).string(from: date) }
  /// A day with its weekday, as `Mon, Sep 21, 2026`, read at midnight UTC.
  static func weekday(_ date: Date) -> String {
    read(date, "yMMMdEEE", from: Calendar(identifier: .gregorian), in: .gmt)
  }
  /// A day of `calendar` in full, as `Monday, September 21, 2026`.
  static func fullDay(_ date: Date, in calendar: Calendar) -> String {
    read(date, "yMMMMdEEEE", from: calendar, in: calendar.timeZone)
  }
  /// A month of `calendar`, as `September 2026`.
  static func month(_ date: Date, in calendar: Calendar) -> String {
    read(date, "yMMMM", from: calendar, in: calendar.timeZone)
  }
  private static func read(
    _ date: Date, _ parts: String, from calendar: Calendar, in zone: TimeZone
  ) -> String {
    let writer = writer(.none, .none, in: zone)
    writer.calendar = calendar
    writer.setLocalizedDateFormatFromTemplate(parts)
    return writer.string(from: date)
  }
  /// How long ago, as `2h ago`, from a count below zero.
  static func ago(_ parts: DateComponents) -> String {
    let writer = RelativeDateTimeFormatter()
    writer.locale = locale
    writer.unitsStyle = .abbreviated
    writer.dateTimeStyle = .numeric
    return writer.localizedString(from: parts)
  }
  /// A day and a time, as `Sep 21, 2026 at 10:13 AM`.
  static func dayAndTime(_ date: Date, in zone: TimeZone = .current) -> String {
    writer(.medium, .short, in: zone).string(from: date)
  }
  /// The whole of a moment, as `September 21, 2026 at 10:13:20 AM GMT+1`.
  static func moment(_ date: Date, in zone: TimeZone = .current) -> String {
    let writer = writer(.none, .none, in: zone)
    writer.setLocalizedDateFormatFromTemplate("yMMMMdjmmssz")
    // why: A browser writes the hour with no zero before it, and UTC by its name. Foundation takes
    // the language's own two digits, and calls the zone GMT.
    let isUTC = ["GMT", "UTC"].contains(zone.identifier)
    writer.dateFormat = (writer.dateFormat ?? "").components(separatedBy: "'").enumerated().map {
      index, part in
      // Every second part is words that stand between quotes.
      guard index.isMultiple(of: 2) else { return part }
      let hour = part.replacing("HH", with: "H").replacing("hh", with: "h")
      return isUTC ? hour.replacing("z", with: "'UTC'") : hour
    }.joined(separator: "'")
    return writer.string(from: date)
  }
  /// A day as the wire writes it: `2026-09-21`.
  nonisolated static func wire(_ date: Date, in calendar: Calendar) -> String {
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }
  /// A number with four digits after the point in every language, as code writes it.
  static func fixed(_ value: Double) -> String {
    value.formatted(
      .number.grouping(.never).precision(.fractionLength(4)).rounded(rule: half)
        .locale(Locale(identifier: "en_US_POSIX")))
  }
  /// A time to the second, as `10:13:20 AM`.
  static func time(_ date: Date, in zone: TimeZone = .current) -> String {
    writer(.none, .medium, in: zone).string(from: date)
  }
  /// A date and time as a log writes them in every language: `2026-09-21 10:13:20`.
  static func logged(_ date: Date, in zone: TimeZone = .current) -> String {
    let writer = DateFormatter()
    writer.locale = Locale(identifier: "en_US_POSIX")
    writer.timeZone = zone
    writer.dateFormat = "yyyy-MM-dd HH:mm:ss"
    return writer.string(from: date)
  }
  private static func writer(
    _ day: DateFormatter.Style, _ time: DateFormatter.Style, in zone: TimeZone = .current
  ) -> DateFormatter {
    let writer = DateFormatter()
    writer.locale = locale
    writer.timeZone = zone
    writer.dateStyle = day
    writer.timeStyle = time
    return writer
  }
  /// How long something took, from milliseconds.
  static func duration(_ milliseconds: Double) -> String {
    shared("") { try Client.workDuration(milliseconds) }
  }
}
