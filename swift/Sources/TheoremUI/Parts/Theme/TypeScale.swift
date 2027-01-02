import SwiftUI

/// The size, weight and line height of one kind of text. The size grows with Dynamic Type.
public struct TypeStyle: Sendable, Hashable {
  public var size: CGFloat
  public var weight: Font.Weight
  /// Line height as a multiple of the size.
  public var leading: CGFloat
  /// The system style whose Dynamic Type steps the size follows.
  public var relativeTo: Font.TextStyle
  public var isCode: Bool

  public init(
    size: CGFloat, weight: Font.Weight = .regular, leading: CGFloat = 1.4,
    relativeTo: Font.TextStyle = .body, isCode: Bool = false
  ) {
    self.size = size
    self.weight = weight
    self.leading = leading
    self.relativeTo = relativeTo
    self.isCode = isCode
  }

  func with(weight: Font.Weight) -> TypeStyle {
    var copy = self
    copy.weight = weight
    return copy
  }
}

/// The text styles Theorem's views use.
public struct TypeScale: Sendable, Hashable {
  /// The font family of plain text, or nil for the system font.
  public var family: String?
  /// The font family of code, or nil for the system's monospaced font.
  public var codeFamily: String?
  public var body: TypeStyle
  public var large: TypeStyle
  public var label: TypeStyle
  public var supporting: TypeStyle
  public var code: TypeStyle
  /// Code beside other text, two points under `code`.
  public var codeSmall: TypeStyle {
    var style = code
    style.size -= 2
    return style
  }
  /// The weight of words that a reply marks as strong. A heading keeps its own.
  public var strong: Font.Weight = .semibold
  /// A chart's axis words.
  public var tick: TypeStyle
  /// A chart's headline number.
  public var figure: TypeStyle
  /// Headings 1 to 6, in order.
  public var headings: [TypeStyle]

  public init(
    family: String? = nil, codeFamily: String? = nil, body: TypeStyle, large: TypeStyle,
    label: TypeStyle, supporting: TypeStyle, code: TypeStyle, tick: TypeStyle, figure: TypeStyle,
    headings: [TypeStyle]
  ) {
    self.family = family
    self.codeFamily = codeFamily
    self.body = body
    self.large = large
    self.label = label
    self.supporting = supporting
    self.code = code
    self.tick = tick
    self.figure = figure
    self.headings = headings
  }

  /// The sizes of the platform: a phone's 17-point text, or a desktop's 14-point text.
  public static var standard: TypeScale {
    #if os(iOS)
      touch
    #else
      desktop
    #endif
  }

  /// The sizes the web views use.
  public static let desktop = TypeScale(
    body: TypeStyle(
      size: ThemeDefaults.desktopBodySize, weight: ThemeDefaults.desktopBodyWeight,
      leading: ThemeDefaults.desktopBodyLeading),
    large: TypeStyle(
      size: ThemeDefaults.desktopLargeSize, weight: ThemeDefaults.desktopLargeWeight,
      leading: ThemeDefaults.desktopLargeLeading, relativeTo: .headline),
    label: TypeStyle(
      size: ThemeDefaults.desktopLabelSize, weight: ThemeDefaults.desktopLabelWeight,
      leading: ThemeDefaults.desktopLabelLeading),
    supporting: TypeStyle(
      size: ThemeDefaults.desktopSupportingSize, weight: ThemeDefaults.desktopSupportingWeight,
      leading: ThemeDefaults.desktopSupportingLeading, relativeTo: .footnote),
    code: TypeStyle(
      size: ThemeDefaults.desktopCodeSize, weight: ThemeDefaults.desktopCodeWeight,
      leading: ThemeDefaults.desktopCodeLeading, isCode: true),
    /// A chart's axis words. The web sets their size (11px, `TRACE_TICK_SIZE`), not their line height or weight.
    tick: TypeStyle(size: 11, leading: 1.3, relativeTo: .caption2),
    /// A chart's headline number. The web sets no size, line height or weight for it.
    figure: TypeStyle(size: 24, weight: .medium, leading: 1.25, relativeTo: .title2),
    headings: [
      TypeStyle(
        size: ThemeDefaults.desktopHeading1Size, weight: ThemeDefaults.desktopHeading1Weight,
        leading: ThemeDefaults.desktopHeading1Leading, relativeTo: .title),
      TypeStyle(
        size: ThemeDefaults.desktopHeading2Size, weight: ThemeDefaults.desktopHeading2Weight,
        leading: ThemeDefaults.desktopHeading2Leading, relativeTo: .title2),
      TypeStyle(
        size: ThemeDefaults.desktopHeading3Size, weight: ThemeDefaults.desktopHeading3Weight,
        leading: ThemeDefaults.desktopHeading3Leading, relativeTo: .title3),
      TypeStyle(
        size: ThemeDefaults.desktopHeading4Size, weight: ThemeDefaults.desktopHeading4Weight,
        leading: ThemeDefaults.desktopHeading4Leading, relativeTo: .headline),
      TypeStyle(
        size: ThemeDefaults.desktopHeading5Size, weight: ThemeDefaults.desktopHeading5Weight,
        leading: ThemeDefaults.desktopHeading5Leading, relativeTo: .subheadline),
      TypeStyle(
        size: ThemeDefaults.desktopHeading6Size, weight: ThemeDefaults.desktopHeading6Weight,
        leading: ThemeDefaults.desktopHeading6Leading, relativeTo: .footnote),
    ])

