import SwiftUI

/// One step of a waterfall: when it began and ended, and how deep it is inside the others.
public struct WaterfallBar: Identifiable, Sendable, Hashable {
  public let id: String
  public var name: String
  public var depth: Int
  /// From the start of the whole, in the unit the chart's `format` reads.
  public var from: Double
  public var to: Double
  public var fill: ChartFill
  public var isFailed: Bool
  /// What a tip shows and VoiceOver says, such as the kind, the time and the cost.
  public var details: [String]

  public init(
    id: String, name: String, depth: Int, from: Double, to: Double, fill: ChartFill,
    isFailed: Bool = false, details: [String] = []
  ) {
    self.id = id
    self.name = name
    self.depth = depth
    self.from = from
    self.to = to
    self.fill = fill
    self.isFailed = isFailed
    self.details = details
  }
}

/// How busy two kinds of work were at one moment, each from 0 to 1.
public struct WaterfallActivity: Sendable, Hashable {
  public var at: Double
  public var model: Double
  public var tools: Double

  public init(at: Double, model: Double, tools: Double) {
    self.at = at
    self.model = model
    self.tools = tools
  }
}

/// The words a waterfall shows.
public struct WaterfallLabels: Sendable, Hashable {
  /// Says that a drag over the strip zooms in.
  public var zoom: String
  public var reset: String

  public init(zoom: String, reset: String) {
    self.zoom = zoom
    self.reset = reset
  }
}

/// Steps on one time axis. A drag over the strip on top picks the time to look at.
public struct BarWaterfall: View {
  private let bars: [WaterfallBar]
  private let activity: [WaterfallActivity]
  private let total: Double
  private let matches: Set<String>?
  private let labels: WaterfallLabels
  private let format: (Double) -> String
  private let onSelect: (WaterfallBar) -> Void
  private let selected: String?
  @State private var zoom: ClosedRange<Double>?
  @TypeGrowth(relativeTo: .caption2) private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  /// `total` is how long the whole took. `matches` are the bars a search found, or nil without one.
  public init(
    _ bars: [WaterfallBar], activity: [WaterfallActivity], total: Double, selected: String? = nil,
    matches: Set<String>? = nil, labels: WaterfallLabels, format: @escaping (Double) -> String,
    onSelect: @escaping (WaterfallBar) -> Void
  ) {
    self.bars = bars
    self.activity = activity
    self.total = total.isFinite ? max(total, .leastNormalMagnitude) : 1
    self.selected = selected
    self.matches = matches
    self.labels = labels
    self.format = format
    self.onSelect = onSelect
  }

  public var body: some View {
    let names = 132 * min(growth, 1.4)
    let shown = zoom ?? 0...total
    VStack(alignment: .leading, spacing: theme.space(2)) {
      HStack(spacing: theme.space(2)) {
        Text(verbatim: labels.zoom)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
        if zoom != nil {
          Button {
            zoom = nil
          } label: {
            HStack(spacing: theme.space(1)) {
              IconView(.zoomOut, size: 14)
              Text(verbatim: labels.reset)
            }
          }
          .buttonStyle(TheoremButtonStyle(.ghost))
        }
      }
      ActivityStrip(
        activity: activity, total: total, label: labels.zoom, format: format, zoom: $zoom
      )
      .padding(.leading, names)
      LazyVStack(spacing: 0) {
        ForEach(bars) { bar in
          WaterfallRow(
            bar: bar, range: shown, nameWidth: names, opacity: opacity(of: bar),
            isSelected: bar.id == selected, onSelect: onSelect)
        }
      }
      .background { WaterfallGrid().padding(.leading, names) }
      WaterfallAxis(range: shown, format: format).padding(.leading, names)
    }
    .padding(.trailing, theme.space(2))
  }

