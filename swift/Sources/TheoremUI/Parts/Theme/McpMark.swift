import SwiftUI

/// The Model Context Protocol mark (from Simple Icons, CC0), on a 24-point square.
struct McpMark: Shape {
  /// Lines and curves only: M and L take a point, C takes three.
  private static let drawing = """
    M13.85 0 C12.74 0 11.68 0.44 10.9 1.22 L1.46 10.66 C1.13 10.99 1.13 11.51 1.46 11.84 C1.78 \
    12.17 2.31 12.17 2.64 11.84 L12.08 2.4 C12.55 1.93 13.18 1.66 13.85 1.66 C14.51 1.66 15.15 \
    1.93 15.62 2.4 C16.09 2.87 16.36 3.5 16.36 4.17 C16.36 4.83 16.09 5.47 15.62 5.94 L8.59 \
    12.97 L8.49 13.07 C8.16 13.4 8.16 13.92 8.49 14.25 C8.82 14.58 9.34 14.58 9.67 14.25 L9.77 \
    14.15 L16.8 7.12 C17.27 6.64 17.91 6.38 18.57 6.38 C19.24 6.38 19.87 6.64 20.34 7.12 L20.39 \
    7.17 C20.86 7.64 21.13 8.27 21.13 8.94 C21.13 9.6 20.86 10.24 20.39 10.71 L11.85 19.25 \
    C11.1 20.01 11.1 21.24 11.85 22 L13.6 23.76 C13.93 24.08 14.46 24.08 14.78 23.76 C15.11 \
    23.43 15.11 22.9 14.78 22.58 L13.03 20.82 C12.98 20.77 12.94 20.7 12.94 20.63 C12.94 20.55 \
    12.98 20.48 13.03 20.43 L21.57 11.89 C23.19 10.26 23.19 7.62 21.57 5.99 L21.52 5.94 C20.74 \
    5.16 19.68 4.72 18.57 4.72 C18.37 4.72 18.17 4.74 17.97 4.77 C18.16 3.47 17.73 2.15 16.8 \
    1.22 C16.02 0.44 14.96 0 13.85 0 M13.85 3.33 C13.63 3.33 13.42 3.42 13.26 3.58 L6.28 10.56 \
    C4.65 12.19 4.65 14.83 6.28 16.46 C7.91 18.08 10.54 18.08 12.18 16.46 L19.16 9.48 C19.49 \
    9.15 19.49 8.63 19.16 8.3 C18.83 7.97 18.31 7.97 17.98 8.3 L11 15.28 C10.53 15.76 9.89 \
    16.02 9.23 16.02 C8.56 16.02 7.92 15.76 7.46 15.28 C6.98 14.82 6.72 14.18 6.72 13.51 C6.72 \
    12.85 6.98 12.21 7.45 11.74 L14.44 4.76 C14.76 4.43 14.76 3.9 14.44 3.58 C14.28 3.42 14.07 \
    3.33 13.85 3.33
    """

  private static let outline: Path = {
    var path = Path()
    let words = drawing.split(separator: " ")
    var index = 0
    while index < words.count {
      let word = words[index]
      let count = word.first == "C" ? 6 : word.first == "Z" ? 0 : 2
      var numbers: [Double] = []
      for offset in 0..<count {
        numbers.append(Double(offset == 0 ? word.dropFirst() : words[index + offset]) ?? 0)
      }
      let points = stride(from: 0, to: count, by: 2).map {
        CGPoint(x: numbers[$0], y: numbers[$0 + 1])
      }
      switch word.first {
      case "M": path.move(to: points[0])
      case "L": path.addLine(to: points[0])
      case "C": path.addCurve(to: points[2], control1: points[0], control2: points[1])
      default: path.closeSubpath()
      }
      index += max(count, 1)
    }
    return path
  }()

  func path(in rect: CGRect) -> Path {
    let scale = min(rect.width, rect.height) / 24
    return Self.outline.applying(
      CGAffineTransform(translationX: rect.midX - 12 * scale, y: rect.midY - 12 * scale)
        .scaledBy(x: scale, y: scale))
  }
}