  /// The same steps on a phone's sizes. Where a phone's size or line height differs from the web's,
  /// the value is written here by hand.
  public static let touch = TypeScale(
    body: TypeStyle(size: 17, leading: 1.38),
    large: TypeStyle(
      size: ThemeDefaults.phoneLargeSize, weight: ThemeDefaults.phoneLargeWeight, leading: 1.35,
      relativeTo: .headline),
    label: TypeStyle(
      size: ThemeDefaults.phoneLabelSize, weight: ThemeDefaults.phoneLabelWeight, leading: 1.35),
    supporting: TypeStyle(
      size: ThemeDefaults.phoneSupportingSize, weight: ThemeDefaults.phoneSupportingWeight,
      leading: 1.4, relativeTo: .footnote),
    code: TypeStyle(size: 14, weight: ThemeDefaults.phoneCodeWeight, leading: 1.4286, isCode: true),
    /// A chart's axis words. The web sets their size (11px, `TRACE_TICK_SIZE`), not their line height or weight.
    tick: TypeStyle(size: 11, leading: 1.3, relativeTo: .caption2),
    /// A chart's headline number. The web sets no size, line height or weight for it.
    figure: TypeStyle(size: 26, weight: .medium, leading: 1.25, relativeTo: .title2),
    headings: [
      TypeStyle(
        size: ThemeDefaults.phoneHeading1Size, weight: ThemeDefaults.phoneHeading1Weight,
        leading: 1.25, relativeTo: .title),
      TypeStyle(
        size: ThemeDefaults.phoneHeading2Size, weight: ThemeDefaults.phoneHeading2Weight,
        leading: 1.3, relativeTo: .title2),
      TypeStyle(
        size: ThemeDefaults.phoneHeading3Size, weight: ThemeDefaults.phoneHeading3Weight,
        leading: 1.35, relativeTo: .title3),
      TypeStyle(
        size: 17, weight: ThemeDefaults.phoneHeading4Weight, leading: 1.38, relativeTo: .headline),
      TypeStyle(
        size: 15, weight: ThemeDefaults.phoneHeading5Weight, leading: 1.4,
        relativeTo: .subheadline),
      TypeStyle(
        size: 13, weight: ThemeDefaults.phoneHeading6Weight, leading: 1.4, relativeTo: .footnote),
    ])

  /// `style` as a font, `scale` times its size.
  public func font(_ style: TypeStyle, scale: CGFloat = 1) -> Font {
    let size = style.size * scale
    if let name = style.isCode ? codeFamily : family {
      return Font.custom(name, fixedSize: size).weight(style.weight)
    }
    return .system(size: size, weight: style.weight, design: style.isCode ? .monospaced : .default)
  }

  /// A space that no line breaks at, `width` wide: the room inside the ground of a piece of text.
  func noBreakSpace(_ style: TypeStyle, scale: CGFloat, width: CGFloat) -> AttributedString {
    var space = AttributedString("\u{A0}")
    let font = platformFont(style, size: style.size * scale)
    space.kern =
      width - NSAttributedString(string: "\u{A0}", attributes: [.font: font]).size().width
    return space
  }