  /// Faint where a search passed the bar over. The whole is half as strong as its steps.
  private func opacity(of bar: WaterfallBar) -> Double {
    if let matches, !matches.contains(bar.id) { return 0.25 }
    if bar.depth == 0 { return 0.45 }
    return selected == nil || selected == bar.id ? 1 : 0.5
  }
}

private struct WaterfallRow: View {
  let bar: WaterfallBar
  let range: ClosedRange<Double>
  let nameWidth: CGFloat
  let opacity: Double
  let isSelected: Bool
  let onSelect: (WaterfallBar) -> Void
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Button {
      onSelect(bar)
    } label: {
      HStack(spacing: 0) {
        Text(verbatim: bar.name)
          .typeStyle(theme.type.tick)
          .foregroundStyle(bar.isFailed ? theme.charts.failed : theme.colors.textSecondary)
          .lineLimit(1)
          .padding(.leading, CGFloat(min(max(bar.depth, 0), 4)) * 8)
          .padding(.trailing, theme.space(2))
          .frame(width: nameWidth, alignment: .leading)
        SpanLayout(from: share(bar.from), to: share(bar.to)) {
          RoundedRectangle(cornerRadius: 4, style: .circular)
            .fill(theme.charts.style(bar.isFailed ? .failed : bar.fill, in: scheme))
            .opacity(isInRange ? opacity : 0)
        }
        .frame(height: 16)
        .clipped()
      }
      .frame(minHeight: ChartMetrics.rowHeight(isPressed: true))
      .background(isSelected ? theme.colors.hovered : ThemeColor(.clear))
    }
    .buttonStyle(PressableRowStyle())
    .help(([bar.name] + bar.details).joined(separator: "\n"))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(bar.name)
    .accessibilityValue(bar.details.joined(separator: ", "))
    .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
  }

  private var isInRange: Bool { bar.to >= range.lowerBound && bar.from <= range.upperBound }

  private func share(_ time: Double) -> Double {
    guard time.isFinite else { return 0 }
    let length = max(range.upperBound - range.lowerBound, .leastNormalMagnitude)
    return min(1, max(0, (time - range.lowerBound) / length))
  }
}

/// Places one bar from one share of the width to another, and never less than two points wide.
private struct SpanLayout: Layout {
  let from: Double
  let to: Double

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    proposal.replacingUnspecifiedDimensions(by: CGSize(width: 160, height: 16))
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    let width = max(2, bounds.width * CGFloat(max(0, to - from)))
    let x = min(bounds.width * CGFloat(from), bounds.width - width)
    subviews.first?.place(
      at: CGPoint(x: bounds.minX + x, y: bounds.minY),
      proposal: ProposedViewSize(width: width, height: bounds.height))
  }
}

private struct WaterfallGrid: View {
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: 0) {
      ForEach(0..<5, id: \.self) { index in
        DashedLine()
          .stroke(theme.colors.border, style: StrokeStyle(lineWidth: 1, dash: [2, 4]))
          .frame(width: 1)
        if index < 4 { Spacer(minLength: 0) }
      }
    }
    .accessibilityHidden(true)
  }
}

private struct DashedLine: Shape {
  func path(in rect: CGRect) -> Path {
    Path { path in
      path.move(to: CGPoint(x: rect.midX, y: rect.minY))
      path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
    }
  }
}

private struct WaterfallAxis: View {
  let range: ClosedRange<Double>
  let format: (Double) -> String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    // Fewer ticks where the words of five would touch.
    ViewThatFits(in: .horizontal) {
      ticks(5)
      ticks(3)
      ticks(2)
    }
    .accessibilityHidden(true)
  }

  private func ticks(_ count: Int) -> some View {
    HStack(spacing: theme.space(2)) {
      ForEach(0..<count, id: \.self) { index in
        if index > 0 { Spacer(minLength: 0) }
        Text(
          verbatim: format(
            range.lowerBound
              + (range.upperBound - range.lowerBound) * Double(index) / Double(count - 1))
        )
        .typeStyle(theme.type.tick, tabular: true)
        .foregroundStyle(theme.colors.textSecondary)
        .fixedSize()
      }
    }
  }
}

