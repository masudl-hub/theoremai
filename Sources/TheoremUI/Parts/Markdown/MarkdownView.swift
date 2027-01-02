import SwiftUI

/// The words Markdown shows or says.
public struct MarkdownLabels: Sendable, Hashable {
  public var code: CodeLabels
  /// What VoiceOver calls the box of a task in a list.
  public var task: String

  public init(code: CodeLabels, task: String) {
    self.code = code
    self.task = task
  }
}

/// Markdown, set whole or as it streams. Text that is finished is read and laid out once.
///
/// An app catches a link with SwiftUI's own `openURL` environment value.
public struct MarkdownView: View {
  public enum Density: Sendable, Hashable { case regular, compact }

  /// A reply, or a model's thought, which is smaller and quieter.
  public enum Tone: Sendable, Hashable { case reply, thought }

  private let text: String
  private let isStreaming: Bool
  private let style: MarkdownStyle
  private let labels: MarkdownLabels
  private let detectLanguage: (@Sendable (String) -> String?)?
  @State private var stream = MarkdownStream()
  @State private var tick = 0
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  /// `headingLevelStart` is the level a first-level heading takes, so that a reply's headings sit
  /// under the page's own. `margins` replaces the room around each block. `detectLanguage` names the
  /// language of code whose fence names none.
  /// `numbersRoom` widens the room that an outer list's numbers stand in, for large words in a box
  /// that clips.
  public init(
    _ text: String, isStreaming: Bool = false, density: Density = .regular,
    tone: Tone = .reply, headingLevelStart: Int = 1, labels: MarkdownLabels,
    margins: MarkdownMargins? = nil, numbersRoom: CGFloat = 0,
    detectLanguage: (@Sendable (String) -> String?)? = nil
  ) {
    self.text = text
    self.isStreaming = isStreaming
    self.style = MarkdownStyle(
      isCompact: density == .compact || tone == .thought, isThought: tone == .thought,
      headingLevelStart: headingLevelStart, given: margins,
      numbersRoom: numbersRoom)
    self.labels = labels
    self.detectLanguage = detectLanguage
  }

  public var body: some View {
    // The clock turns `tick`, which asks for the next letters.
    let _ = tick
    let reveals = isStreaming && !reducesMotion
    let shown = stream.shown(of: text, reveals: reveals)
    let sections = stream.sections(
      of: shown, isStreaming: isStreaming, detectLanguage: detectLanguage)
    let fade = reveals ? stream.fade(over: theme.motion.medium) : nil
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(sections.enumerated()), id: \.element.id) { index, section in
        MarkdownBlocks(
          blocks: section.blocks, style: style, labels: labels,
          above: index == 0 ? nil : sections[index - 1].blocks.last,
          fade: index == sections.count - 1 ? fade : nil
        )
        .equatable()
      }
    }
    .padding(.top, outerRoom(.top, sections.first?.blocks.first))
    .padding(.bottom, outerRoom(.bottom, sections.last?.blocks.last))
    .frame(maxWidth: .infinity, alignment: .leading)
    .task(id: Clock(isOn: reveals, length: reveals ? text.utf8.count : 0)) {
      guard reveals else { return }
      while !Task.isCancelled, stream.advance(in: text, fade: theme.motion.medium) {
        tick &+= 1
        try? await Task.sleep(for: .milliseconds(24))
      }
      if !Task.isCancelled { tick &+= 1 }
    }
  }

  private func outerRoom(_ edge: VerticalEdge, _ block: MarkdownBlock?) -> CGFloat {
    guard let given = style.given, given.outer.contains(edge), let block else { return 0 }
    let margins = style.margins(of: block)
    return edge == .top ? max(0, margins.before - given.above) : margins.after
  }

  private struct Clock: Hashable {
    let isOn: Bool
    let length: Int
  }
}

/// How much of a streamed text shows, and its blocks.
@MainActor final class MarkdownStream {
  private(set) var document = MarkdownDocument()
  private var source = ""
  private var wasStreaming = false
  private var isRead = false
  /// How much of the text shows, in UTF-8. Nil until the view first appears.
  private var shownCount: Int?
  /// The letters that came in lately, the newest last.
  private var arrivals: [(count: Int, time: ContinuousClock.Instant)] = []

  /// The text that shows. What is there when the view appears shows at once.
  func shown(of text: String, reveals: Bool) -> String {
    guard reveals, let count = shownCount, count < text.utf8.count else {
      if !reveals || shownCount == nil || shownCount! > text.utf8.count {
        shownCount = text.utf8.count
        arrivals = []
      }
      return text
    }
    return String(text[..<Self.boundary(in: text, at: count)])
  }

  /// Shows some more letters. False once all show and none still fades in.
  func advance(in text: String, fade: Double) -> Bool {
    let now = ContinuousClock.now
    arrivals.removeAll { now - $0.time > .seconds(fade) }
    let from = min(shownCount ?? 0, text.utf8.count)
    let behind = text.utf8.count - from
    guard behind > 0 else { return !arrivals.isEmpty }
    let end = Self.boundary(in: text, at: from + max(24, behind / 8))
    let start = Self.boundary(in: text, at: from)
    arrivals.append((text[start..<end].count, now))
    shownCount = text.utf8.distance(from: text.startIndex, to: end)
    return true
  }

