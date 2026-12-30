import SwiftUI

/// A colour with a light and a dark value. Use it wherever SwiftUI takes a style.
public struct ThemeColor: ShapeStyle, Hashable, Sendable {
  public var light: Color
  public var dark: Color

  public init(light: Color, dark: Color) {
    self.light = light
    self.dark = dark
  }

  /// One colour for both, such as an asset that has its own dark value.
  public init(_ color: Color) {
    self.init(light: color, dark: color)
  }

  /// Colours written as `0xRRGGBB`.
  public init(_ light: UInt32, _ dark: UInt32, lightOpacity: Double = 1, darkOpacity: Double = 1) {
    self.init(
      light: Color(hex: light, opacity: lightOpacity), dark: Color(hex: dark, opacity: darkOpacity))
  }

  public func color(in scheme: ColorScheme) -> Color { scheme == .dark ? dark : light }

  public func resolve(in environment: EnvironmentValues) -> Color {
    color(in: environment.colorScheme)
  }
}

extension Color {
  init(hex: UInt32, opacity: Double = 1) {
    self.init(
      .sRGB, red: Double(hex >> 16 & 0xff) / 255, green: Double(hex >> 8 & 0xff) / 255,
      blue: Double(hex & 0xff) / 255, opacity: opacity)
  }
}