/// How busy the model and the tools were. A drag over it picks a stretch of time.
private struct ActivityStrip: View {
  let activity: [WaterfallActivity]
  let total: Double
  let label: String
  let format: (Double) -> String
  @Binding var zoom: ClosedRange<Double>?
  @State private var drag: ClosedRange<Double>?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme
  @Environment(\.layoutDirection) private var direction

  var body: some View {
    GeometryReader { proxy in
      Canvas { context, size in draw(in: &context, size: size) }
        .flipsForRightToLeftLayoutDirection(true)
        .overlay(alignment: .leading) {
          if let shown = drag ?? zoom {
            let width = proxy.size.width
            Rectangle()
              .fill(theme.colors.text.color(in: scheme).opacity(drag == nil ? 0.08 : 0.12))
              .overlay(Rectangle().strokeBorder(theme.colors.borderStrong))
              .frame(width: max(1, width * CGFloat((shown.upperBound - shown.lowerBound) / total)))
              .offset(x: width * CGFloat(shown.lowerBound / total))
          }
        }
        .contentShape(Rectangle())
        .gesture(
          DragGesture(minimumDistance: 4)
            .onChanged { drag = range($0, width: proxy.size.width) }
            .onEnded {
              let picked = range($0, width: proxy.size.width)
              if picked.upperBound - picked.lowerBound >= total / Double(max(activity.count, 24)) {
                zoom = picked
              }
              drag = nil
            })
    }
    .frame(height: 44)
    .accessibilityElement()
    .accessibilityLabel(label)
    .accessibilityValue(zoom.map { "\(format($0.lowerBound)) – \(format($0.upperBound))" } ?? "")
    .accessibilityAdjustableAction { direction in adjust(direction) }
  }

  /// VoiceOver halves the time shown around its middle, or doubles it.
  private func adjust(_ way: AccessibilityAdjustmentDirection) {
    let now = zoom ?? 0...total
    let half = (now.upperBound - now.lowerBound) / 2
    let middle = now.lowerBound + half
    switch way {
    case .increment: if half > total / 60 { zoom = middle - half / 2...middle + half / 2 }
    case .decrement:
      let wide = max(0, middle - half * 2)...min(total, middle + half * 2)
      zoom = wide.lowerBound <= 0 && wide.upperBound >= total ? nil : wide
    @unknown default: break
    }
  }

  private func range(_ drag: DragGesture.Value, width: CGFloat) -> ClosedRange<Double> {
    func time(_ x: CGFloat) -> Double {
      let share = Double(min(1, max(0, x / max(width, 1))))
      return (direction == .rightToLeft ? 1 - share : share) * total
    }
    let (one, other) = (time(drag.startLocation.x), time(drag.location.x))
    return min(one, other)...max(one, other)
  }

  private func draw(in context: inout GraphicsContext, size: CGSize) {
    guard activity.count > 1 else { return }
    func points(_ height: (WaterfallActivity) -> Double) -> [CGPoint] {
      activity.map {
        CGPoint(
          x: size.width * CGFloat(min(1, max(0, $0.at / total))),
          y: size.height * CGFloat(1 - min(2, max(0, height($0))) / 2))
      }
    }
    let floor = activity.map {
      CGPoint(x: size.width * CGFloat(min(1, max(0, $0.at / total))), y: size.height)
    }
    let model = points(\.model)
    let both = points { $0.model + $0.tools }
    context.fill(area(model, floor), with: .style(theme.charts.style(.clear, in: scheme)))
    context.fill(area(both, model), with: .style(theme.charts.style(.hatch, in: scheme)))
  }

  private func area(_ top: [CGPoint], _ bottom: [CGPoint]) -> Path {
    Path { path in
      path.addLines(top)
      for point in bottom.reversed() { path.addLine(to: point) }
      path.closeSubpath()
    }
  }
}
