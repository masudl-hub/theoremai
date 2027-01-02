import SwiftUI

/// How a stretch of Markdown is set.
struct MarkdownStyle: Equatable {
  var isCompact: Bool
  var isThought: Bool
  var headingLevelStart: Int
  /// The margins that the app gives in place of these.
  var given: MarkdownMargins?
  /// What the numbers of a list take beside the room that every marker has.
  var numbersRoom: CGFloat = 0

  /// The room before and after a block, in points. Two that meet do not add up.
  func margins(of block: MarkdownBlock) -> (before: CGFloat, after: CGFloat) {
    if let given {
      if case .heading = block { return (given.heading.before, given.heading.after) }
      return (given.block.before, given.block.after)
    }
    switch block {
    case .heading(let level, _):
      let isLarge = level <= 3
      if isCompact { return isLarge ? (16, 8) : (12, 4) }
      return isLarge ? (24, 12) : (16, 8)
    case .paragraph, .list: return isCompact ? (4, 4) : (12, 12)
    case .code, .quote, .table: return isCompact ? (8, 8) : (16, 16)
    case .rule: return isCompact ? (12, 12) : (24, 24)
    case .image: return isCompact ? (8, 8) : (12, 12)
    }
  }
}

/// The room over and under each of a text's blocks, for words set at their own rhythm, such as an
/// article's. Two margins that meet do not add up: the larger one stands.
public struct MarkdownMargins: Sendable, Hashable {
  public struct Pair: Sendable, Hashable {
    public var before: CGFloat
    public var after: CGFloat

    public init(before: CGFloat, after: CGFloat) {
      self.before = before
      self.after = after
    }
  }

  /// A heading's, at every level.
  public var heading: Pair
  /// Every other block's.
  public var block: Pair
  /// The ends of the text where the margin of the block there shows too.
  public var outer: Set<VerticalEdge>
  /// Room that already stands over the text, which the first block's margin takes in.
  public var above: CGFloat

  public init(heading: Pair, block: Pair, outer: Set<VerticalEdge> = [], above: CGFloat = 0) {
    self.heading = heading
    self.block = block
    self.outer = outer
    self.above = above
  }
}

/// How visible the last letters of a text are while it comes in: the newest first.
struct TextFade: Equatable {
  struct Step: Equatable {
    let count: Int
    let opacity: Double
  }

  var steps: [Step]
}

/// Which way text reads, by its first letter that has a direction.
enum TextDirection {
  static func of(_ text: some StringProtocol) -> LayoutDirection? {
    for scalar in text.unicodeScalars.prefix(400) {
      let value = scalar.value
      if (0x590...0x8ff).contains(value) || (0xfb1d...0xfdff).contains(value)
        || (0xfe70...0xfeff).contains(value) || (0x10800...0x10fff).contains(value)
        || (0x1e800...0x1efff).contains(value)
      {
        if scalar.properties.isAlphabetic { return .rightToLeft }
      } else if scalar.properties.isAlphabetic {
        return .leftToRight
      }
    }
    return nil
  }
}

/// One run of Markdown text: its emphasis, code and links in the theme's look.
struct InlineText: View {
  let text: AttributedString
  var type: TypeStyle
  var color: ThemeColor
  var fade: TextFade?
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme
  @Environment(\.linkSchemes) private var linkSchemes

  init(_ text: AttributedString, type: TypeStyle, color: ThemeColor, fade: TextFade? = nil) {
    self.text = text
    self.type = type
    self.color = color
    self.fade = fade
    _growth = TypeGrowth(relativeTo: type.relativeTo)
  }

  var body: some View {
    words
      .textSelection(.enabled)
      .fixedSize(horizontal: false, vertical: true)
  }

  @ViewBuilder private var words: some View {
    let styled = styled
    if #available(iOS 18, macOS 15, *), styled.runs.contains(where: { $0.backgroundColor != nil }) {
      CodeGround.marked(styled).typeStyle(type)
        .textRenderer(CodeGround(color: theme.colors.neutral.color(in: scheme)))
    } else {
      Text(styled).typeStyle(type)
    }
  }

  private var styled: AttributedString {
    var styled = AttributedString()
    let ink = color.color(in: scheme)
    for run in text.runs {
      var part = AttributedString(text[run.range].characters)
      let intent = run.inlinePresentationIntent ?? []
      part.foregroundColor = ink
      if intent.contains(.code) {
        var code = theme.type.code
        // Code in a heading keeps the heading's size.
        code.size = type.size * theme.type.code.size / max(1, theme.type.body.size)
        code.weight = type.weight
        let room = theme.type.noBreakSpace(code, scale: growth, width: theme.space(1))
        part = room + part + room
        part.foregroundColor = ink
        part.font = theme.type.font(code, scale: growth)
        part.backgroundColor = theme.colors.neutral.color(in: scheme)
      } else if !intent.isDisjoint(with: [.emphasized, .stronglyEmphasized]) {
        var style = type
        if intent.contains(.stronglyEmphasized), style.weight != .bold {
          style.weight = theme.type.strong
        }
        let font = theme.type.font(style, scale: growth)
        part.font = intent.contains(.emphasized) ? font.italic() : font
      }
      if intent.contains(.strikethrough) {
        part.strikethroughStyle = .single
        part.foregroundColor = theme.colors.textSecondary.color(in: scheme)
      }
      if let link = run.link, linkSchemes.opens(link) {
        part.link = link
        part.foregroundColor = theme.colors.textAccent.color(in: scheme)
        part.underlineStyle = .single
      }
      styled.append(part)
    }
    if let fade { dim(&styled, fade) }
    styled.append(AttributedString(LineEnd.joiners))
    return styled
  }

  private func dim(_ text: inout AttributedString, _ fade: TextFade) {
    var end = text.endIndex
    for step in fade.steps {
      let start =
        text.index(end, offsetByCharacters: -min(step.count, text[..<end].characters.count))
      let ranges = text[start..<end].runs.map { ($0.range, $0.foregroundColor) }
      for (range, color) in ranges {
        text[range].foregroundColor = (color ?? .primary).opacity(step.opacity)
      }
      end = start
      if end == text.startIndex { return }
    }
  }
}

/// Draws the ground under code in a line of text, with round corners.
@available(iOS 18, macOS 15, *)
private struct CodeGround: TextRenderer {
  private struct Mark: TextAttribute {}

  let color: Color

  /// `text` with its code marked for this to draw the ground of.
  static func marked(_ text: AttributedString) -> Text {
    text.runs[\.backgroundColor].reduce(Text(verbatim: "")) { words, run in
      var part = AttributedString(text[run.1])
      guard run.0 != nil else { return words + Text(part) }
      part.backgroundColor = nil
      return words + Text(part).customAttribute(Mark())
    }
  }

  func draw(layout: Text.Layout, in context: inout GraphicsContext) {
    for line in layout {
      var ground: CGRect?
      for run in line {
        if run[Mark.self] != nil {
          let box = run.typographicBounds.rect
          ground = ground?.union(box) ?? box
        } else {
          fill(&ground, in: context)
        }
      }
      fill(&ground, in: context)
      context.draw(line)
    }
  }

  private func fill(_ ground: inout CGRect?, in context: GraphicsContext) {
    guard let box = ground else { return }
    context.fill(
      Path(roundedRect: box, cornerRadius: 4, style: .circular), with: .color(color))
    ground = nil
  }
}
