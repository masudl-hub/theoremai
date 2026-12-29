import Foundation
import JavaScriptCore
import Testing
import Theorem

@testable import TheoremUI

extension HelperTests {
  /// The browser writes numbers and dates with `Intl`, and the screens with Foundation. This reads
  /// each format both ways, in languages that part on grouping, digits and order.
  @MainActor struct IntlTests {
    nonisolated static let languages = ["en-US", "en-GB", "de-DE", "fr-FR", "ja-JP", "hi-IN", "pt-BR"]
    static let values = [
      0, 0.0005, 0.001, 0.03125, -0.03125, 0.005, 0.015, 0.045, 0.125, 0.135, 0.375, 0.5, 0.995, 1, 1.05, 1.35, 2.5, 12,
      512, 1_250, 1_350, 1_234.5, 1_234.5675, 12_345, 999_950, 1_250_000, 0.0000025, -2.5, -0.001,
    ]
    static let moments = [1_790_000_000_000.0, 1_767_225_599_000, 1_772_323_200_000]
    /// One that is UTC, and others that put the moments at an early hour or on another day.
    static let zones = ["UTC", "Europe/London", "Asia/Tokyo", "America/Los_Angeles", "Asia/Kolkata"]
    static let ages = [60.0, 119, 3_599, 3_600, 90_000, 2_592_000, 31_536_000, 70_000_000]

    @Test(arguments: languages) func readsAsTheBrowserDoes(_ language: String) throws {
      let labels = TheoremLabels.shared
      let kept = labels.locale
      try labels.use([:], locale: Locale(identifier: language))
      defer { #expect(throws: Never.self) { try labels.use([:], locale: kept) } }
      let context = try #require(JSContext())
      func web(_ script: String) -> String { context.evaluateScript(script).toString() }
      func number(_ options: String, _ value: Double) -> String {
        web("new Intl.NumberFormat('\(language)', \(options)).format(\(value))")
      }
      func date(_ options: String, _ milliseconds: Double) -> String {
        web("new Intl.DateTimeFormat('\(language)', \(options)).format(\(milliseconds))")
      }
      func same(_ kind: String, _ swift: String, _ browser: String) {
        #expect(spaced(swift) == spaced(browser), "\(kind) in \(language)")
      }

      for value in Self.values {
        same("number", Formats.number(value), number("{}", value))
        same("decimal", Formats.decimal(value), number("{maximumFractionDigits: 2}", value))
        same(
          "plain", Formats.plain(value),
          number("{useGrouping: false, maximumSignificantDigits: 6}", value))
        same(
          "compact", Formats.compact(value),
          number("{notation: 'compact', maximumFractionDigits: 1}", value))
        same("percent", Formats.percent(value), number("{style: 'percent'}", value))
        same(
          "fixed", Formats.fixed(value), web("(\(value)).toFixed(4)"))
        same(
          "usd", Formats.usd(value),
          number("{style: 'currency', currency: 'USD', maximumFractionDigits: 6}", value))
      }
      for size in [0.0, 512, 1_024, 1_280, 1_382.4, 100_000] {
        let (unit, count) = size < 1_024 ? ("byte", size) : ("kilobyte", size / 1_024)
        same(
          "bytes", Formats.bytes(size),
          number(
            "{style: 'unit', unit: '\(unit)', unitDisplay: 'narrow', maximumFractionDigits: 1}", count
          ))
      }
      same(
        "kilobytes", Formats.kilobytes(200),
        number("{style: 'unit', unit: 'kilobyte', maximumFractionDigits: 0}", 200))

      for moment in Self.moments {
        let at = Date(timeIntervalSince1970: moment / 1_000)
        same("day", Formats.day(at), date("{dateStyle: 'medium', timeZone: 'UTC'}", moment))
        for name in Self.zones {
          let zone = try #require(TimeZone(identifier: name))
          same(
            "dayAndTime, \(name)", Formats.dayAndTime(at, in: zone),
            date("{dateStyle: 'medium', timeStyle: 'short', timeZone: '\(name)'}", moment))
          same(
            "time, \(name)", Formats.time(at, in: zone),
            date("{timeStyle: 'medium', timeZone: '\(name)'}", moment))
          same(
            "moment, \(name)", Formats.moment(at, in: zone),
            date(
              """
              {year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
              second: '2-digit', timeZoneName: 'short', timeZone: '\(name)'}
              """, moment))
        }
        let day = web("new Date(\(moment)).toISOString().slice(0, 10)")
        same(
          "calendar day", CalendarDay.text(day),
          date(
            """
            {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'}
            """, moment))
      }
      for month in 1...12 {
        let day = try #require(Days.date("2026-\(month < 10 ? "0" : "")\(month)-09"))
        let at = "Date.UTC(2026, \(month - 1), 9)"
        let write = { (options: String) in
          web("new Intl.DateTimeFormat('\(language)', {\(options), timeZone: 'UTC'}).format(\(at))")
        }
        same("month", Days.monthName(day), write("month: 'long', year: 'numeric'"))
        same(
          "full day", Days.fullName(day),
          write("weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'"))
        same("day of the month", Days.number(day), number("{useGrouping: false}", 9))
      }
      for items in [["a"], ["a", "b"], ["a", "b", "c"]] {
        let script = "new Intl.ListFormat('\(language)', {type: 'conjunction'}).format(\(items))"
        same("list", Formats.list(items), web(script))
      }
      let now = Date(timeIntervalSince1970: 1_790_000_000)
      for age in Self.ages {
        let (unit, length) =
          switch age {
          case ..<3_600: ("minute", 60.0)
          case ..<86_400: ("hour", 3_600)
          case ..<2_592_000: ("day", 86_400)
          case ..<31_536_000: ("month", 2_592_000)
          default: ("year", 31_536_000)
          }
        let script = """
          new Intl.RelativeTimeFormat('\(language)', {numeric: 'always', style: 'narrow'})
            .format(\(-(age / length).rounded(.down)), '\(unit)')
          """
        same("age", MessageTime.words(from: now - age, to: now), web(script))
      }
    }

    @Test func aLogWritesADateTheSameInEveryLanguage() {
      let at = Date(timeIntervalSince1970: 1_790_000_000)
      #expect(Formats.logged(at, in: .gmt) == "2026-09-21 14:13:20")
    }

    /// The two libraries put different spaces between the same words.
    private func spaced(_ text: String) -> String {
      text.replacing(/[\u{a0}\u{202f}\u{2009}]/, with: " ")
    }
  }
}
