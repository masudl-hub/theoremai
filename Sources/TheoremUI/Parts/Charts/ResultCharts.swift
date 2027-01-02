import Charts
import SwiftUI
import Theorem

/// Readings of one thing over time.
public struct ChartSeries: Identifiable, Sendable, Hashable {
  public struct Point: Sendable, Hashable {
    public var date: Date
    /// Nil where there was no reading. The line goes on over the gap.
    public var value: Double?

    public init(date: Date, value: Double?) {
      self.date = date
      self.value = value
    }
  }

  public let id: String
  public var name: String
  public var points: [Point]
  /// What each reading of this line is in, such as `°C`.
  public var unit: String?

  public init(id: String, name: String, unit: String? = nil, points: [Point]) {
    self.id = id
    self.name = name
    self.unit = unit
    self.points = points
  }
}

/// A tool's answer that is readings over time, as lines.
public struct TimeChart: View {
  private let title: String
  private let detail: String?
  private let value: String?
  private let note: String?
  private let series: [ChartSeries]
  private let format: (Double) -> String
  private let formatTick: (Date) -> String
  private let formatDate: (Date) -> String
  private let ticks: [Date]?
  @State private var picked: Date?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  static let fills: [ChartFill] = [.clear, .shade1, .shade2, .shade3]

  /// `formatTick` words a time on the axis, and `formatDate` the time a finger points at. `ticks`
  /// are the times the axis names; without them it names at most four of the readings' own.
  public init(
    title: String, detail: String? = nil, value: String? = nil, note: String? = nil,
    series: [ChartSeries], format: @escaping (Double) -> String,
    formatTick: @escaping (Date) -> String, formatDate: @escaping (Date) -> String,
    ticks: [Date]? = nil
  ) {
    self.title = title
    self.detail = detail
    self.value = value
    self.note = note
    self.series = series.map(ChartThinning.thinned)
    self.format = format
    self.formatTick = formatTick
    self.formatDate = formatDate
    self.ticks = ticks
  }

  public var body: some View {
    ChartCard(title: title, detail: detail, value: value, note: note) {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        chart.frame(height: 140)
        if series.count > 1 {
          ChartKey(
            entries: series.enumerated().map { index, one in
              ChartKey.Entry(id: one.id, name: one.name, style: AnyShapeStyle(color(index)))
            })
        }
      }
    }
  }

  private var chart: some View {
    Chart {
      ForEach(Array(series.enumerated()), id: \.element.id) { index, one in
        ForEach(Array(one.points.enumerated()), id: \.offset) { _, point in
          if let value = point.value, value.isFinite {
            LineMark(
              x: .value(title, point.date), y: .value(one.name, value),
              series: .value(title, one.id)
            )
            .interpolationMethod(.monotone)
            .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            .foregroundStyle(color(index))
            .accessibilityLabel(Text(verbatim: "\(one.name), \(formatDate(point.date))"))
            .accessibilityValue(Text(verbatim: said(value, of: one)))
          }
        }
        // A lone reading makes no line.
        if let only = one.points.only, let value = only.value, value.isFinite {
          PointMark(x: .value(title, only.date), y: .value(one.name, value))
            .foregroundStyle(color(index))
        }
      }
      if let picked { rule(at: picked) }
    }
    .chartXSelection(value: $picked)
    .chartLegend(.hidden)
    .chartYScale(domain: .automatic(includesZero: false))
    .chartXAxis {
      let dates = ticks ?? Self.axisDates(of: series, words: formatTick)
      AxisMarks(values: dates) { mark in
        // The words at each end stay over the chart, not past its edge.
        let isFirst = mark.index == 0
        let isLast = mark.index == dates.count - 1 && !isFirst
        AxisValueLabel(
          anchor: isFirst ? .topLeading : isLast ? .topTrailing : .top,
          collisionResolution: .greedy
        ) {
          if let date = mark.as(Date.self) { tick(formatTick(date)) }
        }
      }
    }
    .chartYAxis {
      AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { mark in
        AxisGridLine().foregroundStyle(theme.colors.border)
        AxisValueLabel {
          if let value = mark.as(Double.self) { tick(format(value)) }
        }
      }
    }
  }

  /// The times the axis names: at most four of the readings' own, none in the words of the one before.
  static func axisDates(of series: [ChartSeries], words: (Date) -> String) -> [Date] {
    let dates = Set(
      series.flatMap(\.points).filter { $0.value?.isFinite == true }.map(\.date)
    ).sorted()
    let places = shared([]) { try Client.axisPlaces(Double(dates.count)) }
    var last: String?
    return places.compactMap { place in
      let date = dates[Int(place)]
      let said = words(date)
      defer { last = said }
      return said == last ? nil : date
    }
  }

  func said(_ value: Double, of one: ChartSeries) -> String {
    shared(format(value)) { try Client.withUnit(format(value), unit: one.unit) }
  }

  private func tick(_ words: String) -> some View {
    Text(verbatim: words)
      .typeStyle(theme.type.tick, tabular: true)
      .foregroundStyle(theme.colors.textSecondary)
  }

  private func rule(at date: Date) -> some ChartContent {
    let (at, readings) = series.readings(nearest: date)
    return RuleMark(x: .value(title, at))
      .lineStyle(StrokeStyle(lineWidth: 1))
      .foregroundStyle(theme.colors.borderStrong)
      .annotation(
        position: .top, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))
      ) {
        ChartTip(
          title: formatDate(at),
          lines: readings.map { one, point in
            let reading = said(point.value ?? 0, of: one)
            return series.count > 1 ? "\(one.name)  \(reading)" : reading
          }
        )
        .background(
          theme.colors.popover,
          in: RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
        )
        .overlay(
          RoundedRectangle(cornerRadius: theme.radius.element, style: .circular).strokeBorder(
            theme.colors.border))
      }
  }

  private func color(_ index: Int) -> Color {
    theme.charts.solid(Self.fills[index % Self.fills.count]).color(in: scheme)
  }
}

