import SwiftUI
import TheoremWire

/// What a tool gave back, as figures, charts, tables and pictures.
public struct ToolResult: View {
  private let output: JSONValue
  private let parts: [Client.ResultMedia]
  @State private var kept = Kept<Asked, ResultReading>()

  private struct Asked: Equatable {
    let output: JSONValue
    let parts: [Client.ResultMedia]
  }

  public init(_ output: JSONValue, parts: [Client.ResultMedia] = []) {
    self.output = output
    self.parts = parts
  }

  public var body: some View {
    let reading = kept(Asked(output: output, parts: parts)) { ResultReading(output, parts: parts) }
    ArrivalStream {
      // why: A figure's card is its reading, so the fields under it do not repeat it.
      ShapedData(output, title: words(.hostResponse), ledKeys: reading.layout.figures.map(\.key)) {
        if reading.hasLead { ResultLead(reading: reading) }
      }
    }
  }
}

/// What leads a result, worked out once.
@MainActor private struct ResultReading {
  var layout = Client.ResultLayout(figures: [], charts: [])
  var media = Client.ReturnedMedia(images: [], audio: [])
  var gallery: [GalleryFile] = []
  var others: [Client.ToolOutputRefPart] = []
  var hasLead = false

  init(_ output: JSONValue, parts: [Client.ResultMedia]) {
    self = shared(self) {
      var read = self
      read.layout = try Client.layoutResult(output)
      read.media = try Client.returnedMedia(parts, imageAlt: words(.hostImage))
      for (index, file) in try Client.referencesIn(parts).enumerated() {
        if try Client.showsInGallery(file.mimeType) {
          read.gallery.append(GalleryFile(file, id: "\(index):\(file.uri)"))
        } else {
          read.others.append(file)
        }
      }
      read.hasLead =
        try Client.hasLead(read.layout, media: read.media) || !read.gallery.isEmpty
        || !read.others.isEmpty
      return read
    }
  }
}

private struct ResultLead: View {
  let reading: ResultReading
  @State private var open: Int?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let pictures = reading.media.images.enumerated().map { index, image in
      MediaItem(
        id: "\(index)", url: URL(string: image.src), name: image.alt, label: image.alt,
        fallback: image.alt)
    }
    VStack(alignment: .leading, spacing: theme.space(3)) {
      CardWall(minWidth: 260) {
        ForEach(reading.layout.figures, id: \.key) { figure in
          ChartCard(title: figure.label, value: ChartNumber.text(figure.value, unit: figure.unit)) {
          }
          .arrives("figure:\(figure.key)")
        }
        ForEach(Array(reading.layout.charts.enumerated()), id: \.offset) { index, chart in
          ToolResultChart(chart: chart).arrives("chart:\(index)")
        }
        ForEach(Array(pictures.enumerated()), id: \.offset) { index, item in
          ResultPicture(item: item) { open = index }.arrives("image:\(index)")
        }
      }
      ForEach(Array(reading.media.audio.enumerated()), id: \.offset) { index, clip in
        VoicePart(url: URL(string: clip.src), mimeType: clip.mimeType, from: .assistant)
          .arrives("audio:\(index)")
      }
      if !reading.gallery.isEmpty { MediaGallery(files: reading.gallery).arrives("gallery") }
      ForEach(Array(reading.others.enumerated()), id: \.offset) { index, file in
        ReferencedMedia(file: file).arrives("file:\(index)")
      }
    }
    .screenMediaViewer(pictures, index: $open)
  }
}

/// A picture a tool gave back, cut to the shape of the cards beside it.
private struct ResultPicture: View {
  let item: MediaItem
  let onOpen: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    MediaReader(item: item) { state in
      Button(action: onOpen) {
        Rectangle().fill(theme.colors.neutral)
          .aspectRatio(4 / 3, contentMode: .fit)
          .overlay {
            switch state {
            case .loaded(let picture):
              PictureFace(picture: picture).aspectRatio(picture.ratio, contentMode: .fill)
            case .failed:
              Text(verbatim: item.fallback).typeStyle(theme.type.supporting)
                .foregroundStyle(theme.colors.textSecondary)
            case .loading: EmptyView()
            }
          }
          .clipShape(shape)
          .overlay(shape.strokeBorder(theme.colors.border))
      }
      .buttonStyle(PressableRowStyle())
      .accessibilityLabel(item.label)
      .accessibilityAddTraits(.isImage)
    }
  }

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: theme.radius.container) }
}

