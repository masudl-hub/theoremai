import SwiftUI
import Theorem
import TheoremWire

/// The images that a state names, and how to replace one.
struct StateImages {
  var images: [String: Client.DecisionAsset] = [:]
  var onImage: @MainActor (String, Client.DecisionAsset) -> Void = { _, _ in }
}

/// A value as fields: an object as named fields, a list of words as tokens, and another list as
/// rows. A new field, or a field of another type, needs the JSON.
struct StateFields: View {
  let value: JSONValue
  let label: String
  var images = StateImages()
  let onChange: (JSONValue) -> Void

  var body: some View {
    if case .object(let fields) = value {
      ObjectFields(fields: fields, images: images, onChange: onChange)
    } else {
      StateField(value: value, label: label, images: images, onChange: onChange)
    }
  }
}

private struct StateField: View {
  let value: JSONValue
  let label: String
  let images: StateImages
  let onChange: (JSONValue) -> Void

  var body: some View {
    switch value {
    case .array(let items):
      ListField(items: items, label: label, images: images) { onChange(.array($0)) }
    case .object(let fields):
      FieldGroup(label: label) { ObjectFields(fields: fields, images: images, onChange: onChange) }
    default:
      PlainField(value: value, label: label, images: images, onChange: onChange)
    }
  }
}

private struct ObjectFields: View {
  let fields: JSONObject
  let images: StateImages
  let onChange: (JSONValue) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) {
      ForEach(fields.keys, id: \.self) { key in
        StateField(value: fields[key] ?? .null, label: fieldWords(key), images: images) { next in
          var changed = fields
          changed[key] = next
          onChange(.object(changed))
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

@MainActor private func fieldWords(_ key: String) -> String {
  shared(key) { try Client.fieldNameLabel(key) }
}

/// A text, a number, true or false, or null.
private struct PlainField: View {
  let value: JSONValue
  let label: String
  var isLabelHidden = false
  let images: StateImages
  let onChange: (JSONValue) -> Void
  // why: Decided once, so a field keeps the keyboard as its text grows or stops naming an image.
  @State private var isLong: Bool
  @State private var isImage: Bool

  init(
    value: JSONValue, label: String, isLabelHidden: Bool = false, images: StateImages,
    onChange: @escaping (JSONValue) -> Void
  ) {
    self.value = value
    self.label = label
    self.isLabelHidden = isLabelHidden
    self.images = images
    self.onChange = onChange
    let text = value.string ?? ""
    _isLong = State(initialValue: text.utf16.count > 48 || text.contains(where: \.isNewline))
    _isImage = State(initialValue: value.string.map { images.images[$0] != nil } ?? false)
  }

  var body: some View {
    switch value {
    case .bool(let isOn):
      SwitchField(label: label, isOn: isOn) { onChange(.bool($0)) }
    case .int, .double:
      named {
        HeldNumber(label: label, number: value.number ?? 0) { onChange(JSONValue(number: $0)) }
      }
    case .string(let name) where isImage:
      named { ImageField(name: name, label: label, images: images) }
    case .string(let text):
      named {
        EntryField(
          label: label,
          text: Binding {
            text
          } set: {
            onChange(.string($0))
          },
          lines: isLong ? 2...12 : 1...1)
      }
    default:
      named {
        EntryField(label: label, text: .constant(""), placeholder: "null").disabled(true)
      }
    }
  }

  private func named(@ViewBuilder _ field: () -> some View) -> some View {
    NamedField(label: label, isLabelHidden: isLabelHidden, content: field)
  }
}

/// A number that can be cleared and typed again. The value changes only to another number.
private struct HeldNumber: View {
  let label: String
  let number: Double
  let onChange: (Double) -> Void
  @State private var typed: Double?

  init(label: String, number: Double, onChange: @escaping (Double) -> Void) {
    self.label = label
    self.number = number
    self.onChange = onChange
    _typed = State(initialValue: number)
  }

  var body: some View {
    NumberEntry(
      label: label,
      number: Binding {
        typed
      } set: { next in
        typed = next
        if let next, next != number { onChange(next) }
      },
      whenEmpty: number
    )
    .onChange(of: number) { if typed != number { typed = number } }
  }
}

/// A field that names an image: the image, and a way to replace it.
private struct ImageField: View {
  let name: String
  let label: String
  let images: StateImages
  @State private var open: Int?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let image = images.images[name]
    let url = image.flatMap { image in
      URL(string: shared("") { try Client.imageSrc(image) })
    }
    HStack(alignment: .top, spacing: theme.space(2)) {
      FileTile(
        name: name, label: label, mimeType: image?.mimeType.rawValue, url: url,
        onOpen: url == nil ? nil : { open = 0 })
      ImageDrop(label: label, hint: words(.decisionReplaceImage)) { read in
        if let first = read.first { images.onImage(name, first.image) }
      }
    }
    .screenMediaViewer(
      [
        MediaItem(
          id: name, url: url, mimeType: image?.mimeType.rawValue, name: name, label: label,
          fallback: name, caption: name)
      ], index: $open)
  }
}

/// A list of words as tokens. Another list is rows that can be removed, with one more like the last.
private struct ListField: View {
  let items: [JSONValue]
  let label: String
  let images: StateImages
  let onChange: ([JSONValue]) -> Void
  @State private var keys = RowKeys()
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if shared(false, { try Client.isWordList(items) }) {
      NamedField(label: label) {
        TokensField(label: label, words: items.compactMap(\.string)) {
          onChange($0.map(JSONValue.string))
        }
      }
    } else if let columns = shared(nil, { try Client.tableColumns(items) }), !columns.isEmpty {
      ViewThatFits(in: .horizontal) {
        table(columns)
        rows
      }
    } else {
      rows
    }
  }

  private var rows: some View {
    FieldGroup(label: label) {
      VStack(alignment: .leading, spacing: theme.space(3)) {
        ForEach(Array(keys(items.count).enumerated()), id: \.element) { index, _ in
          let name = words(.dataItem, ["index": .int(index + 1)])
          let item = items[index]
          HStack(alignment: .top, spacing: theme.space(2)) {
            if shared(false, { try Client.isPlain(item) }) {
              PlainField(
                value: item, label: name, isLabelHidden: true, images: images
              ) { set($0, at: index) }
            } else {
              StateField(value: item, label: name, images: images) { set($0, at: index) }
            }
            remove(index)
          }
        }
        add
      }
    }
  }

  private func table(_ columns: [Client.TableColumns]) -> some View {
    let grid = WeightedRow(
      weights: columns.map(\.weight), gap: theme.space(2), least: 64 * max(growth, 1))
    return FieldGroup(label: label, isSetIn: false) {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        grid {
          ForEach(columns, id: \.key) { column in
            Text(verbatim: fieldWords(column.key))
              .typeStyle(theme.type.supporting)
              .foregroundStyle(theme.colors.textSecondary)
              .lineLimit(1)
              .frame(maxWidth: .infinity, alignment: .leading)
          }
          RemoveRow(index: 0) {}.frame(height: 0).hidden()
        }
        .accessibilityHidden(true)
        ForEach(Array(keys(items.count).enumerated()), id: \.element) { index, _ in
          grid {
            ForEach(columns, id: \.key) { column in
              PlainField(
                value: items[index].object?[column.key] ?? .null,
                label: "\(fieldWords(column.key)) \(index + 1)", isLabelHidden: true, images: images
              ) { next in
                var row = items[index].object ?? [:]
                row[column.key] = next
                set(.object(row), at: index)
              }
            }
            remove(index)
          }
        }
        add
      }
    }
  }

  private var add: some View {
    AddRow(field: label) {
      onChange(items + [shared(.string("")) { try Client.blankLike(items.last) }])
    }
  }

  private func remove(_ index: Int) -> some View {
    RemoveRow(index: index) {
      keys.drop(index)
      var rest = items
      rest.remove(at: index)
      onChange(rest)
    }
  }

  private func set(_ item: JSONValue, at index: Int) {
    var changed = items
    changed[index] = item
    onChange(changed)
  }
}

