import Foundation
import ImageIO
import SwiftUI
import UniformTypeIdentifiers

@testable import TheoremUI

/// Draws a view to pixels, as a phone or a Mac shows it.
@MainActor enum Snapshot {
  struct Shot {
    let light: CGImage
    let dark: CGImage

    /// Whether anything but its background is drawn, in light and in dark.
    var hasInk: Bool { Snapshot.hasInk(light) && Snapshot.hasInk(dark) }
  }

  /// Draws `view` in light and dark. With `PARTS_IMAGES` set to a folder, saves both side by side.
  static func draw(
    _ name: String, width: CGFloat = 390, growth: CGFloat? = nil,
    direction: LayoutDirection = .leftToRight, theme: TheoremTheme = .phone,
    @ViewBuilder _ view: () -> some View
  ) throws -> Shot {
    let view = view()
    let images = try [ColorScheme.light, .dark].map { scheme in
      let renderer = ImageRenderer(
        content: view
          .padding(16)
          .frame(width: width)
          .background(theme.colors.card)
          .foregroundStyle(theme.colors.text)
          .theoremTheme(theme)
          .environment(\.drawsStill, true)
          .environment(\.colorScheme, scheme)
          .environment(\.typeGrowth, growth)
          .environment(\.layoutDirection, direction))
      renderer.scale = 2
      guard let image = renderer.cgImage else { throw Failure.blank }
      return image
    }
    let shot = Shot(light: images[0], dark: images[1])
    save(shot, as: name)
    return shot
  }

  enum Failure: Error { case blank }

  private static func save(_ shot: Shot, as name: String) {
    guard let folder = ProcessInfo.processInfo.environment["PARTS_IMAGES"] else { return }
    let width = shot.light.width + shot.dark.width
    let height = min(max(shot.light.height, shot.dark.height), 5_000)
    guard
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return }
    var x = 0
    for image in [shot.light, shot.dark] {
      context.draw(
        image,
        in: CGRect(x: x, y: height - image.height, width: image.width, height: image.height))
      x += image.width
    }
    let url = URL(fileURLWithPath: folder).appendingPathComponent("\(name).png")
    guard let image = context.makeImage(),
      let file = CGImageDestinationCreateWithURL(
        url as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { return }
    CGImageDestinationAddImage(file, image, nil)
    CGImageDestinationFinalize(file)
  }

  nonisolated static func hasInk(_ image: CGImage) -> Bool {
    let width = min(image.width, 400)
    let height = min(image.height, 400)
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    let drawn = pixels.withUnsafeMutableBytes { bytes -> Bool in
      guard
        let context = CGContext(
          data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8,
          bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
      else { return false }
      context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      return true
    }
    let first = Array(pixels.prefix(4))
    return drawn
      && stride(from: 0, to: pixels.count, by: 4).contains {
        abs(Int(pixels[$0]) - Int(first[0])) > 12
      }
  }
}

extension TheoremTheme {
  /// The sizes a phone uses, which the Mac's tests draw with.
  static var phone: TheoremTheme {
    var theme = TheoremTheme.standard
    theme.type = .touch
    return theme
  }
}
