import Foundation
import WebKit

/// Draws an SVG, which the system's picture reader does not read.
///
/// It draws as a picture in an empty page of its own. A page runs no scripts of a picture, and a
/// picture loads no other files.
@MainActor enum VectorPicture {
  /// Gives back the size the file says it has, and the picture as a PNG.
  private static let draw = """
    const image = new Image();
    image.src = 'data:image/svg+xml;base64,' + file;
    await image.decode();
    const width = image.naturalWidth || 300;
    const height = image.naturalHeight || 150;
    const scale = side / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return { width, height, png: canvas.toDataURL('image/png').split(',')[1] };
    """

  /// Whether `data` starts as an SVG does.
  nonisolated static func reads(_ data: Data) -> Bool {
    let start = String(decoding: data.prefix(4096), as: UTF8.self)
    return start.range(of: "<svg[\\s>]", options: [.regularExpression, .caseInsensitive]) != nil
      && start.drop { $0.isWhitespace || $0 == "\u{FEFF}" }.first == "<"
  }

  /// How long a picture may take. A test on a busy machine gives it more.
  static var patience: Duration = .seconds(10)

  /// Nil where it does not draw, or takes longer than `patience`.
  static func picture(of data: Data, side: Double = 1536) async -> Picture? {
    let settings = WKWebViewConfiguration()
    settings.websiteDataStore = .nonPersistent()
    let web = WKWebView(frame: .zero, configuration: settings)
    let (answers, answer) = AsyncStream<Drawn?>.makeStream()
    let drawing = Task { @MainActor in
      let said = try? await web.callAsyncJavaScript(
        draw, arguments: ["file": data.base64EncodedString(), "side": side], in: nil,
        contentWorld: .defaultClient)
      answer.yield((said as? [String: Any]).flatMap(Drawn.init))
      answer.finish()
    }
    let waiting = Task {
      try await Task.sleep(for: patience)
      answer.yield(nil)
      answer.finish()
    }
    defer {
      drawing.cancel()
      waiting.cancel()
      web.stopLoading()
    }
    var drawn: Drawn?
    for await one in answers {
      drawn = one
      break
    }
    guard let drawn else { return nil }
    return await Task.detached { Picture(data: drawn.png)?.sized(drawn.size) }.value
  }

  private struct Drawn: Sendable {
    let size: CGSize
    let png: Data

    init?(_ said: [String: Any]) {
      guard let width = said["width"] as? Double, let height = said["height"] as? Double,
        let png = (said["png"] as? String).flatMap({ Data(base64Encoded: $0) })
      else { return nil }
      size = CGSize(width: width, height: height)
      self.png = png
    }
  }
}
