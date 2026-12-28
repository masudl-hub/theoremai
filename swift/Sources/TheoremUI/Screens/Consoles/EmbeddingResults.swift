import SwiftUI
import Theorem
import TheoremWire

/// How many matches are listed, best first. The space shows the same ones.
private let mostMatches = 10
/// The most that the space or the list stands.
private let mostHeight: CGFloat = 460

/// The names of the documents as they were embedded.
struct DocumentNames {
  let inputs: [Client.EmbeddingInput]
  let documents: [HeldDocument]

  @MainActor func callAsFunction(_ at: Int) -> String {
    if documents.indices.contains(at) { return documents[at].name(at + 1) }
    guard inputs.indices.contains(at) else { return "" }
    return HeldDocument(id: at, input: inputs[at], from: nil).name(at + 1)
  }
}

extension Client.ResultMetaResult {
  @MainActor fileprivate init(model: String, usage: Client.EmbeddingUsage?, elapsedMs: Double?) {
    self.init(
      model: model,
      usage: usage.map { .init(inputTokens: $0.inputTokens, costUsd: $0.costUsd) },
      elapsedMs: elapsedMs,
      tokens: words(.embeddingTokens, ["count": JSONValue(number: usage?.inputTokens ?? 0)]))
  }
}

/// The embedded documents as a space or a list, or why they could not be embedded.
struct IndexCard: View {
  let index: EmbeddingIndexController
  let documents: [HeldDocument]
  /// The vector of the last search.
  let query: [Double]?
  let matches: [Client.EmbeddingMatch]
  @Binding var pointed: Int?
  @State private var showsList = false
  @State private var laid: Laid?
  @Environment(\.theoremTheme) private var theme

  private struct Laid {
    let vectors: [[Double]]
    let space: Client.EmbeddingSpace
    let map: SpaceMap
  }

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(4)) {
      if let failure = index.state.failure { FailureBanner(title: failure.error) }
      if let result = index.state.result {
        let name = DocumentNames(inputs: result.inputs, documents: documents)
        ResultStack(
          meta: .init(model: result.model, usage: result.usage, elapsedMs: index.state.elapsedMs),
          isStale: false
        ) {
          ChartCard(
            title: words(.embeddingIndex),
            value: words(.embeddingIndexed, ["count": .int(result.vectors.count)])
          ) {
            SegmentedChoice(
              label: words(.embeddingView),
              options: [("space", words(.embeddingSpace)), ("list", words(.embeddingList))],
              picked: showsList ? "list" : "space"
            ) { showsList = $0 == "list" }
            .fixedSize()
          } content: {
            if showsList {
              VectorList(vectors: result.vectors, name: name, pointed: $pointed)
            } else if let laid, laid.vectors == result.vectors {
              LandedSpace(
                space: laid.space, map: laid.map, query: query, matches: matches, name: name,
                pointed: $pointed)
            } else {
              Color.clear
                .aspectRatio(1, contentMode: .fit)
                .frame(maxWidth: mostHeight)
                .frame(maxWidth: .infinity)
            }
          }
          .arrives("index")
        }
        .task(id: result.vectors) { await lay(result.vectors) }
      }
    }
  }

  private func lay(_ vectors: [[Double]]) async {
    guard laid?.vectors != vectors, let space = try? await Client.layoutSpaceSoon(vectors),
      !Task.isCancelled
    else { return }
    let geometry = shared(Client.SpaceGeometry(segments: [], dots: [])) {
      try Client.spaceGeometry(space)
    }
    laid = Laid(
      vectors: vectors, space: space,
      map: SpaceMap(
        id: UUID().uuidString,
        documents: space.documents.map {
          .init(index: $0.index, position: SIMD3($0.position), cluster: Int($0.cluster))
        },
        clusterCount: space.clusters.count, geometry: SpaceGeometry(geometry)))
  }
}

extension SIMD3 where Scalar == Float {
  fileprivate init(_ place: [Double]) {
    self.init()
    for (at, value) in place.prefix(3).enumerated() { self[at] = Float(value) }
  }
}

extension SpaceGeometry {
  fileprivate init(_ geometry: Client.SpaceGeometry) {
    self.init(segments: geometry.segments.map(Float.init), dots: geometry.dots.map(Float.init))
  }
}

