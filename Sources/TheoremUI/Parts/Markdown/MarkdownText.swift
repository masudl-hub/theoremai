import SwiftUI

/// How a stretch of Markdown is set.
struct MarkdownStyle: Equatable {
  var isCompact: Bool
  var isThought: Bool
  var headingLevelStart: Int

  /// The room before and after a block, in points. Two that meet do not add up.
  func margins(of block: MarkdownBlock) -> (before: CGFloat, after: CGFloat) {
    switch block {
    case .heading(let level, _):
      let isLarge = level + headingLevelStart - 1 <= 2
      if isCompact { return isLarge ? (16, 8) : (12, 4) }
      return isLarge ? (24, 12) : (16, 8)
    case .paragraph, .list: return isCompact ? (4, 4) : (12, 12)
    case .code, .quote, .table: return isCompact ? (8, 8) : (16, 16)
    case .rule: return isCompact ? (12, 12) : (24, 24)
    case .image: return isCompact ? (8, 8) : (12, 12)
    }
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
    Text(styled)
      .typeStyle(type)
      .textSelection(.enabled)
      .fixedSize(horizontal: false, vertical: true)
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
        part.font = theme.type.font(code, scale: growth)
        part.backgroundColor = theme.colors.neutral.color(in: scheme)
      } else if !intent.isDisjoint(with: [.emphasized, .stronglyEmphasized]) {
        var style = type
        if intent.contains(.stronglyEmphasized), style.weight != .bold { style.weight = .semibold }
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
