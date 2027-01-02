import SwiftUI

/// A QR code as squares on a grid, as the shared `qrShape` works it out.
public struct QrShape: Sendable, Hashable {
  public struct Cell: Sendable, Hashable {
    public var x: Int
    public var y: Int

    public init(x: Int, y: Int) {
      self.x = x
      self.y = y
    }
  }

  /// How many squares a side has.
  public var size: Int
  /// The dark squares outside the three corner eyes.
  public var modules: [Cell]
  /// The first square of each corner eye.
  public var eyes: [Cell]
  /// The first square and the span of the room left for a mark in the middle.
  public var markStart: Int?
  public var markSpan: Int

  public init(
    size: Int, modules: [Cell], eyes: [Cell], markStart: Int? = nil, markSpan: Int = 0
  ) {
    self.size = size
    self.modules = modules
    self.eyes = eyes
    self.markStart = markStart
    self.markSpan = markSpan
  }
}

/// How a QR code's squares are drawn.
public enum QrLook: Sendable, Hashable, CaseIterable {
  case dots, rounded, squares
}

/// A QR code on a light plate, which cameras read in light and in dark.
public struct QrCode<Mark: View>: View {
  private let shape: QrShape
  private let label: String
  private let look: QrLook
  private let size: CGFloat
  private let mark: Mark
  @Environment(\.theoremTheme) private var theme

  /// `mark` is drawn in the middle, where `shape` leaves room for one.
  public init(
    _ shape: QrShape, label: String, look: QrLook = .dots, size: CGFloat = 200,
    @ViewBuilder mark: () -> Mark
  ) {
    self.shape = shape
    self.label = label
    self.look = look
    self.size = size
    self.mark = mark()
  }

  public var body: some View {
    let quiet: CGFloat = 2
    let unit = size / max(1, CGFloat(shape.size) + quiet * 2)
    Canvas { context, _ in
      context.scaleBy(x: unit, y: unit)
      context.translateBy(x: quiet, y: quiet)
      let ink = GraphicsContext.Shading.color(theme.colors.text.color(in: .light))
      context.fill(modules, with: ink, style: FillStyle(antialiased: look != .squares))
      for eye in shape.eyes { draw(eye, in: context, with: ink) }
    }
    .frame(width: size, height: size)
    .overlay(alignment: .topLeading) {
      if let start = shape.markStart, shape.markSpan > 1 {
        let side = CGFloat(shape.markSpan - 1) * unit
        let at = (CGFloat(start) + 0.5 + quiet) * unit
        mark
          .frame(width: side, height: side)
          .environment(\.colorScheme, .light)
          .offset(x: at, y: at)
      }
    }
    .background(
      theme.colors.card.color(in: .light),
      in: RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
    )
    // A code is never mirrored: a mirrored one cannot be read.
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .accessibilityAddTraits(.isImage)
  }

  private var modules: Path {
    var path = Path()
    for cell in shape.modules {
      let square = CGRect(x: cell.x, y: cell.y, width: 1, height: 1)
      switch look {
      case .dots: path.addEllipse(in: square.insetBy(dx: 0.08, dy: 0.08))
      case .rounded:
        path.addRoundedRect(
          in: square.insetBy(dx: 0.06, dy: 0.06), cornerSize: CGSize(width: 0.3, height: 0.3))
      case .squares: path.addRect(square)
      }
    }
    return path
  }

  private func draw(
    _ eye: QrShape.Cell, in context: GraphicsContext, with ink: GraphicsContext.Shading
  ) {
    let x = CGFloat(eye.x)
    let y = CGFloat(eye.y)
    let isSquare = look == .squares
    let ring = Path(
      roundedRect: CGRect(x: x + 0.5, y: y + 0.5, width: 6, height: 6),
      cornerRadius: isSquare ? 0 : 2)
    let pupil = Path(
      roundedRect: CGRect(x: x + 2, y: y + 2, width: 3, height: 3), cornerRadius: isSquare ? 0 : 1)
    context.stroke(ring, with: ink, lineWidth: 1)
    context.fill(pupil, with: ink)
  }
}

extension QrCode where Mark == EmptyView {
  public init(_ shape: QrShape, label: String, look: QrLook = .dots, size: CGFloat = 200) {
    self.init(shape, label: label, look: look, size: size) { EmptyView() }
  }
}
