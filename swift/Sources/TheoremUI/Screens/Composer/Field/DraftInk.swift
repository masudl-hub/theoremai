import SwiftUI
import TheoremWire

#if canImport(UIKit)
  import UIKit
  typealias PlatformFont = UIFont
  typealias PlatformColor = UIColor
#elseif canImport(AppKit)
  import AppKit
  typealias PlatformFont = NSFont
  typealias PlatformColor = NSColor
#endif

typealias DrawRef = @MainActor (_ ref: Wire.PartRef, _ words: String) -> AnyView

/// How the field's text and its refs are drawn.
struct DraftInk: Equatable {
  var style: TypeStyle
  var family: String?
  var growth: CGFloat
  var text: ThemeColor
  var chip: ThemeColor
  var scheme: ColorScheme

  private var size: CGFloat { style.size * growth }
  /// The room between two lines. Half of it is above the first line and half below the last.
  var roomInLine: CGFloat { max(0, style.leading * size - font.ownLine) }

  var font: PlatformFont {
    let plain = PlatformFont.systemFont(ofSize: size, weight: style.weight.platform)
    return family.flatMap { PlatformFont(name: $0, size: size) } ?? plain
  }

  var attributes: [NSAttributedString.Key: Any] {
    let paragraph = NSMutableParagraphStyle()
    paragraph.lineSpacing = roomInLine
    return [
      .font: font, .foregroundColor: PlatformColor(text.color(in: scheme)),
      .paragraphStyle: paragraph,
    ]
  }

  @MainActor func write(_ pieces: [DraftPiece], _ own: DrawRef?) -> NSAttributedString {
    let whole = NSMutableAttributedString()
    for piece in pieces {
      switch piece {
      case .text(let run): whole.append(NSAttributedString(string: run))
      case .ref(let ref, let words):
        let chip = RefAttachment(ref, words: words)
        draw(chip, own)
        whole.append(NSAttributedString(attachment: chip))
      }
    }
    whole.addAttributes(attributes, range: NSRange(location: 0, length: whole.length))
    return whole
  }

  /// Draws every ref again, and sets the text in this ink.
  @MainActor func restyle(_ text: NSMutableAttributedString, _ own: DrawRef?) {
    let all = NSRange(location: 0, length: text.length)
    text.addAttributes(attributes, range: all)
    text.enumerateAttribute(.attachment, in: all) { value, _, _ in
      if let chip = value as? RefAttachment { draw(chip, own) }
    }
  }

  @MainActor private func draw(_ chip: RefAttachment, _ own: DrawRef?) {
    let face = own?(chip.ref, chip.words) ?? AnyView(pill(chip.words))
    let renderer = ImageRenderer(content: face.environment(\.colorScheme, scheme))
    renderer.scale = 3
    #if canImport(UIKit)
      guard let image = renderer.uiImage else { return }
      image.accessibilityLabel = chip.words
      chip.accessibilityLabel = chip.words
    #else
      guard let image = renderer.nsImage else { return }
      image.accessibilityDescription = chip.words
    #endif
    chip.image = image
    let middle = (font.ascender + font.descender) / 2
    chip.bounds = CGRect(
      x: 0, y: middle - image.size.height / 2, width: image.size.width, height: image.size.height)
  }

  private func pill(_ words: String) -> some View {
    Text(verbatim: words)
      .font(.system(size: size * 0.93, weight: .medium))
      .foregroundStyle(text.color(in: scheme))
      .lineLimit(1)
      .frame(maxWidth: 220)
      .fixedSize()
      .padding(.horizontal, 6)
      .padding(.vertical, 1)
      .background(self.chip.color(in: scheme), in: Capsule(style: .circular))
      .padding(.horizontal, 1)
  }

  /// How tall `text` is in `width`, with a last empty line counted.
  func height(of text: NSAttributedString, width: CGFloat) -> CGFloat {
    let whole = NSMutableAttributedString(attributedString: text)
    if whole.length == 0 || whole.string.hasSuffix("\n") {
      whole.append(NSAttributedString(string: "x", attributes: attributes))
    }
    let box = whole.boundingRect(
      with: CGSize(width: max(1, width), height: .greatestFiniteMagnitude),
      options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
    return max(lineHeight, ceil(box.height + roomInLine))
  }

  var lineHeight: CGFloat { ceil(font.ownLine + roomInLine) }
}

extension PlatformFont {
  /// How tall a line of the font is with no room added.
  var ownLine: CGFloat { ascender - descender + leading }
}

/// The one character in the field that stands for a ref.
final class RefAttachment: NSTextAttachment {
  let ref: Wire.PartRef
  let words: String

  init(_ ref: Wire.PartRef, words: String) {
    (self.ref, self.words) = (ref, words)
    super.init(data: nil, ofType: nil)
  }

  required init?(coder: NSCoder) { nil }

  static func pieces(of text: NSAttributedString, in range: NSRange? = nil) -> [DraftPiece] {
    var pieces: [DraftPiece] = []
    let range = range ?? NSRange(location: 0, length: text.length)
    text.enumerateAttribute(.attachment, in: range) { value, run, _ in
      if let chip = value as? RefAttachment {
        pieces.append(.ref(chip.ref, words: chip.words))
      } else {
        let words = (text.string as NSString).substring(with: run)
        pieces.append(.text(words.replacingOccurrences(of: "\u{FFFC}", with: "")))
      }
    }
    return pieces
  }
}

extension Font.Weight {
  var platform: PlatformFont.Weight {
    switch self {
    case .medium: .medium
    case .semibold: .semibold
    case .bold: .bold
    case .light: .light
    default: .regular
    }
  }
}
