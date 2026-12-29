import SwiftUI
import Theorem
import TheoremWire

/// The field of a question, by its kind.
struct AskFieldFace: View {
  let field: AskField
  let own: (@MainActor (AskField) -> AnyView)?

  var body: some View {
    if let own {
      own(field)
    } else {
      switch field.question {
      case .textarea(let question): WordsField(question: question, field: field)
      case .select(let question): SelectField(question: question, field: field)
      case .scale(let question): ScaleField(question: question, field: field)
      case .number(let question): NumberField(question: question, field: field)
      case .date(let question): DayField(question: question, field: field)
      case .ranking(let question): RankingField(question: question, field: field)
      case .allocation(let question): AllocationField(question: question, field: field)
      case .constraintList(let question): RequirementField(question: question, field: field)
      case .mediaUpload(let question): UploadField(question: question, field: field)
      case .unknown: EmptyView()
      }
    }
  }
}

/// How a row of the card is filled.
enum RowFill { case plain, filled, picked, open }

/// The look of a row: grey, darker once picked, or only a dashed edge.
struct RowSurface: ViewModifier {
  let fill: RowFill
  @Environment(\.theoremTheme) private var theme

  static let picked = ThemeColor(0x000000, 0xffffff, lightOpacity: 0.14, darkOpacity: 0.16)

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: 8)
    content
      .padding(theme.space(2))
      .frame(maxWidth: .infinity, alignment: .leading)
      .background { shape.fill(color) }
      .overlay {
        if fill == .open {
          shape.strokeBorder(theme.colors.border, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        }
      }
      .contentShape(shape)
  }

  private var color: ThemeColor {
    switch fill {
    case .plain, .open: ThemeColor(.clear)
    case .filled: theme.colors.neutral
    case .picked: Self.picked
    }
  }
}

/// An option's name and the line under it.
struct OptionWords: View {
  let label: String
  var detail: String?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(verbatim: label).typeStyle(theme.type.body).foregroundStyle(theme.colors.text)
      if let detail {
        Text(verbatim: detail)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
    }
    .multilineTextAlignment(.leading)
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// A quiet count, or in red why the answer does not fit.
struct AskNote: View {
  let text: String
  var isWrong = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: text)
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(isWrong ? theme.colors.textError : theme.colors.textSecondary)
  }
}

/// A number in a small square.
struct PlaceMark: View {
  let place: Int
  var isFilled = true
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: Formats.number(Double(place)))
      .typeStyle(theme.type.supporting, tabular: true)
      .foregroundStyle(isFilled ? theme.colors.text : theme.colors.textSecondary)
      .frame(minWidth: 24, minHeight: 24)
      .background(
        isFilled ? theme.colors.neutral : ThemeColor(.clear), in: RoundedRectangle(cornerRadius: 4))
  }
}

private struct WordsField: View {
  let question: Wire.QuestionTextarea
  let field: AskField
  @State private var text: String
  @FocusState private var isFocused: Bool
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  init(question: Wire.QuestionTextarea, field: AskField) {
    (self.question, self.field) = (question, field)
    var text = ""
    if case .textarea(let answer) = field.answer { text = answer.value ?? "" }
    _text = State(initialValue: text)
  }

  var body: some View {
    let hint = question.placeholder ?? words(.askAnswer)
    // The system's editor starts its words 5 points in.
    let edge: CGFloat = 5
    ZStack(alignment: .topLeading) {
      if text.isEmpty {
        Text(verbatim: hint)
          .foregroundStyle(theme.colors.textSecondary)
          .padding(.horizontal, edge)
          .padding(.vertical, topInset)
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      }
      if isStill {
        Text(verbatim: text).padding(.horizontal, edge).padding(.vertical, topInset)
      } else {
        TextEditor(text: $text)
          .scrollContentBackground(.hidden)
          .focused($isFocused)
          .accessibilityLabel(question.label)
          .accessibilityHint(hint)
      }
    }
    .typeStyle(theme.type.body)
    .foregroundStyle(theme.colors.text)
    .frame(maxWidth: .infinity, alignment: .topLeading)
    .frame(height: 4 * 22 * growth, alignment: .topLeading)
    .padding(.horizontal, theme.space(1))
    .padding(.vertical, theme.space(1.5))
    .background(theme.colors.neutral, in: RoundedRectangle(cornerRadius: 8))
    .overlay {
      if field.isInvalid {
        RoundedRectangle(cornerRadius: 8).strokeBorder(theme.colors.error, lineWidth: 1)
      }
    }
    .onAppear { isFocused = true }
    .onChange(of: text) { _, text in
      let isBlank = text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      field.give(
        isBlank
          ? nil : .textarea(.init(questionId: question.id, mode: .answered, value: text)))
    }
  }

