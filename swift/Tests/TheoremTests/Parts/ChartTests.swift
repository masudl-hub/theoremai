import SwiftUI
import Testing

@testable import TheoremUI

private func number(_ value: Double) -> String {
  value.isFinite ? value.formatted(.number.precision(.fractionLength(0...1))) : "–"
}

private func seconds(_ value: Double) -> String { number(value) + " s" }

@MainActor @Suite struct ChartTests {
  static let names = [
    "Search the web", "Read", "A tool with a name that has no end at all", "🙂🙃", "x",
  ]

  static let rows = names.enumerated().map { index, name in
    ChartRow(
      id: "\(index)", name: name, value: [1240, 800.5, 300, 12, 0][index],
      fill: index == 1 ? .hatch : nil, detail: index == 0 ? "Asked twice" : nil)
  }

  @Test func rankedAndRadial() throws {
    let shot = try Snapshot.draw("charts-ranked") {
      VStack(spacing: 16) {
        CategoryChart(
          title: "Sales by region", detail: "A second line of words", value: "1,240",
          note: "Search",
          rows: Self.rows, format: number)
        ChartCard(title: "Rings") { RadialBars(Array(Self.rows.prefix(4)), format: number) }
        ChartCard(title: "Sunburst") { Sunburst(Self.parts, format: number) }
      }
    }
    #expect(shot.hasInk)
  }

  static let parts = [
    SunburstPart(
      id: "a", name: "Model",
      children: [
        SunburstPart(id: "a1", name: "Input", value: 40),
        SunburstPart(
          id: "a2", name: "Output",
          children: [
            SunburstPart(id: "a", name: "Text", value: 20),
            SunburstPart(id: "b", name: "Thought", value: 10, fill: .hatch),
          ]),
      ]),
    SunburstPart(id: "b", name: "Tools", value: 25),
    SunburstPart(id: "c", name: "Failed", value: 5, fill: .failed),
    SunburstPart(id: "d", name: "Nothing", value: 0),
  ]

  @Test func timeCharts() throws {
    let start = Date(timeIntervalSince1970: 1_750_000_000)
    let series = (0..<3).map { line -> ChartSeries in
      let points = (0..<24).map { hour -> ChartSeries.Point in
        let wave: Double = sin(Double(hour) / 4) * 5
        let value: Double = Double(12 + line * 4) + wave
        return .init(
          date: start.addingTimeInterval(Double(hour) * 3600), value: hour == 7 ? nil : value)
      }
      return ChartSeries(id: "\(line)", name: "City \(line)", points: points)
    }
    func chart(_ series: [ChartSeries]) -> TimeChart {
      TimeChart(
        title: "Temperature", value: "17°", note: "7–21°", series: series,
        format: { number($0) + "°" },
        formatTick: { $0.formatted(.dateTime.hour()) }, formatDate: { $0.formatted() })
    }
    let points = (0..<20_000).map { index -> ChartSeries.Point in
      let value: Double = index == 9_999 ? 90 : sin(Double(index) / 900) * 10
      return .init(date: start.addingTimeInterval(Double(index)), value: value)
    }
    let many = ChartSeries(id: "many", name: "Many", points: points)
    let shot = try Snapshot.draw("charts-time") {
      VStack(spacing: 16) {
        chart(series)
        chart([many])
        chart([ChartSeries(id: "one", name: "One", points: [.init(date: start, value: 3)])])
        chart([])
      }
    }
    #expect(shot.hasInk)
  }

  @Test func thinningKeepsPeaks() {
    let start = Date(timeIntervalSince1970: 0)
    let points = (0..<50_000).map {
      ChartSeries.Point(date: start.addingTimeInterval(Double($0)), value: $0 == 31_234 ? 99 : 1)
    }
    let thin = ChartThinning.thinned(ChartSeries(id: "", name: "", points: points)).points
    #expect(thin.count <= ChartThinning.limit)
    #expect(thin.contains { $0.value == 99 })
    #expect(zip(thin, thin.dropFirst()).allSatisfy { $0.date <= $1.date })
    let empty = ChartSeries(
      id: "", name: "", points: points.map { .init(date: $0.date, value: nil) })
    #expect(ChartThinning.thinned(empty).points.isEmpty)
  }