  /// The room that `style` adds to each line of its font, `scale` times its size. It is less than
  /// none where the style's lines are tighter than the font's own.
  ///
  /// why: Fonts differ in how tall their own line is, from 1.19 to 1.3 of the size and more.
  func roomInLine(_ style: TypeStyle, scale: CGFloat = 1) -> CGFloat {
    let size = style.size * scale
    return style.leading * size - platformFont(style, size: size).ownLine
  }

  /// How far `style`'s words move down in their line, `scale` times their size, to stand where a
  /// browser stands them.
  ///
  /// why: A browser rounds what a font has above and below its baseline to whole points, and takes
  /// the smaller half of an odd point above.
  public func drop(_ style: TypeStyle, scale: CGFloat = 1) -> CGFloat {
    let size = style.size * scale
    let font = platformFont(style, size: size)
    let (above, below) = (font.ascender.rounded(), (-font.descender).rounded())
    return above + ((style.leading * size - above - below) / 2).rounded(.down) - font.ascender
  }

  private func platformFont(_ style: TypeStyle, size: CGFloat) -> PlatformFont {
    if let name = style.isCode ? codeFamily : family,
      let font = PlatformFont(name: name, size: size)
    {
      return font
    }
    return style.isCode
      ? .monospacedSystemFont(ofSize: size, weight: style.weight.platform)
      : .systemFont(ofSize: size, weight: style.weight.platform)
  }

  func heading(_ level: Int) -> TypeStyle {
    guard !headings.isEmpty else { return body }
    return headings[min(max(level, 1), headings.count) - 1]
  }
}

/// How much Dynamic Type grows a text style: 1 at the reader's default size.
@propertyWrapper
struct TypeGrowth: DynamicProperty {
  @ScaledMetric private var hundred: CGFloat
  @Environment(\.typeGrowth) private var fixed

  init(relativeTo style: Font.TextStyle = .body) {
    _hundred = ScaledMetric(wrappedValue: 100, relativeTo: style)
  }

  var wrappedValue: CGFloat { fixed ?? hundred / 100 }
}

private struct TypeGrowthKey: EnvironmentKey {
  static let defaultValue: CGFloat? = nil
}

extension EnvironmentValues {
  /// A growth to use in place of the reader's own, for a Mac, which has no Dynamic Type.
  var typeGrowth: CGFloat? {
    get { self[TypeGrowthKey.self] }
    set { self[TypeGrowthKey.self] = newValue }
  }
}

struct TypeStyleModifier: ViewModifier {
  let style: TypeStyle
  let tabular: Bool
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  init(style: TypeStyle, tabular: Bool) {
    self.style = style
    self.tabular = tabular
    _growth = TypeGrowth(relativeTo: style.relativeTo)
  }

  @ViewBuilder func body(content: Content) -> some View {
    let font = theme.type.font(style, scale: growth)
    let words = content.font(tabular ? font.monospacedDigit() : font)
    #if compiler(>=6.2)
      if #available(iOS 26, macOS 26, *) {
        // why: SwiftUI takes all of a line's extra room under its words. On the web half of it is
        // above them, so the words move down, and the text keeps its height.
        let drop = theme.type.drop(style, scale: growth)
        words.lineHeight(.exact(points: style.leading * style.size * growth))
          .padding(.top, drop).padding(.bottom, -drop)
      } else {
        spaced(words)
      }
    #else
      // why: the SDK of Xcode 16 has no lineHeight.
      spaced(words)
    #endif
  }

  /// A line's extra room, where SwiftUI cannot set its height.
  ///
  /// why: SwiftUI puts this room only between lines. On the web each line has half of it above and
  /// half below, the first and the last line too.
  private func spaced(_ words: some View) -> some View {
    let room = max(0, theme.type.roomInLine(style, scale: growth))
    return words.lineSpacing(room).padding(.vertical, room / 2)
  }
}

extension View {
  /// Sets text in `style`, grown with Dynamic Type.
  func typeStyle(_ style: TypeStyle, tabular: Bool = false) -> some View {
    modifier(TypeStyleModifier(style: style, tabular: tabular))
  }
}

/// Ends a text that wraps as a browser wraps it.
public enum LineEnd {
  /// Letters with no width and no line break before them, to put after a text's last word.
  ///
  /// why: SwiftUI moves a word down so that a short last word does not stand alone, and has no
  /// setting for it. It counts letters, so with these no last word is short.
  public static let joiners = String(repeating: "\u{2060}", count: 10)
}