  private var topInset: CGFloat {
    #if os(iOS)
      8
    #else
      0
    #endif
  }
}

struct SelectField: View {
  let question: Wire.QuestionSelect
  let field: AskField
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let picked = Self.picked(field)
    let isMultiple = question.multiple == true
    VStack(spacing: theme.space(1)) {
      ForEach(Array(question.options.enumerated()), id: \.element.id) { index, option in
        let isPicked = picked.contains(option.id)
        Button {
          Self.toggle(option.id, of: question, in: field)
        } label: {
          HStack(spacing: theme.space(2)) {
            if !isMultiple, index < 9 { PlaceMark(place: index + 1) }
            OptionWords(label: option.label, detail: option.description)
            if isMultiple { CheckMark(isOn: isPicked) }
          }
          .modifier(RowSurface(fill: isPicked ? .picked : isMultiple ? .plain : .filled))
        }
        .buttonStyle(PressableRowStyle())
        .accessibilityAddTraits(isPicked ? .isSelected : [])
      }
    }
  }

  private static func picked(_ field: AskField) -> [String] {
    guard case .select(let answer) = field.answer else { return [] }
    return answer.value ?? []
  }

  /// Picks the option, or lets it go where the question takes more than one.
  static func toggle(_ id: String, of question: Wire.QuestionSelect, in field: AskField) {
    var next = [id]
    if question.multiple == true {
      let picked = picked(field)
      let isOn = picked.contains(id)
      // The answer keeps the order of the options.
      next = question.options.map(\.id).filter { $0 == id ? !isOn : picked.contains($0) }
    }
    field.give(
      next.isEmpty ? nil : .select(.init(questionId: question.id, mode: .answered, value: next)))
  }
}

private struct CheckMark: View {
  let isOn: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 4)
    shape.fill(isOn ? theme.colors.accent : ThemeColor(.clear))
      .overlay { shape.strokeBorder(isOn ? ThemeColor(.clear) : theme.colors.borderControl) }
      .overlay { if isOn { IconView(.check, size: 12).foregroundStyle(theme.colors.onAccent) } }
      .frame(width: 18, height: 18)
      .accessibilityHidden(true)
  }
}

private struct ScaleField: View {
  let question: Wire.QuestionScale
  let field: AskField
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let stops = Int(shared(0) { try Client.askScaleStops })
    VStack(alignment: .leading, spacing: theme.space(2)) {
      HStack(alignment: .top, spacing: theme.space(3)) {
        AskNote(text: question.minLabel).frame(maxWidth: .infinity, alignment: .leading)
        AskNote(text: question.maxLabel).multilineTextAlignment(.trailing)
          .frame(maxWidth: .infinity, alignment: .trailing)
      }
      .accessibilityHidden(true)
      HStack(spacing: theme.space(1)) {
        ForEach(Array(1...max(1, stops)), id: \.self) { stop in
          let isPicked = value == Double(stop)
          Button {
            field.give(
              .scale(.init(questionId: question.id, mode: .answered, value: Double(stop))))
          } label: {
            Text(verbatim: Formats.number(Double(stop)))
              .typeStyle(theme.type.label, tabular: true)
              .foregroundStyle(isPicked ? theme.colors.onAccent : theme.colors.text)
              .lineLimit(1)
              .minimumScaleFactor(0.5)
              .frame(maxWidth: .infinity, minHeight: 32)
              .background(
                isPicked ? theme.colors.accent : theme.colors.neutral,
                in: RoundedRectangle(cornerRadius: 4))
          }
          .buttonStyle(PressableRowStyle())
          .accessibilityLabel(label(stop, of: stops))
          .accessibilityAddTraits(isPicked ? .isSelected : [])
        }
      }
    }
  }

  private var value: Double? {
    guard case .scale(let answer) = field.answer else { return nil }
    return answer.value
  }

  /// The ends are heard with their words, which stand over them for the eye.
  private func label(_ stop: Int, of stops: Int) -> String {
    let number = Formats.number(Double(stop))
    if stop == 1 { return "\(number), \(question.minLabel)" }
    return stop == stops ? "\(number), \(question.maxLabel)" : number
  }
}

private struct StepButton: View {
  let isMore: Bool
  var isSmall = false
  let isOff: Bool
  let action: () -> Void
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let side = (isSmall ? 24 : 32) * max(1, min(growth, 2) * 0.75)
    Button(action: action) {
      IconView(isMore ? .askMore : .askLess, size: isSmall ? 12 : 16)
        .foregroundStyle(theme.colors.icon)
        .frame(width: side, height: side)
        .background(theme.colors.neutral, in: RoundedRectangle(cornerRadius: isSmall ? 4 : 8))
        .touchTarget(side)
    }
    .buttonStyle(PressableRowStyle())
    .buttonRepeatBehavior(.enabled)
    .disabled(isOff)
    .opacity(isOff ? 0.4 : 1)
    .accessibilityLabel(words(isMore ? .askMore : .askLess))
  }
}