  @Test func eachLineOfATimeChartSaysItsOwnUnit() {
    let warm = ChartSeries(id: "t", name: "Temperature", unit: "°C", points: [])
    let wet = ChartSeries(id: "h", name: "Humidity", unit: "%", points: [])
    let bare = ChartSeries(id: "n", name: "Count", points: [])
    let chart = TimeChart(
      title: "", series: [warm, wet, bare], format: { "\(Int($0))" }, formatTick: { "\($0)" },
      formatDate: { "\($0)" })
    #expect([warm, wet, bare].map { chart.said(21, of: $0) } == ["21°C", "21%", "21"])
  }

  @Test func aBarBelowZeroRunsTheOtherWay() {
    let bars = RankedBars([], format: { "\($0)" })
    #expect(bars.span(of: 6, from: -2, to: 6, over: 8) == 0.25...1)
    #expect(bars.span(of: -2, from: -2, to: 6, over: 8) == 0...0.25)
    #expect(bars.span(of: 0, from: -2, to: 6, over: 8) == 0.25...0.25)
    #expect(bars.span(of: 9, from: 0, to: 6, over: 6) == 0...1)
    #expect(bars.span(of: .nan, from: 0, to: 6, over: 6) == 0...0)
  }

  @Test func aTimeAxisNamesTheReadingsOwnTimesAndNoneTwice() {
    let start = Date(timeIntervalSince1970: 0)
    func axis(_ count: Int, every hours: Double, words: (Date) -> String) -> [Double] {
      let points = (0..<count).map {
        ChartSeries.Point(date: start.addingTimeInterval(Double($0) * hours * 3600), value: 1)
      }
      return TimeChart.axisDates(of: [ChartSeries(id: "", name: "", points: points)], words: words)
        .map { $0.timeIntervalSince(start) / 3600 }
    }
    let day = { (date: Date) in "\(Int(date.timeIntervalSince(start) / 86_400))" }
    #expect(axis(3, every: 24, words: day) == [0, 24, 48])
    #expect(axis(7, every: 24, words: day) == [0, 48, 96, 144])
    #expect(axis(48, every: 1, words: day) == [0, 32])
    #expect(axis(1, every: 1, words: day) == [0])
    #expect(axis(0, every: 1, words: day).isEmpty)
  }

  static let bars = (0..<14).map { index -> WaterfallBar in
    let fills: [ChartFill] = [.clear, .hatch, .shade1, .shade2]
    let from: Double = Double(index) * 0.9
    let length: Double = index == 0 ? 14 : index == 5 ? 0 : 1.6
    return WaterfallBar(
      id: "\(index)", name: index == 0 ? "Turn" : names[index % names.count],
      depth: index % 6, from: from, to: from + length, fill: fills[index % 4],
      isFailed: index == 9,
      details: ["Tool", "1.6 s"])
  }

  static let columns = (1...5).map { index -> ChartColumn in
    let values: [Double] = [Double(index * 100), 300, Double((6 - index) * 40)]
    return ChartColumn(id: "\(index)", name: "\(index)", values: values)
  }

  @Test func traceCharts() throws {
    let activity = (0..<120).map { index -> WaterfallActivity in
      let at: Double = Double(index) / 119 * 14
      let model: Double = index % 40 < 22 ? 1 : 0
      let tools: Double = index % 30 < 9 ? 0.7 : 0
      return WaterfallActivity(at: at, model: model, tools: tools)
    }
    let shot = try Snapshot.draw("charts-trace") {
      VStack(spacing: 16) {
        ShareChart(
          title: "Time", value: "14 s", note: "of model time",
          rows: [
            ChartRow(id: "m", name: "Model", value: 70, fill: .clear, detail: "9.8 s · 70%"),
            ChartRow(id: "t", name: "Tools", value: 29.8, fill: .hatch, detail: "4.1 s · 30%"),
            ChartRow(id: "h", name: "Hooks", value: 0.2, fill: .shade3, detail: "2 ms · <1%"),
          ])
        ColumnChart(
          title: "Tokens", value: "4.2k", note: "3 calls",
          parts: [
            ChartPart(id: "i", name: "Input", fill: .clear),
            ChartPart(id: "c", name: "Cached", fill: .hatch),
            ChartPart(id: "o", name: "Output", fill: .shade1),
          ],
          columns: Self.columns, format: number)
        BarWaterfall(
          Self.bars, activity: activity, total: 14, selected: "3",
          labels: WaterfallLabels(zoom: "Drag to zoom", reset: "Show all"), format: seconds,
          onSelect: { _ in })
      }
    }
    #expect(shot.hasInk)
  }