/// Columns that share the width by weight, then one view of its own width. It asks for the width
/// that gives each column `least`.
private struct WeightedRow: Layout {
  let weights: [Double]
  let gap: CGFloat
  let least: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let end = end(subviews)
    let total = CGFloat(weights.reduce(0, +))
    let ideal =
      least * total / CGFloat(max(weights.min() ?? 1, 0.001))
      + gap * CGFloat(weights.count) + end
    let width = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? ideal
    let widths = widths(in: width, end: end)
    let height = zip(subviews, widths).map {
      $0.sizeThatFits(ProposedViewSize(width: $1, height: nil)).height
    }.max()
    return CGSize(width: width, height: height ?? 0)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) {
    var x = bounds.minX
    for (subview, width) in zip(subviews, widths(in: bounds.width, end: end(subviews))) {
      subview.place(
        at: CGPoint(x: x, y: bounds.minY), proposal: ProposedViewSize(width: width, height: nil))
      x += width + gap
    }
  }

  private func end(_ subviews: Subviews) -> CGFloat {
    subviews.last?.sizeThatFits(.unspecified).width ?? 0
  }

  private func widths(in width: CGFloat, end: CGFloat) -> [CGFloat] {
    let room = max(0, width - end - gap * CGFloat(weights.count))
    let total = max(weights.reduce(0, +), 0.001)
    return weights.map { room * CGFloat($0 / total) } + [end]
  }
}