/// The space, with the last search among the documents that it matched.
private struct LandedSpace: View {
  let space: Client.EmbeddingSpace
  let map: SpaceMap
  let query: [Double]?
  let matches: [Client.EmbeddingMatch]
  let name: DocumentNames
  @Binding var pointed: Int?
  @State private var kept = Kept<Asked, SpaceQuery?>()

  private struct Asked: Equatable {
    let map: String
    let query: [Double]?
  }

  var body: some View {
    let landed = kept(Asked(map: map.id, query: query)) { land() }
    let label = words(.embeddingSpaceLabel, ["count": .int(space.documents.count)])
    EmbeddingSpaceView(
      map, query: landed, selected: $pointed,
      label: landed == nil ? label : "\(label) \(words(.embeddingSpaceQuery))"
    ) { name($0) }
  }

  private func land() -> SpaceQuery? {
    guard let query else { return nil }
    return shared(nil) {
      guard let at = try Client.placeQuery(space, query: query) else { return nil }
      let close = try closest()
      return SpaceQuery(
        position: SIMD3(at), matches: Set(close.map(\.index)),
        geometry: SpaceGeometry(try Client.queryGeometry(space, at: at, matches: close)))
    }
  }

  /// The listed matches that stand out from all documents, each with how far it does: 0 at the
  /// limit, and 1 for the same direction as the search.
  private func closest() throws -> [Client.QueryMatch] {
    let limit = try Client.outlierThreshold(matches.map(\.score))
    return matches.prefix(mostMatches).filter { $0.score > limit }.map {
      .init(index: $0.index, closeness: limit < 1 ? min(($0.score - limit) / (1 - limit), 1) : 1)
    }
  }
}

/// Every document with the first numbers of its vector.
private struct VectorList: View {
  let vectors: [[Double]]
  let name: DocumentNames
  @Binding var pointed: Int?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(2)) {
      HStack(spacing: theme.space(2)) {
        Text(
          verbatim: words(.embeddingWidth, ["dimensions": .int(vectors.first?.count ?? 0)])
        )
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .frame(maxWidth: .infinity, alignment: .leading)
        CopyVectors(vectors: vectors)
      }
      if vectors.count > 8 {
        Scroller { LazyVStack(spacing: 0) { rows } }.frame(height: mostHeight)
      } else {
        VStack(spacing: 0) { rows }
      }
    }
  }

  private var rows: some View {
    ForEach(vectors.indices, id: \.self) { at in
      VectorRow(name: name(at), vector: vectors[at])
        .modifier(Pointed(index: at, pointed: $pointed))
    }
  }
}

private struct VectorRow: View {
  private static let mostValues = 4
  let name: String
  let vector: [Double]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: theme.space(2)) {
      VStack(alignment: .leading, spacing: 0) {
        Text(verbatim: name)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.text)
        Text(verbatim: values)
          .typeStyle(theme.type.supporting, tabular: true)
          .foregroundStyle(theme.colors.textSecondary)
      }
      .lineLimit(1)
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)
      CopyLater(label: words(.embeddingCopyVector)) { [vector] in compact(vector) }
    }
  }

  private var values: String {
    let first = vector.prefix(Self.mostValues).map { String(format: "%.4f", $0) }
    return "[\(first.joined(separator: ", "))\(vector.count > Self.mostValues ? ", …" : "")]"
  }
}

private func compact(_ value: some Encodable) -> String {
  (try? JSONEncoder().encode(value)).map { String(decoding: $0, as: UTF8.self) } ?? ""
}

/// A button that makes its text only when it is pressed, and then says that it copied.
private struct CopyLater: View {
  let label: String
  let text: () -> String
  @State private var copies = 0
  @State private var isCopied = false

  var body: some View {
    IconButton(
      isCopied ? .copied : .copy, label: isCopied ? words(.embeddingCopied) : label, size: 14
    ) {
      copyToPasteboard(text())
      copies += 1
    }
    .modifier(SaysCopied(copies: copies, isCopied: $isCopied))
  }
}

private struct CopyVectors: View {
  let vectors: [[Double]]
  @State private var copies = 0
  @State private var isCopied = false

  var body: some View {
    Button {
      copyToPasteboard(compact(vectors))
      copies += 1
    } label: {
      Text(verbatim: words(isCopied ? .embeddingCopied : .embeddingCopyVectors))
    }
    .buttonStyle(TheoremButtonStyle(.ghost))
    .modifier(SaysCopied(copies: copies, isCopied: $isCopied))
  }
}

