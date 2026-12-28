import SwiftUI

/// How Theorem's views look. Change a copy of `.standard` and set it with `theoremTheme(_:)`.
public struct TheoremTheme: Sendable, Equatable {
  public var colors: Colors
  public var type: TypeScale
  public var radius: Radius
  public var shadows: Shadows
  public var motion: Motion
  public var charts: ChartColors
  public var syntax: SyntaxColors
  /// The unit that every gap and padding is a multiple of.
  public var spacingUnit: CGFloat

  public init(
    colors: Colors = Colors(), type: TypeScale = .standard, radius: Radius = Radius(),
    shadows: Shadows = Shadows(), motion: Motion = Motion(), charts: ChartColors = ChartColors(),
    syntax: SyntaxColors = SyntaxColors(), spacingUnit: CGFloat = 4
  ) {
    self.colors = colors
    self.type = type
    self.radius = radius
    self.shadows = shadows
    self.motion = motion
    self.charts = charts
    self.syntax = syntax
    self.spacingUnit = spacingUnit
  }

  public static let standard = TheoremTheme()

  /// A gap of `steps` units.
  public func space(_ steps: CGFloat) -> CGFloat { steps * spacingUnit }
}

extension TheoremTheme {
  public struct Colors: Sendable, Equatable {
    public var surface = ThemeColor(0xffffff, 0x262626)
    public var body = ThemeColor(0xf1f1f1, 0x1b1b1b)
    public var card = ThemeColor(0xffffff, 0x1b1b1b)
    public var popover = ThemeColor(0xffffff, 0x1b1b1b)
    public var muted = ThemeColor(0xf1f1f1, 0x1b1b1b)
    public var inverted = ThemeColor(0x1b1b1b, 0xffffff)
    public var accent = ThemeColor(0x1b1b1b, 0xf1f1f1)
    public var accentMuted = ThemeColor(0xd4d4d4, 0x474747)
    public var onAccent = ThemeColor(0xffffff, 0x111111)
    /// The faint fill of a bubble, a badge or a quiet button.
    public var neutral = ThemeColor(
      0x000000, 0xffffff, lightOpacity: 15.0 / 255, darkOpacity: 26.0 / 255)
    public var pressed = ThemeColor(
      0x000000, 0xffffff, lightOpacity: 26.0 / 255, darkOpacity: 26.0 / 255)
    public var hovered = ThemeColor(
      0x000000, 0xffffff, lightOpacity: 13.0 / 255, darkOpacity: 13.0 / 255)
    public var overlay = ThemeColor(
      0x000000, 0x000000, lightOpacity: 128.0 / 255, darkOpacity: 204.0 / 255)
    /// Behind a picture that fills the screen.
    public var scrim = ThemeColor(
      0x000000, 0x000000, lightOpacity: 89.0 / 255, darkOpacity: 153.0 / 255)
    public var text = ThemeColor(0x000000, 0xffffff)
    public var textSecondary = ThemeColor(0x474747, 0x9e9e9e)
    public var textDisabled = ThemeColor(0x919191, 0x525252)
    public var textAccent = ThemeColor(0x1b1b1b, 0xf1f1f1)
    public var textInfo = ThemeColor(0x0067ce, 0xa1caff)
    public var textSuccess = ThemeColor(0x2f7d33, 0x90ca90)
    public var textWarning = ThemeColor(0x836700, 0xeec448)
    public var textError = ThemeColor(0xc0262c, 0xffaea7)
    public var icon = ThemeColor(0x000000, 0xffffff)
    public var iconSecondary = ThemeColor(0x6a6a6a, 0x9e9e9e)
    public var info = ThemeColor(0x0074e2, 0x6d9cfe)
    public var success = ThemeColor(0x198100, 0x64af4c)
    public var warning = ThemeColor(0xffce2f, 0xffce2f)
    public var error = ThemeColor(0xc9303a, 0xff705d)
    public var infoMuted = ThemeColor(0xb9d7ff, 0x88bcff, darkOpacity: 61.0 / 255)
    public var successMuted = ThemeColor(0xbce0bb, 0x90ca90, darkOpacity: 61.0 / 255)
    public var warningMuted = ThemeColor(0xfae19e, 0xe2b623, darkOpacity: 61.0 / 255)
    public var errorMuted = ThemeColor(0xffc4be, 0xff9890, darkOpacity: 61.0 / 255)
    public var border = ThemeColor(
      0x000000, 0xffffff, lightOpacity: 20.0 / 255, darkOpacity: 26.0 / 255)
    public var borderStrong = ThemeColor(0xd4d4d4, 0x525252)
    public var borderControl = ThemeColor(0x848484, 0x777777)
    public var skeleton = ThemeColor(0xd4d4d4, 0x525252)
    public var track = ThemeColor(0xc6c6c6, 0x5e5e5e)

    public init() {}
  }

  public struct Radius: Sendable, Equatable {
    public var inner: CGFloat = 6
    public var element: CGFloat = 10
    public var container: CGFloat = 12
    public var card: CGFloat = 16
    public var page: CGFloat = 28
    public var chat: CGFloat = 28

