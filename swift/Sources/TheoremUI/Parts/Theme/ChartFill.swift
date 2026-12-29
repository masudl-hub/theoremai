import SwiftUI

/// The fills of Theorem's charts, told apart by shade and by hatching, not by hue.
public enum ChartFill: String, Sendable, Hashable, CaseIterable {
  case clear, shade1, shade2, shade3, hatch, failed
}

/// The colours of Theorem's charts.
public struct ChartColors: Sendable, Equatable {
  public var clear = ThemeDefaults.chartClear
  public var shade1 = ThemeDefaults.chartShade1
  public var shade2 = ThemeDefaults.chartShade2
  public var shade3 = ThemeDefaults.chartShade3
  public var hatchBase = ThemeDefaults.chartHatchBase
  public var hatchStripe = ThemeDefaults.chartHatchStripe
  public var failed = ThemeDefaults.chartFailed

  public init() {}

  func solid(_ fill: ChartFill) -> ThemeColor {
    switch fill {
    case .clear: clear
    case .shade1: shade1
    case .shade2: shade2
    case .shade3: shade3
    case .hatch: hatchStripe
    case .failed: failed
    }
  }

  /// `fill` as a style that a shape or a chart's mark takes.
  func style(_ fill: ChartFill, in scheme: ColorScheme) -> AnyShapeStyle {
    guard fill == .hatch else { return AnyShapeStyle(solid(fill).color(in: scheme)) }
    let tile = Image(size: CGSize(width: 4, height: 4)) { context in
      context.fill(
        Path(CGRect(x: 0, y: 0, width: 4, height: 4)), with: .color(hatchBase.color(in: scheme)))
      var stripes = Path()
      for offset in [-4.0, 0, 4] {
        stripes.move(to: CGPoint(x: offset - 1, y: 5))
        stripes.addLine(to: CGPoint(x: offset + 5, y: -1))
      }
      context.stroke(stripes, with: .color(hatchStripe.color(in: scheme)), lineWidth: 1.2)
    }
    return AnyShapeStyle(.image(tile))
  }
}
