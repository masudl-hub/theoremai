import CoreGraphics
import Foundation
import SwiftUI
import Testing

@testable import TheoremUI

private let longName =
  "Quarterly-figures-for-the-board-final-FINAL-v2-really-final-👩‍👩‍👧‍👦-Übergrößenträger.pdf"

private func painted(_ width: Int, _ height: Int, hue: CGFloat = 0.55) -> TheoremUI.Picture {
  let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let color = CGColor(red: hue, green: 0.5, blue: 1 - hue, alpha: 1)
  context.setFillColor(color)
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.5))
  context.fillEllipse(in: CGRect(x: width / 4, y: height / 4, width: width / 2, height: height / 2))
  return TheoremUI.Picture(image: context.makeImage()!)
}

@MainActor private func item(
  _ id: String, _ picture: TheoremUI.Picture?, kind: MediaItem.Kind = .image, caption: String? = nil
) -> MediaItem {
  let url = URL(string: "https://example.com/\(id)")!
  if let picture { PictureCache.shared.keep(picture, at: url) }
  return MediaItem(
    id: id, kind: kind, url: url, name: "Picture \(id)", label: "Open", fallback: longName,
    caption: caption)
}

@MainActor @Suite struct MediaTests {
  @Test func anSVGDrawsAtItsOwnShapeAndAsItsColours() async throws {
    let svg = """
      <?xml version="1.0"?>
      <svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20">
      <script>document.documentElement.remove()</script>
      <rect width="40" height="20" fill="#ff0000"/></svg>
      """
    let usual = VectorPicture.patience
    defer { VectorPicture.patience = usual }
    VectorPicture.patience = .seconds(90)
    let url = try #require(URL(string: "https://example.com/\(UUID()).svg"))
    let picture = try await PictureCache.shared.load(url) { _ in Data(svg.utf8) }
    #expect(picture.size == CGSize(width: 40, height: 20))
    let frame = picture.frames[0]
    #expect((frame.width, frame.height) == (1536, 768))
    let context = try #require(
      CGContext(
        data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
        space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
    context.draw(frame, in: CGRect(x: 0, y: 0, width: 1, height: 1))
    let bytes = try #require(context.data).assumingMemoryBound(to: UInt8.self)
    #expect(bytes[0] > 240 && bytes[1] < 40 && bytes[2] < 40 && bytes[3] == 255)
  }

  @Test func aPageOrABrokenSVGIsNoPicture() async throws {
    #expect(!VectorPicture.reads(Data("<!doctype html><p>No".utf8)))
    #expect(!VectorPicture.reads(Data("say <svg >".utf8)))
    #expect(await VectorPicture.picture(of: Data("<svg <<<".utf8)) == nil)
  }

  @Test func picturesGoUnderTheShorterColumn() {
    #expect(PictureGroup.columns(ratios: []).isEmpty)
    #expect(PictureGroup.columns(ratios: [2]) == [[0]])
    #expect(PictureGroup.columns(ratios: [1, 1, 1, 1]) == [[0, 2], [1, 3]])
    #expect(PictureGroup.columns(ratios: [0.25, 1, 1, 1]) == [[0], [1, 2, 3]])
    #expect(PictureGroup.columns(ratios: [0, 1]).flatMap { $0 }.sorted() == [0, 1])
  }

  @Test func aWallFillsItsShortestColumn() {
    let heights: [CGFloat] = [100, 40, 0, 50]
    let places = WallLayout.places(count: 4, width: 212, minWidth: 100, gap: 12) { index, _ in
      heights[index]
    }
    #expect(places.frames.map(\.minX) == [0, 112, 112, 112])
    #expect(places.frames.map(\.minY) == [0, 0, 52, 52])
    #expect(places.height == 102)
    #expect(WallLayout.columnCount(width: 0, minWidth: 260, gap: 12) == 1)
    #expect(WallLayout.columnCount(width: .infinity, minWidth: 260, gap: 12) == 1)
    let empty = WallLayout.places(count: 0, width: 200, minWidth: 100, gap: 12) { _, _ in 0 }
    #expect(empty.height == 0)
  }

  @Test func zoomKeepsAPictureInItsRoom() {
    let picture = CGSize(width: 300, height: 200)
    let room = CGSize(width: 300, height: 600)
    let zoom = Zoom().scaled(to: 100, about: .zero, picture: picture, room: room)
    #expect(zoom.scale == Zoom.most)
    let far = zoom.moved(by: CGSize(width: 1e9, height: -1e9), picture: picture, room: room)
    #expect(far.offset == CGSize(width: 750, height: -300))
    let back = far.scaled(to: .nan, about: .zero, picture: picture, room: room)
    #expect(back == Zoom())
    #expect(Zoom.fit(.zero, in: room) == .zero)
    #expect(Zoom.fit(CGSize(width: 10, height: 10), in: room) == CGSize(width: 10, height: 10))
  }

  @Test func aDataAddressIsAFileWhileItIsHeld() throws {
    let url = URL(string: "data:audio/wav;base64,UklGRg==")!
    var held: Playable? = try PlayableMedia.file(for: url, mimeType: nil)
    let other = try PlayableMedia.file(for: url, mimeType: nil)
    let file = try #require(held?.url)
    #expect(file.pathExtension == "wav")
    #expect(try Data(contentsOf: file) == Data("RIFF".utf8))
    held = nil
    #expect(!FileManager.default.fileExists(atPath: file.path))
    #expect(FileManager.default.fileExists(atPath: other.url.path))
    #expect(PlayableMedia.type(of: URL(string: "data:,hi")!) == nil)
    #expect(throws: (any Error).self) {
      try PlayableMedia.file(for: URL(string: "data:audio/wav;base64,")!, mimeType: nil)
    }
  }

