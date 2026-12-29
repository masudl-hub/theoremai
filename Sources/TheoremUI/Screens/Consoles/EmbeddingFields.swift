import SwiftUI
import Theorem
import TheoremWire

/// The cards of the console that run something.
enum EmbeddingCard { case documents, query }

extension FocusedValues {
  /// The card that what is typed goes to.
  @Entry var embeddingCard: EmbeddingCard?
}

/// The documents of the console, as text and files or as JSON, and a button that embeds them.
struct EmbeddingDocumentsCard: View {
  let form: EmbeddingDocumentsForm
  let isRunning: Bool
  let onRun: () -> Void
  let onStop: () -> Void
  @FocusedValue(\.embeddingCard) private var focused
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let label = words(.embeddingDocuments)
    RequestCard(title: label) {
      RequestFormPicker(
        Binding {
          form.form
        } set: {
          form.show($0)
        }, hasFields: true,
        label: words(.decisionShape), fieldsLabel: words(.decisionFields),
        jsonLabel: words(.dataJson))
    } content: {
      if form.form == .fields {
        fields
      } else {
        JsonRequest(
          Binding {
            form.json
          } set: {
            form.edit(json: $0)
          }, label: label,
          isInvalid: form.isInvalid)
      }
      RunBar(
        note: form.note, isReady: form.isReady, isRunning: isRunning,
        runLabel: words(.embeddingIndex), runningLabel: words(.embeddingIndexing),
        stopLabel: words(.embeddingStop), hasShortcuts: focused != .query, onRun: onRun,
        onStop: onStop)
    }
    .focusedValue(\.embeddingCard, .documents)
  }

  @ViewBuilder private var fields: some View {
    let accept = accept
    TextBesideFile(gap: theme.space(3)) {
      if form.rules.text { text }
      if !accept.isEmpty {
        FileDrop(
          label: words(.embeddingFiles), hint: words(.embeddingDropFiles), accept: accept,
          hasMany: true, error: form.unreadable
        ) { files in Task { await form.add(files) } }
      }
    }
    ForEach(groups) { group in
      TextGroup(group: group) { form.remove(Set(group.documents.map(\.id))) }
    }
    AddedFiles(form: form)
  }

  private var text: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) {
      EntryField(
        label: words(.embeddingText),
        text: Binding {
          form.text
        } set: {
          form.text = $0
        },
        placeholder: words(.embeddingTextPlaceholder), lines: 4...12)
      ViewThatFits(in: .horizontal) {
        HStack(spacing: theme.space(2)) {
          splitName
          splitChoice.fixedSize()
          splitter.frame(minWidth: 120)
        }
        VStack(alignment: .leading, spacing: theme.space(2)) {
          splitName
          splitChoice
          splitter
        }
      }
    }
  }

  private var splitName: some View {
    Text(verbatim: words(.embeddingSplit))
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .accessibilityHidden(true)
  }

  private var splitChoice: some View {
    SegmentedChoice(
      label: words(.embeddingSplit),
      options: SplitChoice.allCases.map { ($0.rawValue, words($0.label)) },
      picked: form.choice.rawValue,
      icons: Dictionary(uniqueKeysWithValues: SplitChoice.allCases.map { ($0.rawValue, $0.icon) })
    ) { picked in
      if let choice = SplitChoice(rawValue: picked) { form.choice = choice }
    }
  }

  @ViewBuilder private var splitter: some View {
    if form.choice == .custom {
      EntryField(
        label: words(.embeddingSeparator),
        text: Binding {
          form.separator
        } set: {
          form.separator = $0
        },
        placeholder: words(.embeddingSeparator), isCode: true)
    }
  }

  /// The types that the profile takes, and text files when it takes text.
  private var accept: [String] {
    (form.rules.attachments?.accept ?? [])
      + (form.rules.text ? ["text/*", ".md", ".csv", ".json"] : [])
  }

  /// The added documents that are words, by where they came from. The typed text is on screen.
  private var groups: [TextGroup.Group] {
    var groups: [TextGroup.Group] = []
    for document in form.added where document.media == nil {
      let source =
        document.from.map { words(.embeddingFromFile, ["name": .string($0)]) }
        ?? words(.embeddingFromJson)
      if let at = groups.firstIndex(where: { $0.id == source }) {
        groups[at].documents.append(document)
      } else {
        groups.append(.init(id: source, documents: [document]))
      }
    }
    return groups
  }
}