private struct SaysCopied: ViewModifier {
  let copies: Int
  @Binding var isCopied: Bool

  func body(content: Content) -> some View {
    content.task(id: copies) {
      guard copies > 0 else { return }
      isCopied = true
      AccessibilityNotification.Announcement(words(.embeddingCopied)).post()
      try? await Task.sleep(for: .seconds(2))
      if !Task.isCancelled { isCopied = false }
    }
  }
}

/// A row that points at its document, here and in the space: under a pointer, or after a tap.
private struct Pointed: ViewModifier {
  let index: Int
  @Binding var pointed: Int?
  @Environment(\.theoremTheme) private var theme

  func body(content: Content) -> some View {
    content
      .padding(.horizontal, theme.space(2))
      .padding(.vertical, theme.space(1))
      .background(
        pointed == index ? AnyShapeStyle(theme.colors.muted) : AnyShapeStyle(.clear),
        in: RoundedRectangle(cornerRadius: theme.radius.container)
      )
      .contentShape(Rectangle())
      .onHover { isOver in
        if isOver { pointed = index } else if pointed == index { pointed = nil }
      }
      #if os(iOS)
        .onTapGesture { pointed = pointed == index ? nil : index }
      #endif
  }
}

/// What the last search found: the documents most like it, best first.
struct EmbeddingMatches: View {
  let index: Client.EmbeddingIndex
  let search: EmbeddingController
  let documents: [HeldDocument]
  /// Nil while they are ranked.
  let matches: [Client.EmbeddingMatch]?
  @Binding var pointed: Int?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let state = search.state
    VStack(alignment: .leading, spacing: theme.space(4)) {
      if let failure = state.failure { FailureBanner(title: failure.error) }
      if let result = state.result, !result.embeddings.isEmpty {
        ResultStack(
          meta: .init(model: result.model, usage: result.usage, elapsedMs: state.elapsedMs),
          isStale: state.status == .embedding
        ) {
          found.arrives("matches")
        }
      }
    }
  }

  @ViewBuilder private var found: some View {
    let name = DocumentNames(inputs: index.inputs, documents: documents)
    if let matches, let lead = matches.first {
      let shown = Array(matches.prefix(mostMatches))
      VStack(alignment: .leading, spacing: theme.space(3)) {
        MatchesHeading(
          value: Formats.decimal(lead.score),
          note: matches.count > shown.count
            ? words(
              .embeddingMatchesShown, ["shown": .int(shown.count), "count": .int(matches.count)])
            : words(.embeddingBest, ["name": .string(name(lead.index))]))
        VStack(spacing: theme.space(1)) {
          ForEach(shown, id: \.index) { match in
            MatchRow(name: name(match.index), score: match.score, isLead: match.index == lead.index)
              .modifier(Pointed(index: match.index, pointed: $pointed))
          }
        }
        .padding(.horizontal, -theme.space(2))
      }
    } else if matches != nil {
      FailureBanner(title: words(.embeddingNoMatches), isWarning: true)
    }
  }
}

private struct MatchesHeading: View {
  let value: String
  let note: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(1)) {
      Text(verbatim: words(.embeddingMatches))
        .typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .accessibilityAddTraits(.isHeader)
      HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
        Text(verbatim: value)
          .typeStyle(theme.type.figure, tabular: true)
          .foregroundStyle(theme.charts.clear)
          .fixedSize()
        Text(verbatim: note)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(2)
      }
      .accessibilityElement(children: .combine)
    }
  }
}

private struct MatchRow: View {
  let name: String
  let score: Double
  let isLead: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let score = Formats.decimal(score)
    VStack(alignment: .leading, spacing: theme.space(1)) {
      HStack(alignment: .firstTextBaseline, spacing: theme.space(3)) {
        Text(verbatim: name)
          .foregroundStyle(theme.colors.text)
          .lineLimit(2)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(verbatim: score)
          .monospacedDigit()
          .foregroundStyle(theme.colors.textSecondary)
          .fixedSize()
      }
      .typeStyle(theme.type.supporting)
      ShareBar(share: max(self.score, 0), isLead: isLead)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(name): \(score)")
  }
}