extension [ChartSeries] {
  /// The nearest time that has a reading, and what each line read at that time.
  func readings(nearest date: Date) -> (Date, [(ChartSeries, ChartSeries.Point)]) {
    let known = flatMap { one in
      one.points.filter { $0.value?.isFinite == true }.map { (one, $0) }
    }
    let at = known.map(\.1.date).min {
      abs($0.timeIntervalSince(date)) < abs($1.timeIntervalSince(date))
    }
    return (at ?? date, known.filter { $0.1.date == at })
  }
}

extension Array {
  fileprivate var only: Element? { count == 1 ? self[0] : nil }
}

/// Fewer points than a chart has pixels, with every peak and dip kept.
enum ChartThinning {
  static let limit = 400

  static func thinned(_ series: ChartSeries) -> ChartSeries {
    guard series.points.count > limit else { return series }
    var thinned = series
    let step = Double(series.points.count) / Double(limit / 2)
    thinned.points = (0..<limit / 2).flatMap { bucket -> [ChartSeries.Point] in
      let from = Int(Double(bucket) * step)
      let to = Swift.min(series.points.count, Int(Double(bucket + 1) * step))
      let part = series.points[from..<Swift.max(from + 1, to)].filter { $0.value?.isFinite == true }
      guard let low = part.min(by: { $0.value! < $1.value! }),
        let high = part.max(by: { $0.value! < $1.value! })
      else { return [] }
      if low == high { return [low] }
      return low.date < high.date ? [low, high] : [high, low]
    }
    return thinned
  }
}

/// A tool's answer that is one number for each of some things, as bars.
public struct CategoryChart: View {
  private let title: String
  private let detail: String?
  private let value: String?
  private let note: String?
  private let rows: [ChartRow]
  private let format: (Double) -> String

  public init(
    title: String, detail: String? = nil, value: String? = nil, note: String? = nil,
    rows: [ChartRow], format: @escaping (Double) -> String
  ) {
    self.title = title
    self.detail = detail
    self.value = value
    self.note = note
    self.rows = rows.enumerated().map { index, row in
      var row = row
      row.fill = row.fill ?? (index == 0 ? .clear : .shade2)
      return row
    }
    self.format = format
  }

  public var body: some View {
    ChartCard(title: title, detail: detail, value: value, note: note) {
      RankedBars(rows, format: format)
    }
  }
}
