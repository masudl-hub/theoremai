import CoreGraphics
import CoreVideo
import Foundation
import ImageIO
import UniformTypeIdentifiers
import VideoToolbox

/// Turns a camera's picture into the image that is sent.
enum PictureEncoder {
  /// Gives the type asked for where the system can write it, else a JPEG.
  static func encode(_ buffer: CVPixelBuffer, _ settings: CameraSettings) -> CameraPicture? {
    var image: CGImage?
    VTCreateCGImageFromCVPixelBuffer(buffer, options: nil, imageOut: &image)
    guard let image else { return nil }
    let (width, height) = size(of: (image.width, image.height), asked: settings)
    // why: This also takes a wide-colour picture to sRGB, as a browser's canvas does.
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
      let canvas = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return nil }
    canvas.interpolationQuality = .medium
    canvas.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let drawn = canvas.makeImage() else { return nil }
    let type = type(for: settings.mimeType)
    guard let data = write(drawn, as: type, settings.quality) else {
      return write(drawn, as: .jpeg, settings.quality).map {
        CameraPicture(data: $0, mimeType: "image/jpeg", width: width, height: height)
      }
    }
    return CameraPicture(
      data: data, mimeType: type.preferredMIMEType ?? "image/jpeg", width: width, height: height)
  }

  /// The camera's own size, or less where it has no format as small as was asked. The shape stays.
  static func size(of picture: (Int, Int), asked: CameraSettings) -> (Int, Int) {
    let (width, height) = (Double(picture.0), Double(picture.1))
    let scale = max(
      max(asked.width, asked.height) / max(width, height),
      min(asked.width, asked.height) / min(width, height))
    guard scale < 1 else { return picture }
    return (max(1, Int((width * scale).rounded())), max(1, Int((height * scale).rounded())))
  }

  private static func type(for mimeType: String) -> UTType {
    let known = CGImageDestinationCopyTypeIdentifiers() as? [String] ?? []
    guard let type = UTType(mimeType: mimeType.lowercased(), conformingTo: .image),
      type.preferredMIMEType != nil, known.contains(type.identifier)
    else { return .jpeg }
    return type
  }

  private static func write(_ image: CGImage, as type: UTType, _ quality: Double) -> Data? {
    let data = NSMutableData()
    guard
      let file = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil)
    else { return nil }
    CGImageDestinationAddImage(
      file, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    return CGImageDestinationFinalize(file) ? data as Data : nil
  }
}
