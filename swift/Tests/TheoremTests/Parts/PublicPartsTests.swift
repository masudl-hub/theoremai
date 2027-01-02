import Foundation
import SwiftUI
import Testing
// Not `@testable`: this file sees only what an app sees.
import TheoremUI
import TheoremWire

@MainActor @Suite struct PublicPartsTests {
  @Test func anAppBuildsEveryValue() {
    let code = CodeLabels(copy: "", copied: "", code: "")
    _ = MarkdownView("", labels: MarkdownLabels(code: code, task: ""))
    _ = CodeBlock("", labels: code)
    _ = RefText([])
    _ = CitationRow(
      [CitationItem(id: "", title: "")], label: "", itemLabel: { "\($0)\($1)" },
      moreLabel: { "\($0)" })

    let rows = [ChartRow(id: "", name: "", value: 0)]
    _ = RankedBars(rows) { "\($0)" }
    _ = RadialBars(rows) { "\($0)" }
    _ = Sunburst([SunburstPart(id: "", name: "")]) { "\($0)" }
    _ = ShareChart(title: "", rows: rows)
    _ = CategoryChart(title: "", rows: rows) { "\($0)" }
    _ = TimeChart(
      title: "", series: [ChartSeries(id: "", name: "", points: [.init(date: .now, value: nil)])],
      format: { "\($0)" }, formatTick: { "\($0)" }, formatDate: { "\($0)" })
    _ = ColumnChart(
      title: "", parts: [ChartPart(id: "", name: "", fill: .clear)],
      columns: [ChartColumn(id: "", name: "", values: [])], format: { "\($0)" })
    _ = BarWaterfall(
      [WaterfallBar(id: "", name: "", depth: 0, from: 0, to: 1, fill: .hatch)],
      activity: [WaterfallActivity(at: 0, model: 0, tools: 0)], total: 1,
      labels: WaterfallLabels(zoom: "", reset: ""), format: { "\($0)" }, onSelect: { _ in })

    let item = MediaItem(id: "", url: nil, name: "", label: "", fallback: "")
    let viewer = MediaViewerLabels(
      viewer: "", close: "", previous: "", next: "", zoom: "", zoomedIn: "", zoomedOut: "",
      position: { "\($0)\($1)" })
    _ = MediaViewer(items: [item], index: .constant(0), labels: viewer) {}
    _ = PictureCard(item) {}
    _ = PictureGroup([item]) { _ in }
    _ = QrCode(QrShape(size: 1, modules: [.init(x: 0, y: 0)], eyes: []), label: "")
    _ = VoiceNote(url: nil, labels: VoiceNoteLabels(play: "", pause: ""))
    _ = InkWaveform(.pill, status: .speaking) { InkWaveLevels(input: 1, output: 0) }

    let map = SpaceMap(
      id: "", documents: [.init(index: 0, position: .zero, cluster: 0)], clusterCount: 1,
      geometry: SpaceGeometry())
    let query = SpaceQuery(position: .zero, matches: [], geometry: SpaceGeometry())
    _ = EmbeddingSpaceView(map, query: query, selected: .constant(nil), label: "") { "\($0)" }

    _ = SidePanelToggle(
      isOpen: .constant(true), labels: SidePanelLabels(name: "", show: "", hide: "", resize: ""))
    _ = ApprovalCard(
      title: "", labels: ApprovalLabels(approve: "", deny: "", input: "", code: code)
    ) { _ in }
    _ = AuthChallengeCard(
      .init(slot: "", authType: .oauth2, service: "", message: ""), toolName: ""
    ) { _ in }
    _ = PaneState(title: "")
    _ = PaneLoading(label: "", since: .now) { "\($0)" }
  }

  @Test func anAppReplacesTheThemeAndIcons() {
    var theme = TheoremTheme.standard
    theme.colors.accent = ThemeColor(0xff0000, 0x00ff00)
    theme.type = TypeScale.standard
    theme.type.body = TypeStyle(size: 20)
    theme.shadows.low = [.init(color: ThemeColor(.black), blur: 1, y: 1)]
    theme.spacingUnit = 5
    #expect(theme != .standard)
    #expect(theme.space(2) == 10)

    theme.spacingSteps = [3: 2]
    #expect([2, 3, 4].map(theme.space) == [10, 10, 20])

    let icons = TheoremIcons([
      .close: .symbol("star"), .copy: .image(Image(systemName: "star")),
      .sending: .view { side in AnyView(Circle().frame(width: side)) },
    ])
    if case .symbol(let name) = icons[.close] { #expect(name == "star") } else { Issue.record() }

    _ = Text("").theoremTheme(theme, appearance: .dark).theoremIcons(icons)
      .theoremMediaViewer { context in Button("\(context.items.count)", action: context.close) }
      .environment(\.theoremInkWave) { frame in Array(repeating: 0, count: frame.count) }
      .environment(\.theoremPictureFetch) { _ in Data() }
  }
}