    public init() {}
  }

  /// One soft edge of a shadow.
  public struct ShadowLayer: Sendable, Equatable {
    public var color: ThemeColor
    public var blur: CGFloat
    public var y: CGFloat

    public init(color: ThemeColor, blur: CGFloat, y: CGFloat) {
      self.color = color
      self.blur = blur
      self.y = y
    }

    init(_ light: Double, _ dark: Double, blur: CGFloat, y: CGFloat) {
      self.init(
        color: ThemeColor(0, 0, lightOpacity: light, darkOpacity: dark), blur: blur, y: y)
    }
  }

  public struct Shadows: Sendable, Equatable {
    public var low = [ShadowLayer(0.05, 0.25, blur: 4, y: 2), ShadowLayer(0.1, 0.4, blur: 8, y: 4)]
    public var medium = [
      ShadowLayer(0.05, 0.35, blur: 4, y: 2), ShadowLayer(0.1, 0.5, blur: 12, y: 4),
    ]
    public var high = [
      ShadowLayer(0.1, 0.5, blur: 6, y: 4), ShadowLayer(0.15, 0.7, blur: 24, y: 12),
    ]

    public init() {}
  }

  public struct Motion: Sendable, Equatable {
    public var fast: Double = 0.125
    public var medium: Double = 0.3
    public var slow: Double = 0.7

    public init() {}

    /// The curve every part eases on, or nil where the reader asked for less motion.
    public func ease(_ duration: Double, reduced: Bool = false) -> Animation? {
      reduced ? nil : .timingCurve(0.24, 1, 0.4, 1, duration: duration)
    }
  }

  /// The colours of code, by what a word is.
  public struct SyntaxColors: Sendable, Equatable {
    public var keyword = ThemeColor(0x6b187c, 0xefa8ff)
    public var string = ThemeColor(0x0b5615, 0xa4d6a3)
    public var comment = ThemeColor(0x525252, 0xb9b9b9)
    public var number = ThemeColor(0x733100, 0xffb37e)
    public var function = ThemeColor(0x00458c, 0xa1caff)
    public var type = ThemeColor(0x6b187c, 0xefa8ff)
    public var variable = ThemeColor(0x111111, 0xe2e2e2)
    public var `operator` = ThemeColor(0x525252, 0xb9b9b9)
    public var constant = ThemeColor(0x733100, 0xffb37e)
    public var tag = ThemeColor(0x8a0011, 0xffaea7)
    public var attribute = ThemeColor(0x584400, 0xeec448)
    public var property = ThemeColor(0x005348, 0x90d7c8)
    public var punctuation = ThemeColor(0x525252, 0xb9b9b9)
    public var background = ThemeColor(0xffffff, 0x111111)
    public var added = ThemeColor(0x198100, 0x64af4c, lightOpacity: 0.14, darkOpacity: 0.2)
    public var removed = ThemeColor(0xc9303a, 0xff705d, lightOpacity: 0.12, darkOpacity: 0.2)

    public init() {}
  }
}

private struct ThemeKey: EnvironmentKey {
  static let defaultValue = TheoremTheme.standard
}

extension EnvironmentValues {
  /// The theme Theorem's views draw with.
  public var theoremTheme: TheoremTheme {
    get { self[ThemeKey.self] }
    set { self[ThemeKey.self] = newValue }
  }
}

/// Whether the views follow the system, or stay light or dark.
public enum TheoremAppearance: String, Sendable, CaseIterable {
  case system, light, dark

  var scheme: ColorScheme? {
    switch self {
    case .system: nil
    case .light: .light
    case .dark: .dark
    }
  }
}

extension View {
  /// Draws every Theorem view inside with `theme`.
  public func theoremTheme(_ theme: TheoremTheme) -> some View {
    environment(\.theoremTheme, theme)
  }

  /// Draws every Theorem view inside with `theme`, light, dark or as the system is.
  public func theoremTheme(
    _ theme: TheoremTheme = .standard, appearance: TheoremAppearance
  ) -> some View {
    modifier(AppearanceModifier(theme: theme, appearance: appearance))
  }

  func themeShadow(_ layers: [TheoremTheme.ShadowLayer]) -> some View {
    modifier(ShadowModifier(layers: layers))
  }
}

private struct AppearanceModifier: ViewModifier {
  let theme: TheoremTheme
  let appearance: TheoremAppearance
  @Environment(\.colorScheme) private var system

  func body(content: Content) -> some View {
    content
      .environment(\.theoremTheme, theme)
      .environment(\.colorScheme, appearance.scheme ?? system)
  }
}

private struct ShadowModifier: ViewModifier {
  let layers: [TheoremTheme.ShadowLayer]
  @Environment(\.colorScheme) private var scheme

  func body(content: Content) -> some View {
    layers.reduce(AnyView(content)) { view, layer in
      AnyView(view.shadow(color: layer.color.color(in: scheme), radius: layer.blur / 2, y: layer.y))
    }
  }
}