private struct NumberField: View {
  let question: Wire.QuestionNumber
  let field: AskField
  @State private var text: String
  @FocusState private var isTyping: Bool
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  init(question: Wire.QuestionNumber, field: AskField) {
    (self.question, self.field) = (question, field)
    _text = State(initialValue: Self.value(field).map(Self.typed) ?? "")
  }

  private static func value(_ field: AskField) -> Double? {
    guard case .number(let answer) = field.answer else { return nil }
    return answer.value
  }

  private static func typed(_ value: Double) -> String {
    NumberReader(locale: Formats.locale).text(value)
  }

  var body: some View {
    let start = shared(question.min) {
      try Client.askNumberStart(
        min: question.min, max: question.max, step: question.step,
        placeholder: question.placeholder)
    }
    let value = Self.value(field)
    VStack(spacing: theme.space(2)) {
      HStack(spacing: theme.space(6)) {
        StepButton(isMore: false, isOff: next(-1, from: start) < question.min) { move(-1, from: start) }
        figure(start).frame(width: 128)
        StepButton(isMore: true, isOff: next(1, from: start) > question.max) { move(1, from: start) }
      }
      AskNote(
        text: words(.askRange, ["min": .double(question.min), "max": .double(question.max)]),
        isWrong: field.isInvalid)
    }
    .frame(maxWidth: .infinity)
    // The answer can change from outside, as when the person writes their own words in its place.
    .onChange(of: value) { _, value in
      if value != counted(text) { text = value.map(Self.typed) ?? "" }
    }
  }

  private func figure(_ start: Double) -> some View {
    Group {
      if isStill {
        Text(verbatim: text.isEmpty ? Self.typed(start) : text)
          .foregroundStyle(text.isEmpty ? theme.colors.textDisabled : theme.colors.text)
      } else {
        // A Mac puts a field's own prompt at its start, whatever the alignment.
        TextField(question.label, text: $text, prompt: Text(verbatim: ""))
          .textFieldStyle(.plain)
          .background {
            if text.isEmpty {
              Text(verbatim: Self.typed(start)).foregroundStyle(theme.colors.textDisabled)
                .accessibilityHidden(true)
            }
          }
          .foregroundStyle(theme.colors.text)
          .modifier(NumberKeys())
          .focused($isTyping)
          .onSubmit {
            settle()
            field.goOn()
          }
          .onChange(of: isTyping) { if !isTyping { settle() } }
          .onChange(of: text) { _, text in
            let value = counted(text)
            if value != Self.value(field) { give(value) }
          }
      }
    }
    .typeStyle(
      TypeStyle(size: 30, weight: .semibold, leading: 36, relativeTo: .title), tabular: true
    )
    .multilineTextAlignment(.center)
    .lineLimit(1)
    .minimumScaleFactor(0.4)
    .padding(.bottom, theme.space(1))
    .overlay(alignment: .bottom) {
      Rectangle().fill(field.isInvalid ? theme.colors.error : theme.colors.borderStrong)
        .frame(height: 1)
    }
  }

  /// The number that the text counts as: the nearest end where it lies outside the range.
  private func counted(_ text: String) -> Double? {
    NumberReader(locale: Formats.locale).number(text)
      .flatMap(NumberRange(minimum: question.min, maximum: question.max).nearest)
  }

  /// Shows the number that counts in place of what was typed.
  private func settle() { text = Self.value(field).map(Self.typed) ?? "" }

  private func give(_ value: Double?) {
    field.give(value.map { .number(.init(questionId: question.id, mode: .answered, value: $0)) })
  }

  /// One step on. It can lie outside the range, where a step that is cut short would not be one.
  private func next(_ way: Double, from start: Double) -> Double {
    let from = Self.value(field) ?? start
    // Steps of 0.1 add up to 0.30000000000000004.
    return ((from + way * question.step) * 1e10).rounded() / 1e10
  }

  private func move(_ way: Double, from start: Double) { give(next(way, from: start)) }
}

private struct NumberKeys: ViewModifier {
  func body(content: Content) -> some View {
    #if os(iOS)
      // The decimal pad has no minus.
      content.keyboardType(.numbersAndPunctuation)
    #else
      content
    #endif
  }
}