  @Test func aClipThatCannotBeReadSaysSo() async {
    let playback = MediaPlayback()
    await playback.open(nil, mimeType: nil)
    #expect(playback.hasFailed)
    await playback.open(URL(string: "data:audio/wav;base64,")!, mimeType: nil)
    #expect(playback.hasFailed)
    #expect(!playback.isPlaying)
    playback.toggle()
    playback.close()
    #expect(!playback.hasFailed)
  }

  @Test func drawsPictures() throws {
    let shapes = [
      item("wide", painted(1600, 400)), item("tall", painted(300, 1200, hue: 0.9)),
      item("square", painted(500, 500, hue: 0.2)), item("tiny", painted(8, 8, hue: 0.7)),
      item("film", painted(640, 360, hue: 0.4), kind: .video),
    ]
    let shot = try Snapshot.draw("media-pictures") {
      VStack(alignment: .leading, spacing: 16) {
        PictureCard(shapes[0]) {}
        PictureGroup(shapes) { _ in }
        PictureGroup([shapes[2]], alignment: .trailing) { _ in }
        PictureGroup([shapes[2], item("unread", nil)], alignment: .trailing) { _ in }
        PictureCard(item("making", nil), placeholder: .shape(ratio: 2, label: "Making")) {}
        PictureGroup([]) { _ in }
      }
    }
    #expect(shot.hasInk)
  }

  @Test func drawsFiles() throws {
    let url = item("thumb", painted(400, 900)).url
    let shot = try Snapshot.draw("media-files") {
      VStack(alignment: .leading, spacing: 16) {
        HStack(alignment: .top, spacing: 8) {
          FileTile(name: longName, label: "application/pdf", mimeType: "application/pdf")
          FileTile(name: "a", label: "", mimeType: "image/png", url: url, removeLabel: "Remove") {}
          FileTile(name: "صورة.mp4", label: "", mimeType: "video/mp4")
          FileTile(name: "", label: "", mimeType: nil)
        }
        FileToken(longName, icon: .fileDocument, removeLabel: "Remove") {}
        FileToken("a")
      }
    }
    #expect(shot.hasInk)
    #expect(
      try Snapshot.draw("media-files-huge", growth: 3.1, direction: .rightToLeft) {
        FileTile(name: longName, label: "x", mimeType: "audio/wav", removeLabel: "Remove") {}
        FileToken(longName, icon: .fileAudio, removeLabel: "Remove") {}
      }.hasInk)
  }

  @Test func drawsAWallAndCodes() throws {
    let cells = (0..<29).flatMap { y in
      (0..<29).compactMap { x in
        let isEye = (x < 8 && y < 8) || (x > 20 && y < 8) || (x < 8 && y > 20)
        let isMark = (11..<18).contains(x) && (11..<18).contains(y)
        return isEye || isMark || (x * 7 + y * 13 + x * y) % 3 != 0
          ? nil : QrShape.Cell(x: x, y: y)
      }
    }
    let shape = QrShape(
      size: 29, modules: cells, eyes: [.init(x: 0, y: 0), .init(x: 22, y: 0), .init(x: 0, y: 22)],
      markStart: 11, markSpan: 7)
    let shot = try Snapshot.draw("media-wall", width: 720) {
      VStack(alignment: .leading, spacing: 16) {
        CardWall(minWidth: 150) {
          ForEach(0..<9) { index in
            PanePanel(title: "Card \(index)") {
              Text(verbatim: String(repeating: "word ", count: index * index))
            }
          }
        }
        HStack {
          ForEach(QrLook.allCases, id: \.self) { look in
            QrCode(shape, label: "Code", look: look) { IconView(.spanTheorem, size: 28) }
          }
        }
        QrCode(QrShape(size: 0, modules: [], eyes: []), label: "None", size: 40)
      }
    }
    #expect(shot.hasInk)
  }

  @Test func drawsTheViewer() throws {
    let items = [
      item("view", painted(1600, 900), caption: String(repeating: "A long caption. ", count: 40)),
      item("next", nil),
    ]
    let labels = MediaViewerLabels(
      viewer: "Media", close: "Close", previous: "Previous", next: "Next", zoom: "Zoom",
      zoomedIn: "In", zoomedOut: "Out", position: { "\($0) of \($1)" })
    for index in [0, 1, 9] {
      _ = try Snapshot.draw("media-viewer-\(index)") {
        MediaViewer(items: items, index: .constant(index), labels: labels) {}.frame(height: 640)
      }
    }
  }
}
