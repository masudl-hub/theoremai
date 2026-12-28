import SwiftUI
import Theorem
import TheoremWire

/// A month of days, for one day or a range.
struct DayField: View {
  let question: Wire.QuestionDate
  let field: AskField
  @State private var month: Date
  /// The start of a range that has no end yet.
  @State private var opened: String?
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  init(question: Wire.QuestionDate, field: AskField) {
    (self.question, self.field) = (question, field)
    let today = Days.iso(.now)
    let start = [Self.value(field)?.start, today].compactMap { $0 }.first { Days.date($0) != nil }
    // A calendar that opens on a month with no day to pick looks broken.
    let low = question.min.flatMap { Days.date($0) == nil ? nil : $0 } ?? ""
    let high = question.max.flatMap { Days.date($0) == nil ? nil : $0 } ?? "9999-12-31"
    let first = min(high, max(low, start ?? today))
    _month = State(initialValue: Days.monthStart(Days.date(first) ?? .now))
  }

  private static func value(_ field: AskField) -> Wire.DateValue? {
    guard case .date(let answer) = field.answer else { return nil }
    return answer.value
  }

  var body: some View {
    let days = Days.grid(month)
    let columns = Array(repeating: GridItem(.flexible(), spacing: 0), count: 7)
    VStack(spacing: theme.space(2)) {
      HStack {
        IconButton(.previous, label: words(.astryxCalendarPreviousMonth)) { turn(-1) }
          .disabled(!has(monthBy: -1))
          .opacity(has(monthBy: -1) ? 1 : 0.4)
        Text(verbatim: Days.monthName(month))
          .typeStyle(theme.type.label)
          .foregroundStyle(theme.colors.text)
          .frame(maxWidth: .infinity)
          .accessibilityAddTraits(.isHeader)
        IconButton(.next, label: words(.astryxCalendarNextMonth)) { turn(1) }
          .disabled(!has(monthBy: 1))
          .opacity(has(monthBy: 1) ? 1 : 0.4)
      }
      LazyVGrid(columns: columns, spacing: 2) {
        ForEach(Array(Days.weekdays.enumerated()), id: \.offset) { _, day in
          Text(verbatim: day)
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .accessibilityHidden(true)
        }
        ForEach(Array(days.enumerated()), id: \.offset) { _, day in
          if let day { cell(day) } else { Color.clear.frame(height: height) }
        }
      }
    }
    .frame(maxWidth: 360)
    .frame(maxWidth: .infinity)
  }

  private var height: CGFloat { 36 * min(growth, 1.4) }