extension SplitChoice {
  fileprivate var label: LabelKey {
    switch self {
    case .whole: .embeddingSplitWhole
    case .paragraphs: .embeddingSplitParagraphs
    case .lines: .embeddingSplitLines
    case .commas: .embeddingSplitCommas
    case .custom: .embeddingSplitCustom
    }
  }
  fileprivate var icon: TheoremIcon {
    switch self {
    case .whole: .splitWhole
    case .paragraphs: .splitParagraphs
    case .lines: .splitLines
    case .commas: .splitCommas
    case .custom: .splitCustom
    }
  }
}

/// The first few pieces of one source, with how many it made.
private struct TextGroup: View {
  struct Group: Identifiable {
    let id: String
    var documents: [HeldDocument]
  }

  private static let mostPieces = 3
  let group: Group
  let onRemove: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      HStack(spacing: theme.space(1)) {
        quiet(
          words(
            .embeddingGroup,
            ["source": .string(group.id), "count": .int(group.documents.count)])
        )
        .frame(maxWidth: .infinity, alignment: .leading)
        IconButton(.remove, label: words(.embeddingRemove, ["name": .string(group.id)]), size: 14) {
          onRemove()
        }
      }
      ForEach(group.documents.prefix(Self.mostPieces)) { document in
        Text(verbatim: document.text)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.text)
          .lineLimit(2)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
      if group.documents.count > Self.mostPieces {
        quiet(
          words(.embeddingMore, ["count": .int(group.documents.count - Self.mostPieces)]))
      }
    }
  }

  private func quiet(_ text: String) -> some View {
    Text(verbatim: text)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .fixedSize(horizontal: false, vertical: true)
  }
}

private struct AddedFiles: View {
  let form: EmbeddingDocumentsForm
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let first = form.pieces.count + 1
    let files = form.added.enumerated().filter { $0.element.media != nil }
    if !files.isEmpty {
      Scroller(axes: .horizontal) {
        HStack(alignment: .top, spacing: theme.space(2)) {
          ForEach(files, id: \.element.id) { at, document in
            AddedFile(document: document, number: first + at) { form.remove([document.id]) }
          }
        }
      }
    }
  }
}

private struct AddedFile: View {
  let document: HeldDocument
  let number: Int
  let onRemove: () -> Void
  // The address holds the whole picture, so it is made once.
  @State private var media: HeldMedia?

  init(document: HeldDocument, number: Int, onRemove: @escaping () -> Void) {
    self.document = document
    self.number = number
    self.onRemove = onRemove
    _media = State(wrappedValue: HeldMedia(document.media))
  }

  var body: some View {
    if let media {
      let name = document.name(number)
      FileTile(
        name: document.from ?? media.mimeType, label: "\(name) · \(media.detail)",
        mimeType: media.mimeType, url: media.url,
        removeLabel: words(.embeddingRemove, ["name": .string(name)]), onRemove: onRemove)
    }
  }
}

/// Where the embedded documents stand for a search.
enum IndexStanding {
  case fresh
  /// The documents changed after they were embedded.
  case stale
  /// Another model embedded them, so no score between the two means anything.
  case otherModel
}

