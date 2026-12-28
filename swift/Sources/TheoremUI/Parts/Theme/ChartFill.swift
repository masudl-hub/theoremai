import SwiftUI

/// The fills of Theorem's charts, told apart by shade and by hatching, not by hue.
public enum ChartFill: String, Sendable, Hashable, CaseIterable {
  case clear, shade1, shade2, shade3, hatch, failed
}

/// The colours of Theorem's charts.
public struct ChartColors: Sendable, Equatable {
  public var clear = ThemeColor(0x0d1e37, 0xb4c6e2)
  public var shade1 = ThemeColor(0x3b5580, 0x6582ad)
  public var shade2 = ThemeColor(0x7f95b7, 0x3b5078)
  public var shade3 = ThemeColor(0xbcc8da, 0x22345a)
  public var hatchBase = ThemeColor(0xe4e7ec, 0x2b2f36)
  public var hatchStripe = ThemeColor(0x9aa3b1, 0x6b727d)
  public var failed = ThemeColor(0x8e2a28, 0xcd5f55)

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