/// A number of a chart: two decimals at most, with its unit.
@MainActor enum ChartNumber {
  static func text(_ value: Double, unit: String? = nil) -> String {
    let number = value.formatted(
      .number.precision(.fractionLength(0...2)).locale(Formats.locale))
    return shared(number) { try Client.withUnit(number, unit: unit) }
  }
}

private struct ToolResultChart: View {
  let chart: Client.ResultChart

  var body: some View {
    switch chart {
    case .time(let chart): TimeCard(chart: chart)
    case .category(let chart): CategoryCard(chart: chart)
    case .unknown: EmptyView()
    }
  }
}

/// Readings over time: the first is the figure, and the span of all of them its note.
private struct TimeCard: View {
  let chart: Client.ResultChartTime
  @State private var kept = Kept<Client.ResultChartTime, Reading>()

  private struct Reading {
    var value = ""
    var note = ""
    var series: [ChartSeries] = []
    /// In the order of the rows, so that the same time always reads the same.
    var words: [(date: Date, said: Client.ChartDate)] = []
  }

  var body: some View {
    let reading = kept(chart) { read() }
    if !reading.series.isEmpty {
      TimeChart(
        title: chart.title, value: reading.value, note: reading.note, series: reading.series,
        format: { ChartNumber.text($0) },
        formatTick: { near($0, in: reading.words)?.tick ?? "" },
        formatDate: { near($0, in: reading.words)?.when ?? "" })
    }
  }

  private func near(
    _ date: Date, in known: [(date: Date, said: Client.ChartDate)]
  ) -> Client.ChartDate? {
    known.min {
      abs($0.date.timeIntervalSince(date)) < abs($1.date.timeIntervalSince(date))
    }?.said
  }

  private func read() -> Reading {
    let texts = chart.rows.map { row in
      if case .string(let text) = row[chart.x] { text } else { "" }
    }
    let said = shared([]) { try Client.chartDates(texts) }
    let dates = texts.map { text -> Date? in
      switch shared(.none, { try Client.plainReading(.string(text)) }) {
      case .date(let read), .dateTime(let read): read.date
      default: nil
      }
    }
    let values = chart.series.map { series in chart.rows.map { $0[series.key]?.number } }
    guard let lead = chart.series.first, let first = values.first?.lazy.compactMap({ $0 }).first,
      let low = values.joined().compactMap({ $0 }).min(),
      let high = values.joined().compactMap({ $0 }).max()
    else { return Reading() }
    var reading = Reading()
    reading.value = ChartNumber.text(first, unit: lead.unit)
    reading.note = "\(ChartNumber.text(low))–\(ChartNumber.text(high, unit: lead.unit))"
    reading.words = zip(dates, said).compactMap { date, said in date.map { ($0, said) } }
    reading.series = zip(chart.series, values).map { series, values in
      ChartSeries(
        id: series.key, name: series.label, unit: series.unit,
        points: zip(dates, values).compactMap { date, value in
          date.map { ChartSeries.Point(date: $0, value: value) }
        })
    }
    return reading
  }
}

/// Things ranked by one number: the first is the figure.
private struct CategoryCard: View {
  let chart: Client.ResultChartCategory

  var body: some View {
    if let top = chart.rows.first {
      let unit = chart.series.unit
      CategoryChart(
        title: chart.title, value: ChartNumber.text(top.value, unit: unit), note: top.label,
        rows: chart.rows.enumerated().map {
          ChartRow(id: String($0), name: $1.label, value: $1.value)
        },
        format: { ChartNumber.text($0, unit: unit) })
    }
  }
}

extension JSONValue {
  fileprivate var number: Double? {
    switch self {
    case .int(let value): Double(value)
    case .double(let value): value
    default: nil
    }
  }
}
