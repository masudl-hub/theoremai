import SwiftUI
import Theorem

/// Reads and writes a number the way the person's locale does.
struct NumberReader {
  let locale: Locale

  /// The number that was typed, or nil while it is not one yet.
  @MainActor func number(_ typed: String) -> Double? {
    shared(nil) { try Client.typedNumber(typed, separators: .init(locale)) }
  }

  /// A number as it is first shown for editing: whole, and without grouping.
  func text(_ number: Double) -> String {
    Formats.typed(number, locale: locale)
  }
}

extension Client.NumberSeparators {
  init(_ locale: Locale) {
    self.init(decimal: locale.decimalSeparator ?? ".", grouping: locale.groupingSeparator ?? ",")
  }
}

/// The numbers a field takes.
struct NumberRange: Equatable {
  var isInteger = false
  var minimum: Double?
  var maximum: Double?

  /// The number itself, or nil where the field takes no such number.
  func accepted(_ number: Double?) -> Double? {
    number.flatMap { nearest(to: $0) == $0 ? $0 : nil }
  }

  /// The number, moved to the nearest end when it lies outside. Nil for a fraction where only whole
  /// numbers go, and where no number fits.
  func nearest(to number: Double) -> Double? {
    if isInteger, number != number.rounded() { return nil }
    let low = isInteger ? minimum?.rounded(.up) : minimum
    let high = isInteger ? maximum?.rounded(.down) : maximum
    if let low, let high, low > high { return nil }
    return min(max(number, low ?? number), high ?? number)
  }
}

/// A field in the theme's look. Drawn to an image it shows its text.
struct EntryField: View {
  let label: String
  @Binding var text: String
  var placeholder = ""
  var isInvalid = false
  /// More than one line makes the field grow with its text, up to the last of these.
  var lines: ClosedRange<Int> = 1...1
  var suffix: String?
  var hint = ""
  /// Code keeps its letters as they are typed, in the font for code.
  var isCode = false
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
    HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
      field.frame(maxWidth: .infinity, alignment: .leading)
      if let suffix {
        Text(verbatim: suffix)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .accessibilityHidden(true)
      }
    }
    .padding(.horizontal, theme.space(3))
    .padding(.vertical, theme.space(2))
    .frame(maxWidth: .infinity, minHeight: Self.height, alignment: .topLeading)
    .background(theme.colors.body, in: shape)
    .overlay(shape.strokeBorder(isInvalid ? theme.colors.error : theme.colors.borderControl))
  }

  @ViewBuilder private var field: some View {
    let type = isCode ? theme.type.code : theme.type.body
    if isStill {
      Text(verbatim: text.isEmpty ? placeholder : text)
        .typeStyle(type)
        .foregroundStyle(text.isEmpty || !isEnabled ? theme.colors.textDisabled : theme.colors.text)
        .lineLimit(lines.upperBound)
        .frame(
          minHeight: lines.lowerBound > 1 ? CGFloat(lines.lowerBound) * 20 : nil,
          alignment: .topLeading)
    } else {
      TextField(
        label, text: $text, prompt: Text(verbatim: placeholder),
        axis: lines.upperBound > 1 ? .vertical : .horizontal
      )
      .labelsHidden()
      .textFieldStyle(.plain)
      .lineLimit(lines)
      .typeStyle(type)
      .autocorrectionDisabled(isCode)
      #if os(iOS)
        .textInputAutocapitalization(isCode ? .never : nil)
      #endif
      .foregroundStyle(isEnabled ? theme.colors.text : theme.colors.textDisabled)
      .accessibilityLabel(suffix.map { "\(label), \($0)" } ?? label)
      .accessibilityHint(hint)
    }
  }

  static var height: CGFloat {
    #if os(iOS)
      44
    #else
      32
    #endif
  }
}

/// A field for a number. What is typed stays as it was typed until the person leaves the field. A
/// number outside the range counts as the nearest end of it from the start, since a button can use
/// it while the field is still open.
struct NumberEntry: View {
  let label: String
  @Binding var number: Double?
  var isInteger = false
  var minimum: Double?
  var maximum: Double?
  var placeholder = ""
  var suffix: String?
  var hint = ""
  /// The number that an empty field goes back to.
  var whenEmpty: Double?
  @State private var typed: String?
  /// The number that `typed` gave. Another one from outside replaces the text.
  @State private var given: Double?
  @FocusState private var isTyping: Bool

  var body: some View {
    let reader = NumberReader(locale: Formats.locale)
    let range = NumberRange(isInteger: isInteger, minimum: minimum, maximum: maximum)
    let shown = text(reader)
    EntryField(
      label: label,
      text: Binding {
        shown
      } set: { next in
        guard next != shown else { return }
        typed = next
        given =
          next.allSatisfy(\.isWhitespace)
          ? nil : reader.number(next).flatMap(range.nearest) ?? number
        if given != number { number = given }
      },
      placeholder: placeholder,
      isInvalid: !shown.isEmpty && range.accepted(reader.number(shown)) == nil,
      suffix: suffix, hint: hint
    )
    .focused($isTyping)
    .onSubmit(settle)
    .onChange(of: isTyping) { if !isTyping { settle() } }
    .autocorrectionDisabled()
    #if os(iOS)
      .keyboardType(keyboard)
    #endif
  }

  // why: The typed text holds while it means the number outside, so "1." and "1,50" can be typed.
  private func text(_ reader: NumberReader) -> String {
    if let typed, given == number { return typed }
    return number.map(reader.text) ?? ""
  }

  /// Shows the number that counts in place of what was typed.
  private func settle() {
    typed = nil
    if number == nil, let whenEmpty { number = whenEmpty }
  }

  #if os(iOS)
    // The number pads have no minus.
    private var keyboard: UIKeyboardType {
      guard let minimum, minimum >= 0 else { return .numbersAndPunctuation }
      return isInteger ? .numberPad : .decimalPad
    }
  #endif
}