/// What to search for: words and a file, or JSON, and a button that searches.
struct EmbeddingQueryCard: View {
  let form: EmbeddingQueryForm
  let index: IndexStanding
  let isRunning: Bool
  let onRun: (Client.EmbeddingInput) -> Void
  let onStop: () -> Void
  @FocusedValue(\.embeddingCard) private var focused
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let label = words(.embeddingQuery)
    RequestCard(title: label) {
      RequestFormPicker(
        Binding {
          form.form
        } set: {
          form.show($0)
        }, hasFields: form.fields != nil,
        label: words(.decisionShape), fieldsLabel: words(.decisionFields),
        jsonLabel: words(.dataJson))
    } content: {
      if form.form == .fields, let fields = form.fields {
        self.fields(fields, label: label)
      } else {
        JsonRequest(
          Binding {
            form.json
          } set: {
            form.edit(json: $0)
          }, label: label,
          isInvalid: form.isInvalid)
      }
      // why: Two buttons cannot share a shortcut, so the card that is typed in has it.
      RunBar(
        note: note, isReady: !form.wasTried || (form.issue == nil && index == .fresh),
        isRunning: isRunning, runLabel: words(.embeddingSearch),
        runningLabel: words(.embeddingSearching), stopLabel: words(.embeddingStop),
        hasShortcuts: focused == .query,
        onRun: { if let input = form.attempt(), index == .fresh { onRun(input) } },
        onStop: onStop)
    }
    .focusedValue(\.embeddingCard, .query)
  }

  private var note: String? {
    guard form.wasTried else { return nil }
    if let issue = form.issue { return issue }
    return switch index {
    case .fresh: nil
    case .stale: words(.embeddingStale)
    case .otherModel: words(.embeddingRemodelled)
    }
  }

  private func fields(_ fields: Client.EmbeddingFields, label: String) -> some View {
    TextBesideFile(gap: theme.space(3)) {
      if form.rules.text {
        EntryField(
          label: label,
          text: Binding {
            form.fields?.text ?? ""
          } set: { text in
            guard var next = form.fields, next.text != text else { return }
            next.text = text
            form.edit(next)
          },
          placeholder: words(.embeddingQueryPlaceholder), lines: 2...6)
      }
      if let part = fields.media.first {
        QueryFile(part: part) {
          guard var next = form.fields else { return }
          next.media = []
          form.edit(next)
        }
        .id(part)
      } else if let accept = form.rules.attachments?.accept, !accept.isEmpty {
        FileDrop(
          label: words(.embeddingQueryFile), hint: words(.embeddingQueryFile), accept: accept,
          error: form.unreadable
        ) { files in Task { await form.add(files) } }
      }
    }
  }
}

private struct QueryFile: View {
  let onRemove: () -> Void
  @State private var media: HeldMedia?

  init(part: Client.EmbeddingMediaPart, onRemove: @escaping () -> Void) {
    self.onRemove = onRemove
    _media = State(wrappedValue: HeldMedia(part))
  }

  var body: some View {
    if let media {
      FileTile(
        name: media.mimeType, label: media.detail, mimeType: media.mimeType, url: media.url,
        removeLabel: words(.embeddingRemove, ["name": .string(media.mimeType)]),
        onRemove: onRemove)
    }
  }
}

/// Text with a file beside it, at two thirds and one third. On a narrow screen the file is under it.
private struct TextBesideFile: Layout {
  let gap: CGFloat
  private let least: CGFloat = 480

  private func frames(_ width: CGFloat, _ subviews: Subviews) -> [CGRect] {
    let isBeside = subviews.count == 2 && width >= least
    let third = (width - 2 * gap) / 3
    var (x, y): (CGFloat, CGFloat) = (0, 0)
    return subviews.enumerated().map { at, view in
      let room = isBeside ? (at == 0 ? third * 2 + gap : third) : width
      let height = view.sizeThatFits(ProposedViewSize(width: room, height: nil)).height
      defer { if isBeside { x += room + gap } else { y += height + gap } }
      return CGRect(x: x, y: y, width: room, height: height)
    }
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? least
    return CGSize(width: width, height: frames(width, subviews).map(\.maxY).max() ?? 0)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) {
    for (view, frame) in zip(subviews, frames(bounds.width, subviews)) {
      view.place(
        at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
        proposal: ProposedViewSize(width: frame.width, height: frame.height))
    }
  }
}
