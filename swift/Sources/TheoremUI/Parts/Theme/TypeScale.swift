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
    body: TypeStyle(size: 14, leading: 1.4286),
    large: TypeStyle(size: 17, weight: .semibold, leading: 1.4118, relativeTo: .headline),
    label: TypeStyle(size: 14, weight: .medium, leading: 1.4286),
    supporting: TypeStyle(size: 12, leading: 1.6667, relativeTo: .footnote),
    code: TypeStyle(size: 14, leading: 1.4286, isCode: true),
    tick: TypeStyle(size: 11, leading: 1.3, relativeTo: .caption2),
    figure: TypeStyle(size: 24, weight: .medium, leading: 1.25, relativeTo: .title2),
    headings: [
      TypeStyle(size: 24, weight: .semibold, leading: 1.3333, relativeTo: .title),
      TypeStyle(size: 20, weight: .semibold, leading: 1.4, relativeTo: .title2),
      TypeStyle(size: 17, weight: .bold, leading: 1.4118, relativeTo: .title3),
      TypeStyle(size: 14, weight: .bold, leading: 1.4286, relativeTo: .headline),
      TypeStyle(size: 12, weight: .semibold, leading: 1.6667, relativeTo: .subheadline),
      TypeStyle(size: 10, weight: .semibold, leading: 1.6, relativeTo: .footnote),
    ])

  /// The same steps on a phone's sizes.
  public static let touch = TypeScale(
    body: TypeStyle(size: 17, leading: 1.38),
    large: TypeStyle(size: 19, weight: .semibold, leading: 1.35, relativeTo: .headline),
    label: TypeStyle(size: 16, weight: .medium, leading: 1.35),
    supporting: TypeStyle(size: 14, leading: 1.4, relativeTo: .footnote),
    code: TypeStyle(size: 14, leading: 1.4286, isCode: true),
    tick: TypeStyle(size: 11, leading: 1.3, relativeTo: .caption2),
    figure: TypeStyle(size: 26, weight: .medium, leading: 1.25, relativeTo: .title2),
    headings: [
      TypeStyle(size: 26, weight: .semibold, leading: 1.25, relativeTo: .title),
      TypeStyle(size: 22, weight: .semibold, leading: 1.3, relativeTo: .title2),
      TypeStyle(size: 19, weight: .bold, leading: 1.35, relativeTo: .title3),
      TypeStyle(size: 17, weight: .bold, leading: 1.38, relativeTo: .headline),
      TypeStyle(size: 15, weight: .semibold, leading: 1.4, relativeTo: .subheadline),
      TypeStyle(size: 13, weight: .semibold, leading: 1.4, relativeTo: .footnote),
    ])

  /// `style` as a font, `scale` times its size.
  public func font(_ style: TypeStyle, scale: CGFloat = 1) -> Font {
    let size = style.size * scale
    if let name = style.isCode ? codeFamily : family {
      return Font.custom(name, fixedSize: size).weight(style.weight)
    }
    return .system(size: size, weight: style.weight, design: style.isCode ? .monospaced : .default)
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

  func body(content: Content) -> some View {
    let font = theme.type.font(style, scale: growth)
    content
      .font(tabular ? font.monospacedDigit() : font)
      .lineSpacing(max(0, (style.leading - 1.2) * style.size * growth))
  }
}

extension View {
  /// Sets text in `style`, grown with Dynamic Type.
  func typeStyle(_ style: TypeStyle, tabular: Bool = false) -> some View {
    modifier(TypeStyleModifier(style: style, tabular: tabular))
  }
}
