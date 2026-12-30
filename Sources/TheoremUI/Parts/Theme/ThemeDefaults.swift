// Written by `deno task swift-theme` from the web theme. Do not edit it.

import SwiftUI

/// The values of the web theme that the Swift theme has, as its defaults.
enum ThemeDefaults {
  // Colours: light and dark.
  static let colorSurface = ThemeColor(0xffffff, 0x262626)
  static let colorBody = ThemeColor(0xf1f1f1, 0x1b1b1b)
  static let colorCard = ThemeColor(0xffffff, 0x1b1b1b)
  static let colorPopover = ThemeColor(0xffffff, 0x1b1b1b)
  static let colorMuted = ThemeColor(0xf1f1f1, 0x1b1b1b)
  static let colorInverted = ThemeColor(0x1b1b1b, 0xffffff)
  static let colorAccent = ThemeColor(0x1b1b1b, 0xf1f1f1)
  static let colorAccentMuted = ThemeColor(0xd4d4d4, 0x474747)
  static let colorOnAccent = ThemeColor(0xffffff, 0x111111)
  static let colorNeutral = ThemeColor(0x000000, 0xffffff, lightOpacity: 15.0 / 255, darkOpacity: 26.0 / 255)
  static let colorPressed = ThemeColor(0x000000, 0xffffff, lightOpacity: 26.0 / 255, darkOpacity: 26.0 / 255)
  static let colorHovered = ThemeColor(0x000000, 0xffffff, lightOpacity: 13.0 / 255, darkOpacity: 13.0 / 255)
  static let colorOverlay = ThemeColor(0x000000, 0x000000, lightOpacity: 128.0 / 255, darkOpacity: 204.0 / 255)
  static let colorText = ThemeColor(0x000000, 0xffffff)
  static let colorTextSecondary = ThemeColor(0x474747, 0x9e9e9e)
  static let colorTextDisabled = ThemeColor(0x919191, 0x525252)
  static let colorTextAccent = ThemeColor(0x1b1b1b, 0xf1f1f1)
  static let colorTextInfo = ThemeColor(0x0067ce, 0xa1caff)
  static let colorTextSuccess = ThemeColor(0x2f7d33, 0x90ca90)
  static let colorTextWarning = ThemeColor(0x836700, 0xeec448)
  static let colorTextError = ThemeColor(0xc0262c, 0xffaea7)
  static let colorIcon = ThemeColor(0x000000, 0xffffff)
  static let colorIconSecondary = ThemeColor(0x6a6a6a, 0x9e9e9e)
  static let colorInfo = ThemeColor(0x0074e2, 0x6d9cfe)
  static let colorSuccess = ThemeColor(0x198100, 0x64af4c)
  static let colorWarning = ThemeColor(0xffce2f, 0xffce2f)
  static let colorError = ThemeColor(0xc9303a, 0xff705d)
  static let colorInfoMuted = ThemeColor(0xb9d7ff, 0x88bcff, darkOpacity: 61.0 / 255)
  static let colorSuccessMuted = ThemeColor(0xbce0bb, 0x90ca90, darkOpacity: 61.0 / 255)
  static let colorWarningMuted = ThemeColor(0xfae19e, 0xe2b623, darkOpacity: 61.0 / 255)
  static let colorErrorMuted = ThemeColor(0xffc4be, 0xff9890, darkOpacity: 61.0 / 255)
  static let colorBorder = ThemeColor(0x000000, 0xffffff, lightOpacity: 20.0 / 255, darkOpacity: 26.0 / 255)
  static let colorBorderStrong = ThemeColor(0xd4d4d4, 0x525252)
  static let colorBorderControl = ThemeColor(0x848484, 0x777777)
  static let colorSkeleton = ThemeColor(0xd4d4d4, 0x525252)
  static let colorTrack = ThemeColor(0xc6c6c6, 0x5e5e5e)
  static let colorTagRed = ThemeColor(0xffc4be, 0x5b2b28)
  static let colorTagRedText = ThemeColor(0x76000c, 0xffaea7)
  static let colorTagOrange = ThemeColor(0xffc7a1, 0x503424)
  static let colorTagOrangeText = ThemeColor(0x622700, 0xffb37e)
  static let colorTagYellow = ThemeColor(0xfae19e, 0x453a1c)
  static let colorTagYellowText = ThemeColor(0x4b3900, 0xeec448)
  static let colorTagBlue = ThemeColor(0xb9d7ff, 0x253c5a)
  static let colorTagBlueText = ThemeColor(0x003978, 0xa1caff)
  static let syntaxKeyword = ThemeColor(0x6b187c, 0xefa8ff)
  static let syntaxString = ThemeColor(0x0b5615, 0xa4d6a3)
  static let syntaxComment = ThemeColor(0x525252, 0xb9b9b9)
  static let syntaxNumber = ThemeColor(0x733100, 0xffb37e)
  static let syntaxFunction = ThemeColor(0x00458c, 0xa1caff)
  static let syntaxType = ThemeColor(0x6b187c, 0xefa8ff)
  static let syntaxVariable = ThemeColor(0x111111, 0xe2e2e2)
  static let syntaxOperator = ThemeColor(0x525252, 0xb9b9b9)
  static let syntaxConstant = ThemeColor(0x733100, 0xffb37e)
  static let syntaxTag = ThemeColor(0x8a0011, 0xffaea7)
  static let syntaxAttribute = ThemeColor(0x584400, 0xeec448)
  static let syntaxProperty = ThemeColor(0x005348, 0x90d7c8)
  static let syntaxPunctuation = ThemeColor(0x525252, 0xb9b9b9)
  static let syntaxBackground = ThemeColor(0xffffff, 0x111111)
  static let chartClear = ThemeColor(0x0d1e37, 0xb4c6e2)
  static let chartShade1 = ThemeColor(0x3b5580, 0x6582ad)
  static let chartShade2 = ThemeColor(0x7f95b7, 0x3b5078)
  static let chartShade3 = ThemeColor(0xbcc8da, 0x22345a)
  static let chartHatchBase = ThemeColor(0xe4e7ec, 0x2b2f36)
  static let chartHatchStripe = ThemeColor(0x9aa3b1, 0x6b727d)
  static let chartFailed = ThemeColor(0x8e2a28, 0xcd5f55)
  // Radius, in points.
  static let radiusInner: CGFloat = 6
  static let radiusElement: CGFloat = 10
  static let radiusContainer: CGFloat = 12
  static let radiusPage: CGFloat = 28
  static let radiusChat: CGFloat = 28
  // Shadows: each layer is a colour light and dark, a blur and a y offset.
  static let shadowLow: [TheoremTheme.ShadowLayer] = [
    TheoremTheme.ShadowLayer(0.05, 0.25, blur: 4, y: 2),
    TheoremTheme.ShadowLayer(0.1, 0.4, blur: 8, y: 4),
  ]
  static let shadowMedium: [TheoremTheme.ShadowLayer] = [
    TheoremTheme.ShadowLayer(0.05, 0.35, blur: 4, y: 2),
    TheoremTheme.ShadowLayer(0.1, 0.5, blur: 12, y: 4),
  ]
  static let shadowHigh: [TheoremTheme.ShadowLayer] = [
    TheoremTheme.ShadowLayer(0.1, 0.5, blur: 6, y: 4),
    TheoremTheme.ShadowLayer(0.15, 0.7, blur: 24, y: 12),
  ]
  // Motion: durations in seconds, and the easing curve.
  static let motionFast: Double = 0.125
  static let motionMedium: Double = 0.3
  static let motionSlow: Double = 0.7
  static let motionEaseX1: Double = 0.24
  static let motionEaseY1: Double = 1
  static let motionEaseX2: Double = 0.4
  static let motionEaseY2: Double = 1
  // Spacing: the unit that gaps and padding are multiples of.
  static let spacingUnit: CGFloat = 4
  // Type: sizes in points, line heights as multiples of the size, and weights.
  static let desktopBodySize: CGFloat = 14
  static let desktopBodyLeading: CGFloat = 1.4286
  static let desktopBodyWeight: Font.Weight = .regular
  static let desktopLargeSize: CGFloat = 17
  static let desktopLargeLeading: CGFloat = 1.4118
  static let desktopLargeWeight: Font.Weight = .semibold
  static let desktopLabelSize: CGFloat = 14
  static let desktopLabelLeading: CGFloat = 1.4286
  static let desktopLabelWeight: Font.Weight = .medium
  static let desktopSupportingSize: CGFloat = 12
  static let desktopSupportingLeading: CGFloat = 1.6667
  static let desktopSupportingWeight: Font.Weight = .regular
  static let desktopCodeSize: CGFloat = 14
  static let desktopCodeLeading: CGFloat = 1.4286
  static let desktopCodeWeight: Font.Weight = .regular
  static let desktopHeading1Size: CGFloat = 24
  static let desktopHeading1Leading: CGFloat = 1.3333
  static let desktopHeading1Weight: Font.Weight = .semibold
  static let desktopHeading2Size: CGFloat = 20
  static let desktopHeading2Leading: CGFloat = 1.4
  static let desktopHeading2Weight: Font.Weight = .semibold
  static let desktopHeading3Size: CGFloat = 17
  static let desktopHeading3Leading: CGFloat = 1.4118
  static let desktopHeading3Weight: Font.Weight = .bold
  static let desktopHeading4Size: CGFloat = 14
  static let desktopHeading4Leading: CGFloat = 1.4286
  static let desktopHeading4Weight: Font.Weight = .bold
  static let desktopHeading5Size: CGFloat = 12
  static let desktopHeading5Leading: CGFloat = 1.6667
  static let desktopHeading5Weight: Font.Weight = .semibold
  static let desktopHeading6Size: CGFloat = 10
  static let desktopHeading6Leading: CGFloat = 1.6
  static let desktopHeading6Weight: Font.Weight = .semibold
  static let phoneBodyWeight: Font.Weight = .regular
  static let phoneLargeSize: CGFloat = 19
  static let phoneLargeWeight: Font.Weight = .semibold
  static let phoneLabelSize: CGFloat = 16
  static let phoneLabelWeight: Font.Weight = .medium
  static let phoneSupportingSize: CGFloat = 14
  static let phoneSupportingWeight: Font.Weight = .regular
  static let phoneCodeWeight: Font.Weight = .regular
  static let phoneHeading1Size: CGFloat = 26
  static let phoneHeading1Weight: Font.Weight = .semibold
  static let phoneHeading2Size: CGFloat = 22
  static let phoneHeading2Weight: Font.Weight = .semibold
  static let phoneHeading3Size: CGFloat = 19
  static let phoneHeading3Weight: Font.Weight = .bold
  static let phoneHeading4Weight: Font.Weight = .bold
  static let phoneHeading5Weight: Font.Weight = .semibold
  static let phoneHeading6Weight: Font.Weight = .semibold
}