  func fade(over seconds: Double) -> TextFade? {
    let now = ContinuousClock.now
    let steps = arrivals.reversed().compactMap { arrival -> TextFade.Step? in
      let age = (now - arrival.time) / .seconds(max(seconds, 0.001))
      return age >= 1 ? nil : TextFade.Step(count: arrival.count, opacity: max(0.1, age))
    }
    return steps.isEmpty ? nil : TextFade(steps: steps)
  }

  func sections(
    of text: String, isStreaming: Bool, detectLanguage: MarkdownDocument.LanguageDetector?
  ) -> [MarkdownDocument.Section] {
    if !isRead || isStreaming != wasStreaming || text != source {
      document.update(text, isStreaming: isStreaming, detectLanguage: detectLanguage)
      source = text
      wasStreaming = isStreaming
      isRead = true
    }
    return document.sections
  }

  /// The end of the letter at `count`, so that no letter shows in part.
  private static func boundary(in text: String, at count: Int) -> String.Index {
    guard count < text.utf8.count else { return text.endIndex }
    var index = text.utf8.index(text.startIndex, offsetBy: count)
    while index < text.endIndex, index.samePosition(in: text) == nil {
      index = text.utf8.index(after: index)
    }
    return index
  }
}

/// Blocks under one another, with their margins.
struct MarkdownBlocks: View, Equatable {
  let blocks: [MarkdownBlock]
  let style: MarkdownStyle
  let labels: MarkdownLabels
  /// The block before the first of these, whose margin meets theirs.
  var above: MarkdownBlock?
  var fade: TextFade?
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.layoutDirection) private var direction

  nonisolated static func == (one: Self, other: Self) -> Bool {
    one.blocks == other.blocks && one.style == other.style && one.labels == other.labels
      && one.above == other.above && one.fade == other.fade
  }

  var body: some View {
    let laidOut = laidOut
    let rows = laidOut.rows
    VStack(alignment: .leading, spacing: 0) {
      ForEach(rows) { row in
        MarkdownRowView(
          row: row, style: style, labels: labels, fade: row.id == rows.last?.id ? fade : nil)
      }
    }
    .padding(.bottom, laidOut.room)
  }

  private var laidOut: MarkdownRows {
    let type = style.isThought ? theme.type.supporting : theme.type.body
    var rows = MarkdownRows(
      style: style, quoteInset: theme.space(4) + QuoteBars.width, markerGap: theme.space(2),
      markerSide: theme.space(4) * growth, letterSize: type.size * growth,
      numbersRoom: style.numbersRoom * growth, itemGap: theme.space(1), itemInset: theme.space(1))
    rows.add(blocks, under: above, direction: direction)
    return rows
  }
}

private struct MarkdownRowView: View {
  let row: MarkdownRow
  let style: MarkdownStyle
  let labels: MarkdownLabels
  let fade: TextFade?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.displayScale) private var displayScale

  var body: some View {
    let side = row.markers.first?.direction ?? row.direction
    let isRightToLeft = side == .rightToLeft
    HStack(alignment: .firstTextBaseline, spacing: 0) {
      markers(on: side, edge: .leading)
      content
        .frame(maxWidth: .infinity, alignment: .leading)
        .environment(\.layoutDirection, row.direction)
        .padding(.leading, isRightToLeft ? row.right : row.left)
        .padding(.trailing, isRightToLeft ? row.left : row.right)
      // A list that reads the other way has its markers on the other side.
      markers(on: isRightToLeft ? .leftToRight : .rightToLeft, edge: .trailing)
    }
    .padding(.top, row.room)
    .overlay {
      if !row.bars.isEmpty {
        QuoteBars(bars: row.bars, scale: displayScale)
          .fill(theme.colors.borderStrong)
          .environment(\.layoutDirection, .leftToRight)
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      }
    }
    .environment(\.layoutDirection, side)
  }

  private func markers(on side: LayoutDirection, edge: Edge.Set) -> some View {
    let markers = row.markers.filter { $0.direction == side }
    let ordered = Array((edge == .leading ? markers : markers.reversed()).enumerated())
    return ForEach(ordered, id: \.offset) { _, marker in
      MarkdownMarker(marker: marker, labels: labels, type: bodyType, ink: ink(marker.isQuiet))
        .frame(width: marker.width, alignment: edge == .leading ? .trailing : .leading)
        .padding(edge, marker.before)
        .environment(\.layoutDirection, side)
    }
  }

  private func ink(_ isQuiet: Bool) -> ThemeColor {
    style.isThought || isQuiet ? theme.colors.textSecondary : theme.colors.text
  }

  private var bodyType: TypeStyle { style.isThought ? theme.type.supporting : theme.type.body }

  @ViewBuilder private var content: some View {
    let ink = ink(row.isQuiet)
    switch row.block {
    case .paragraph(let text): InlineText(text, type: bodyType, color: ink, fade: fade)
    case .heading(let level, let text): heading(level + style.headingLevelStart - 1, text, ink)
    case .code(let language, let text):
      CodeBlock(text, language: language, labels: labels.code, wraps: true, folds: true)
    case .table(let table): MarkdownTableView(table: table, type: bodyType, ink: ink)
    case .image(let url, let alt): MarkdownImage(url: url, alt: alt, type: bodyType)
    case .rule: Rectangle().fill(theme.colors.border).frame(height: 1).accessibilityHidden(true)
    // Rows hold what these hold.
    case .quote, .list: EmptyView()
    }
  }

  private func heading(_ level: Int, _ text: AttributedString, _ ink: ThemeColor) -> some View {
    let levels: [AccessibilityHeadingLevel] = [.h1, .h2, .h3, .h4, .h5, .h6]
    return InlineText(
      text,
      type: style.isThought
        ? theme.type.supporting.with(weight: theme.type.strong) : theme.type.heading(level),
      color: ink, fade: fade
    )
    .accessibilityAddTraits(.isHeader)
    .accessibilityHeading(levels[min(max(level, 1), 6) - 1])
  }
}