  @Test func largeType() throws {
    #expect(
      try Snapshot.draw("charts-large", growth: 2.2) {
        VStack(spacing: 16) {
          CategoryChart(
            title: "Sales", value: "1,240", note: "Search", rows: Self.rows, format: number)
          ChartCard(title: "Rings") { RadialBars(Array(Self.rows.prefix(4)), format: number) }
          BarWaterfall(
            Self.bars, activity: [], total: 14,
            labels: WaterfallLabels(zoom: "Drag to zoom", reset: "All"),
            format: seconds, onSelect: { _ in })
        }
      }.hasInk)
  }

  @Test func worstNumbers() throws {
    let nasty = [Double.nan, .infinity, -5, 0, .greatestFiniteMagnitude].enumerated().map {
      ChartRow(id: "\($0)", name: "", value: $1)
    }
    _ = try Snapshot.draw("charts-nasty") {
      VStack {
        RankedBars(nasty, format: number)
        RadialBars(nasty, format: number)
        RadialBars([], format: number)
        Sunburst([], format: number)
        Sunburst([SunburstPart(id: "a", name: "All", value: 1)], format: number)
        ShareChart(title: "", rows: [])
        ColumnChart(title: "", parts: [], columns: [], format: number)
        BarWaterfall(
          [WaterfallBar(id: "a", name: "", depth: 99, from: .nan, to: -.infinity, fill: .clear)],
          activity: [], total: .nan, labels: WaterfallLabels(zoom: "", reset: ""), format: number,
          onSelect: { _ in })
      }
    }
  }

  @Test func aPartsOwnValueCountsBeforeItsChildren() {
    func child(_ id: String, _ value: Double) -> SunburstPart {
      SunburstPart(id: id, name: id, value: value)
    }
    let half = SunburstPart(id: "a", name: "a", value: 10, children: [child("b", 5)])
    #expect(half.total == 10)
    #expect(SunburstPart(id: "s", name: "s", children: [child("b", 5), child("c", 2)]).total == 7)
    let arcs = SunburstArc.arcs(of: [half, child("z", 10)])
    #expect(arcs.map(\.start) == [0, 0, 0.5] && arcs.map(\.end) == [0.5, 0.25, 1])
    // Children that add up to more than their parent stay inside it.
    let over = SunburstPart(
      id: "a", name: "a", value: 10, children: [child("b", 15), child("c", 15)])
    let crowded = SunburstArc.arcs(of: [over, child("z", 10)])
    #expect(crowded.map(\.end) == [0.5, 0.25, 0.5, 1])
  }

  @Test func aTipReadsTheMomentThatIsNearest() {
    func date(_ at: Double) -> Date { Date(timeIntervalSince1970: at) }
    let series = [
      ChartSeries(id: "a", name: "A", points: [.init(date: date(0), value: 1), .init(date: date(10), value: 2)]),
      ChartSeries(id: "b", name: "B", points: [.init(date: date(0), value: 3), .init(date: date(10), value: nil)]),
    ]
    let late = series.readings(nearest: date(9))
    #expect(late.0 == date(10) && late.1.map(\.0.id) == ["a"])
    #expect(series.readings(nearest: date(1)).1.map(\.0.id) == ["a", "b"])
  }

  @Test func aColumnsTipNamesItsPartsOrSumsThemUp() {
    let parts = ["In", "Out", "None"].map { ChartPart(id: $0, name: $0, fill: .clear) }
    let column = ChartColumn(id: "1", name: "1", values: [4, 2, 0], detail: "gemini")
    #expect(column.lines(parts, number) == ["gemini", "In  4", "Out  2"])
    let summed = ChartColumn(id: "1", name: "1", values: [4], summary: "4 in all")
    #expect(summed.lines(parts, number) == ["4 in all"])
  }

  @Test func sunburstArcsFillTheRing() {
    let arcs = SunburstArc.arcs(of: Self.parts)
    var filled = 0.0
    for arc in arcs where arc.level == 0 { filled += arc.end - arc.start }
    #expect(abs(filled - 1) < 1e-9)
    #expect(Set(arcs.map(\.id)).count == arcs.count)
    #expect(arcs.first { $0.name == "Text" }?.fill == .clear)
    let ring = RingPart(center: .zero, inner: 10, outer: 20, start: 0, end: 0.25)
    #expect(ring.contains(CGPoint(x: 10, y: -10)))
    #expect(!ring.contains(CGPoint(x: -10, y: -10)))
    #expect(ring.contains(ring.middle))
  }
}
