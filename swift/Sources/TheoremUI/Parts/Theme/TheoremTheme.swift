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
  /// Steps that the app draws as another step, for an app whose spacing has fewer of them: `[3: 2]`
  /// draws each gap of three units as two.
  public var spacingSteps: [CGFloat: CGFloat]

  public init(
    colors: Colors = Colors(), type: TypeScale = .standard, radius: Radius = Radius(),
    shadows: Shadows = Shadows(), motion: Motion = Motion(), charts: ChartColors = ChartColors(),
    syntax: SyntaxColors = SyntaxColors(), spacingUnit: CGFloat = 4,
    spacingSteps: [CGFloat: CGFloat] = [:]
  ) {
    self.colors = colors
    self.type = type
    self.radius = radius
    self.shadows = shadows
    self.motion = motion
    self.charts = charts
    self.syntax = syntax
    self.spacingUnit = spacingUnit
    self.spacingSteps = spacingSteps
  }

  public static let standard = TheoremTheme()

  /// A gap of `steps` units, or of the step that `spacingSteps` gives in its place.
  public func space(_ steps: CGFloat) -> CGFloat { (spacingSteps[steps] ?? steps) * spacingUnit }
}

extension TheoremTheme {
  public struct Colors: Sendable, Equatable {
    public var surface = ThemeDefaults.colorSurface
    public var body = ThemeDefaults.colorBody
    public var card = ThemeDefaults.colorCard
    public var popover = ThemeDefaults.colorPopover
    public var muted = ThemeDefaults.colorMuted
    public var inverted = ThemeDefaults.colorInverted
    public var accent = ThemeDefaults.colorAccent
    public var accentMuted = ThemeDefaults.colorAccentMuted
    public var onAccent = ThemeDefaults.colorOnAccent
    /// The faint fill of a bubble, a badge or a quiet button.
    public var neutral = ThemeDefaults.colorNeutral
    public var pressed = ThemeDefaults.colorPressed
    public var hovered = ThemeDefaults.colorHovered
    public var overlay = ThemeDefaults.colorOverlay
    /// Behind a picture that fills the screen. No web token: the web's lightbox sets its own literal.
    public var scrim = ThemeColor(
      0x000000, 0x000000, lightOpacity: 89.0 / 255, darkOpacity: 153.0 / 255)
    public var text = ThemeDefaults.colorText
    public var textSecondary = ThemeDefaults.colorTextSecondary
    public var textDisabled = ThemeDefaults.colorTextDisabled
    public var textAccent = ThemeDefaults.colorTextAccent
    public var textInfo = ThemeDefaults.colorTextInfo
    public var textSuccess = ThemeDefaults.colorTextSuccess
    public var textWarning = ThemeDefaults.colorTextWarning
    public var textError = ThemeDefaults.colorTextError
    public var icon = ThemeDefaults.colorIcon
    public var iconSecondary = ThemeDefaults.colorIconSecondary
    public var info = ThemeDefaults.colorInfo
    public var success = ThemeDefaults.colorSuccess
    public var warning = ThemeDefaults.colorWarning
    public var error = ThemeDefaults.colorError
    public var infoMuted = ThemeDefaults.colorInfoMuted
    public var successMuted = ThemeDefaults.colorSuccessMuted
    public var warningMuted = ThemeDefaults.colorWarningMuted
    public var errorMuted = ThemeDefaults.colorErrorMuted
    public var border = ThemeDefaults.colorBorder
    public var borderStrong = ThemeDefaults.colorBorderStrong
    public var borderControl = ThemeDefaults.colorBorderControl
    /// The line around a file's square. No web token: a web theme sets it on the thumbnail.
    public var tileBorder = ThemeDefaults.colorBorder
    public var skeleton = ThemeDefaults.colorSkeleton
    public var track = ThemeDefaults.colorTrack
    /// The fills of coloured tags, each with the colour of the text on it.
    public var tagRed = ThemeDefaults.colorTagRed
    public var tagRedText = ThemeDefaults.colorTagRedText
    public var tagOrange = ThemeDefaults.colorTagOrange
    public var tagOrangeText = ThemeDefaults.colorTagOrangeText
    public var tagYellow = ThemeDefaults.colorTagYellow
    public var tagYellowText = ThemeDefaults.colorTagYellowText
    public var tagBlue = ThemeDefaults.colorTagBlue
    public var tagBlueText = ThemeDefaults.colorTagBlueText

    public init() {}
  }

  public struct Radius: Sendable, Equatable {
    public var inner: CGFloat = ThemeDefaults.radiusInner
    public var element: CGFloat = ThemeDefaults.radiusElement
    /// A file's square. No web token: the web gives it the element's.
    public var tile: CGFloat = ThemeDefaults.radiusElement
    public var container: CGFloat = ThemeDefaults.radiusContainer
    /// No web token: the web has no card radius of its own.
    public var card: CGFloat = 16
    public var page: CGFloat = ThemeDefaults.radiusPage
    public var chat: CGFloat = ThemeDefaults.radiusChat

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
    public var low = ThemeDefaults.shadowLow
    public var medium = ThemeDefaults.shadowMedium
    public var high = ThemeDefaults.shadowHigh

    public init() {}
  }

  public struct Motion: Sendable, Equatable {
    public var fast: Double = ThemeDefaults.motionFast
    public var medium: Double = ThemeDefaults.motionMedium
    public var slow: Double = ThemeDefaults.motionSlow

    public init() {}

    /// The curve every part eases on, or nil where the reader asked for less motion.
    public func ease(_ duration: Double, reduced: Bool = false) -> Animation? {
      reduced
        ? nil
        : .timingCurve(
          ThemeDefaults.motionEaseX1, ThemeDefaults.motionEaseY1, ThemeDefaults.motionEaseX2,
          ThemeDefaults.motionEaseY2, duration: duration)
    }
  }

  /// The colours of code, by what a word is.
  public struct SyntaxColors: Sendable, Equatable {
    public var keyword = ThemeDefaults.syntaxKeyword
    public var string = ThemeDefaults.syntaxString
    public var comment = ThemeDefaults.syntaxComment
    public var number = ThemeDefaults.syntaxNumber
    public var function = ThemeDefaults.syntaxFunction
    public var type = ThemeDefaults.syntaxType
    public var variable = ThemeDefaults.syntaxVariable
    public var `operator` = ThemeDefaults.syntaxOperator
    public var constant = ThemeDefaults.syntaxConstant
    public var tag = ThemeDefaults.syntaxTag
    public var attribute = ThemeDefaults.syntaxAttribute
    public var property = ThemeDefaults.syntaxProperty
    public var punctuation = ThemeDefaults.syntaxPunctuation
    public var background = ThemeDefaults.syntaxBackground
    /// The line around a block of code, or nil for none.
    public var outline: ThemeColor? = ThemeDefaults.colorBorder
    /// The room over and under code that has no title, in points.
    public var inset: CGFloat = 12
    /// No web token: the web mixes these from the muted colours, at 25%.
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