/// What stands before a list's item.
private struct MarkdownMarker: View {
  let marker: MarkdownRow.Marker
  let labels: MarkdownLabels
  let type: TypeStyle
  let ink: ThemeColor
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let isDone = marker.item.isDone {
      Image(systemName: isDone ? "checkmark.square.fill" : "square")
        .font(.system(size: type.size * growth))
        .foregroundStyle(isDone ? theme.colors.accent : theme.colors.borderControl)
        .accessibilityRepresentation {
          Toggle(labels.task, isOn: .constant(isDone)).disabled(true)
        }
    } else if marker.list.isOrdered {
      Text(verbatim: ListNumber.text(marker.item.number, marker.depth))
        .typeStyle(type, tabular: true)
        .foregroundStyle(ink)
        .fixedSize()
    } else {
      // The words' own line, which the dot stands in the middle of.
      Text(verbatim: " ")
        .typeStyle(type)
        .frame(width: marker.width)
        .overlay { ListDot(depth: marker.depth, side: 6 * growth).foregroundStyle(ink) }
        .accessibilityHidden(true)
    }
  }
}

/// The dot of a list, a ring in a list that one holds, and a square deeper.
private struct ListDot: View {
  let depth: Int
  let side: CGFloat

  var body: some View {
    Group {
      switch depth % 3 {
      case 0: Circle()
      case 1: Circle().strokeBorder(lineWidth: 1)
      default: Rectangle()
      }
    }
    .frame(width: side, height: side)
  }
}

/// The numbers of lists inside lists.
enum ListNumber {
  /// The number of an item in a list that `depth` others hold.
  static func text(_ value: Int, _ depth: Int) -> String {
    switch depth {
    case 0: "\(value)."
    case 1: letters(value) + "."
    default: roman(value) + "."
    }
  }

  static func letters(_ value: Int) -> String {
    guard value > 0 else { return "\(value)" }
    var value = value
    var letters = ""
    while value > 0 {
      value -= 1
      letters = String(UnicodeScalar(UInt8(97 + value % 26))) + letters
      value /= 26
    }
    return letters
  }

  static func roman(_ value: Int) -> String {
    guard (1..<4000).contains(value) else { return "\(value)" }
    let steps = [
      (1000, "m"), (900, "cm"), (500, "d"), (400, "cd"), (100, "c"), (90, "xc"), (50, "l"),
      (40, "xl"), (10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i"),
    ]
    var left = value
    var roman = ""
    for (size, letters) in steps {
      while left >= size {
        roman += letters
        left -= size
      }
    }
    return roman
  }
}

private struct MarkdownImage: View {
  let url: URL
  let alt: String
  let type: TypeStyle
  /// The picture that the person asked for.
  @State private var asked: URL?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.pictureHosts) private var hosts

  var body: some View {
    if asked == url || hosts.allow(url) || PictureCache.shared.picture(at: url) != nil {
      picture
    } else {
      Button {
        asked = url
      } label: {
        FileToken(
          [alt, url.host() ?? ""].filter { !$0.isEmpty }.joined(separator: " · "), icon: .fileImage)
      }
      .buttonStyle(PressableRowStyle())
    }
  }

  private var picture: some View {
    MediaReader(url: url) { state in
      switch state {
      case .loaded(let picture):
        PictureFace(picture: picture)
          .aspectRatio(picture.size, contentMode: .fit)
          .frame(maxWidth: picture.size.width)
          .clipShape(RoundedRectangle(cornerRadius: theme.radius.element, style: .circular))
          .accessibilityElement()
          .accessibilityLabel(alt)
          .accessibilityAddTraits(.isImage)
      case .loading:
        RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
          .fill(theme.colors.neutral)
          .frame(maxWidth: 320)
          .frame(height: 160)
          .accessibilityLabel(alt)
      case .failed:
        Text(verbatim: alt.isEmpty ? url.lastPathComponent : alt)
          .typeStyle(type)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
  }
}
