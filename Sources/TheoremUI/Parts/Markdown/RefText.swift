import SwiftUI

/// A piece of a message: words, or something the writer pointed at.
public enum RefPart: Sendable, Hashable {
  case text(String)
  /// The words of the thing, drawn as a chip that sits in the line.
  case ref(String)
}

/// Words with chips in them. It wraps, selects and reads aloud as one text.
public struct RefText: View {
  private let parts: [RefPart]
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  public init(_ parts: [RefPart]) {
    self.parts = parts
  }

  public var body: some View {
    if #available(iOS 18, macOS 15, *) {
      parts.reduce(Text(verbatim: "")) { text, part in
        switch part {
        case .text(let words): text + Text(verbatim: words)
        case .ref(let words):
          text
            + Text(verbatim: Self.padded(words)).fontWeight(.medium).customAttribute(RefMark())
        }
      }
      .typeStyle(theme.type.body)
      .textRenderer(RefRenderer(fill: theme.colors.neutral.color(in: scheme)))
    } else {
      Text(plain).typeStyle(theme.type.body)
    }
  }

  /// The words with room at both ends that no line breaks at.
  private static func padded(_ words: String) -> String { "\u{202f}\u{a0}\(words)\u{a0}\u{202f}" }

  private var plain: AttributedString {
    var text = AttributedString()
    for part in parts {
      switch part {
      case .text(let words): text.append(AttributedString(words))
      case .ref(let words):
        var chip = AttributedString("\u{202f}\(words)\u{202f}")
        chip.backgroundColor = theme.colors.neutral.color(in: scheme)
        text.append(chip)
      }
    }
    return text
  }
}

@available(iOS 18, macOS 15, *)
private struct RefMark: TextAttribute {}

/// Draws a pill behind each chip, one for each line the chip is on.
@available(iOS 18, macOS 15, *)
private struct RefRenderer: TextRenderer {
  let fill: Color

  func draw(layout: Text.Layout, in context: inout GraphicsContext) {
    for line in layout {
      // One chip can be many runs, as letters and emoji are.
      var chip = CGRect.null
      for run in line {
        if run[RefMark.self] != nil {
          chip = chip.union(run.typographicBounds.rect)
        } else {
          draw(chip, in: &context)
          chip = .null
        }
      }
      draw(chip, in: &context)
      context.draw(line)
    }
  }

  private func draw(_ chip: CGRect, in context: inout GraphicsContext) {
    guard !chip.isNull else { return }
    let box = chip.insetBy(dx: 1, dy: 0)
    context.fill(Path(roundedRect: box, cornerRadius: box.height / 2), with: .color(fill))
  }
}