private struct AllocationField: View {
  let question: Wire.QuestionAllocation
  let field: AskField
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let given = given
    let placed = given.values.reduce(0, +)
    let left = question.total - placed
    VStack(alignment: .leading, spacing: theme.space(3)) {
      HStack(alignment: .firstTextBaseline) {
        if field.isInvalid {
          AskNote(text: words(.askLeft, ["left": .int(left)]), isWrong: true)
        } else {
          AskNote(text: words(.askPlaced))
        }
        Spacer(minLength: theme.space(2))
        AskNote(
          text: words(
            .askPlacedOf,
            ["placed": .int(placed), "total": .int(question.total)]))
      }
      ForEach(question.options, id: \.id) { option in
        let amount = given[option.id] ?? 0
        VStack(alignment: .leading, spacing: theme.space(1.5)) {
          HStack(spacing: theme.space(2)) {
            OptionWords(label: option.label, detail: option.description)
            HStack(spacing: theme.space(2)) {
              StepButton(isMore: false, isSmall: true, isOff: amount <= 0) {
                set(option.id, max(0, amount - question.step))
              }
              Text(verbatim: Formats.number(Double(amount)))
                .typeStyle(theme.type.label, tabular: true)
                .foregroundStyle(theme.colors.text)
                .frame(minWidth: 28)
              StepButton(isMore: true, isSmall: true, isOff: left <= 0) {
                set(option.id, min(amount + left, amount + question.step))
              }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(option.label)
            .accessibilityValue(Formats.number(Double(amount)))
            .accessibilityAdjustableAction { way in
              switch way {
              case .increment where left > 0:
                set(option.id, min(amount + left, amount + question.step))
              case .decrement where amount > 0: set(option.id, max(0, amount - question.step))
              default: break
              }
            }
          }
          boxes(amount)
        }
      }
    }
  }

  private var given: [String: Int] {
    guard case .allocation(let answer) = field.answer else { return [:] }
    return answer.value ?? [:]
  }

  private func boxes(_ amount: Int) -> some View {
    HStack(spacing: 2) {
      ForEach(Array(0..<max(1, question.total / max(1, question.step))), id: \.self) { box in
        RoundedRectangle(cornerRadius: 2)
          .fill(
            box < amount / max(1, question.step) ? theme.colors.textSecondary : theme.colors.neutral
          )
      }
    }
    .frame(height: 16)
    .accessibilityHidden(true)
  }

  private func set(_ id: String, _ amount: Int) {
    let given = given
    let value = Dictionary(
      question.options.map { ($0.id, $0.id == id ? amount : given[$0.id] ?? 0) },
      uniquingKeysWith: { $1 })
    field.give(.allocation(.init(questionId: question.id, mode: .answered, value: value)))
  }
}

private struct RequirementField: View {
  let question: Wire.QuestionRanking
  let field: AskField
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(spacing: theme.space(2)) {
      ForEach(question.options, id: \.id) { option in
        ViewThatFits(in: .horizontal) {
          HStack(spacing: theme.space(3)) {
            OptionWords(label: option.label, detail: option.description).frame(minWidth: 120)
            pair(option)
          }
          VStack(alignment: .leading, spacing: theme.space(1)) {
            OptionWords(label: option.label, detail: option.description)
            pair(option)
          }
        }
      }
    }
  }

  private var value: Wire.ConstraintListValue {
    guard case .constraintList(let answer) = field.answer, let value = answer.value else {
      return .init(hard: [], soft: [])
    }
    return value
  }

  private func pair(_ option: Wire.SelectOption) -> some View {
    HStack(spacing: 2) {
      half(option, isHard: false)
      half(option, isHard: true)
    }
    .padding(2)
    .background(theme.colors.neutral, in: RoundedRectangle(cornerRadius: 8))
    .fixedSize()
    .accessibilityElement(children: .contain)
    .accessibilityLabel(option.label)
  }

  private func half(_ option: Wire.SelectOption, isHard: Bool) -> some View {
    let isOn = (isHard ? value.hard : value.soft).contains(option.id)
    return Button {
      toggle(option.id, isHard: isHard, isOn: isOn)
    } label: {
      Text(verbatim: words(isHard ? .askHard : .askSoft))
        .typeStyle(theme.type.supporting)
        .foregroundStyle(isOn ? theme.colors.text : theme.colors.textSecondary)
        .padding(.horizontal, theme.space(3))
        .frame(minHeight: 28)
        .background(
          isOn ? RowSurface.picked : ThemeColor(.clear), in: RoundedRectangle(cornerRadius: 6))
    }
    .buttonStyle(PressableRowStyle())
    .accessibilityAddTraits(isOn ? .isSelected : [])
  }

  private func toggle(_ id: String, isHard: Bool, isOn: Bool) {
    var next = value
    next.hard.removeAll { $0 == id }
    next.soft.removeAll { $0 == id }
    if !isOn { if isHard { next.hard.append(id) } else { next.soft.append(id) } }
    let isEmpty = next.hard.isEmpty && next.soft.isEmpty
    field.give(
      isEmpty
        ? nil : .constraintList(.init(questionId: question.id, mode: .answered, value: next)))
  }
}