  private func cell(_ day: Date) -> some View {
    let iso = Days.iso(day)
    let (start, end) = ends
    let isEnd = iso == start || iso == end
    let isInside = start.map { iso > $0 } == true && end.map { iso < $0 } == true
    let isOpen = isAllowed(iso)
    return Button {
      pick(iso, day)
    } label: {
      Text(verbatim: Days.number(day))
        .typeStyle(theme.type.supporting, tabular: true)
        .foregroundStyle(isEnd ? theme.colors.onAccent : theme.colors.text)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity)
        .frame(height: height)
        .background {
          let shape = RoundedRectangle(cornerRadius: 8)
          if isEnd {
            shape.fill(theme.colors.accent)
          } else if isInside {
            Rectangle().fill(theme.colors.neutral)
          } else if iso == Days.iso(.now) {
            shape.strokeBorder(theme.colors.border)
          }
        }
        .contentShape(Rectangle())
    }
    .buttonStyle(PressableRowStyle())
    .disabled(!isOpen)
    .opacity(isOpen ? 1 : 0.35)
    .accessibilityLabel(label(day, iso, start, end, isInside))
    .accessibilityAddTraits(isEnd || isInside ? .isSelected : [])
  }

  private var ends: (String?, String?) {
    if let opened { return (opened, nil) }
    let value = Self.value(field)
    return (value?.start, value?.end)
  }

  private func label(
    _ day: Date, _ iso: String, _ start: String?, _ end: String?, _ isInside: Bool
  ) -> String {
    let key: LabelKey? =
      if question.range != true {
        iso == start ? .astryxCalendarDaySelected : nil
      } else if iso == start, iso == end { .astryxCalendarDayRangeStartAndEnd } else if iso == start
      { .astryxCalendarDayRangeStart } else if iso == end { .astryxCalendarDayRangeEnd } else {
        isInside ? .astryxCalendarDayInRange : nil
      }
    let name = Days.fullName(day)
    return key.map { words($0, ["date": .string(name)]) } ?? name
  }

  private func isAllowed(_ iso: String) -> Bool {
    if let low = question.min, Days.date(low) != nil, iso < low { return false }
    if let high = question.max, Days.date(high) != nil, iso > high { return false }
    return true
  }

  private func has(monthBy way: Int) -> Bool {
    let next = Days.month(month, by: way)
    let last = Days.grid(next).compactMap { $0 }.last ?? next
    return way < 0
      ? isAllowedOver(Days.iso(last), question.min, <)
      : isAllowedOver(Days.iso(next), question.max, >)
  }

  private func isAllowedOver(
    _ iso: String, _ bound: String?, _ isPast: (String, String) -> Bool
  ) -> Bool {
    guard let bound, Days.date(bound) != nil else { return true }
    return !isPast(iso, bound)
  }

  private func turn(_ way: Int) {
    month = Days.month(month, by: way)
    say(Days.monthName(month))
  }

  private func pick(_ iso: String, _ day: Date) {
    guard question.range == true else { return give(iso, iso) }
    guard let from = opened else {
      opened = iso
      say(words(.astryxCalendarRangeStartAnnounce, ["date": .string(Days.fullName(day))]))
      return
    }
    opened = nil
    let (start, end) = (min(from, iso), max(from, iso))
    give(start, end)
    say(
      words(
        .astryxCalendarRangeCompleteAnnounce,
        [
          "start": .string(Days.date(start).map(Days.fullName) ?? start),
          "end": .string(Days.date(end).map(Days.fullName) ?? end),
        ]))
  }

  private func give(_ start: String, _ end: String) {
    field.give(
      .date(.init(questionId: question.id, mode: .answered, value: .init(start: start, end: end))))
  }

  private func say(_ text: String) { AccessibilityNotification.Announcement(text).post() }
}

/// Days as the wire writes them, `2026-03-09`, in the calendar that it means.
@MainActor enum Days {
  static var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.locale = Formats.locale
    // The locale of a calendar that is made by name does not set where its week starts.
    calendar.firstWeekday = Formats.locale.calendar.firstWeekday
    return calendar
  }

  static func iso(_ date: Date) -> String {
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }

  /// Nil for text that is no day, such as `2026-02-30`.
  static func date(_ iso: String) -> Date? {
    let parts = iso.split(separator: "-").compactMap { Int($0) }
    guard iso.count == 10, parts.count == 3 else { return nil }
    let date = calendar.date(
      from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    return date.flatMap { self.iso($0) == iso ? $0 : nil }
  }

  static func monthStart(_ date: Date) -> Date {
    let parts = calendar.dateComponents([.year, .month], from: date)
    // Noon is on the same day whatever the clocks do.
    return calendar.date(
      from: DateComponents(year: parts.year, month: parts.month, day: 1, hour: 12)) ?? date
  }

  static func month(_ month: Date, by count: Int) -> Date {
    calendar.date(byAdding: .month, value: count, to: month) ?? month
  }

  /// The days of the month, after a nil for each day of its first week that is before it.
  static func grid(_ month: Date) -> [Date?] {
    let calendar = calendar
    let lead = (calendar.component(.weekday, from: month) - calendar.firstWeekday + 7) % 7
    let count = calendar.range(of: .day, in: .month, for: month)?.count ?? 0
    return Array(repeating: nil, count: lead)
      + (0..<count).map { calendar.date(byAdding: .day, value: $0, to: month) }
  }

  static var weekdays: [String] {
    let names = calendar.shortStandaloneWeekdaySymbols
    let first = calendar.firstWeekday - 1
    return Array(names[first...] + names[..<first])
  }

  private static var style: Date.FormatStyle {
    Date.FormatStyle(locale: Formats.locale, calendar: calendar)
  }
  static func monthName(_ date: Date) -> String { date.formatted(style.month(.wide).year()) }
  static func number(_ date: Date) -> String { date.formatted(style.day()) }
  static func fullName(_ date: Date) -> String {
    date.formatted(style.weekday(.wide).day().month(.wide).year())
  }
}
