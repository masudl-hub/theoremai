import SwiftUI
import Theorem
import TheoremWire

/// Search over documents: text to split and files to add, a button that embeds them, and then a
/// search that ranks them by how much they mean the same.
///
/// ```swift
/// @State private var search = EmbeddingController(connection)
/// @State private var index = EmbeddingIndexController(connection)
///
/// TheoremEmbedding(search, index: index)
/// ```
///
/// The app keeps both controllers. When the profile records traces, a button opens the trace.
public struct TheoremEmbedding: View {
  /// A document that is there at the start.
  public struct Document {
    public var input: Client.EmbeddingInput
    /// The name of the file that it came from.
    public var from: String?

    public init(input: Client.EmbeddingInput, from: String? = nil) {
      self.input = input
      self.from = from
    }
  }

  private let search: EmbeddingController
  private let index: EmbeddingIndexController
  private let defaultText: String
  private let defaultDocuments: [Document]
  private let defaultQuery: String
  private let hasColumns: Bool
  private let isTraceOpen: Binding<Bool>?
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - index: embeds the documents, in as many requests as the profile's limits need.
  ///   - defaultText: the text that the documents start with.
  ///   - defaultDocuments: documents that are there at the start, after the text's.
  ///   - defaultQuery: what the search starts with.
  ///   - hasColumns: puts the request beside what comes back, where both fit.
  ///   - isTraceOpen: whether the trace is open, for an app with a control of its own.
  public init(
    _ search: EmbeddingController, index: EmbeddingIndexController, defaultText: String = "",
    defaultDocuments: [Document] = [], defaultQuery: String = "", hasColumns: Bool = false,
    isTraceOpen: Binding<Bool>? = nil
  ) {
    self.search = search
    self.index = index
    self.defaultText = defaultText
    self.defaultDocuments = defaultDocuments
    self.defaultQuery = defaultQuery
    self.hasColumns = hasColumns
    self.isTraceOpen = isTraceOpen
  }

  public var body: some View {
    Described(iface: search.state.iface, failure: search.state.describeFailure) { iface in
      EmbeddingConsole(
        search: search, index: index, iface: iface, text: defaultText,
        added: defaultDocuments, query: defaultQuery, hasColumns: hasColumns
      )
      .id([ObjectIdentifier(search), ObjectIdentifier(index)])
      .theoremTrace(
        [index.traces, search.traces], isRecorded: iface.observability?.record == true,
        isOpen: isTraceOpen, hasRow: true)
    }
    .background(theme.colors.body)
    .theoremSurface(toolMedia: .all)
    .task(id: ObjectIdentifier(search)) { search.follow() }
  }
}

private struct EmbeddingConsole: View {
  let search: EmbeddingController
  let index: EmbeddingIndexController
  let iface: Client.EmbeddingInterface
  let hasColumns: Bool
  @State private var documents: EmbeddingDocumentsForm
  @State private var query: EmbeddingQueryForm
  /// The documents as they were embedded.
  @State private var indexed: [HeldDocument] = []
  /// The document that the space and the lists point at.
  @State private var pointed: Int?
  /// The documents by how alike they are to the query, once they are ranked.
  @State private var ranked: (by: Ranking, matches: [Client.EmbeddingMatch])?
  @Environment(\.theoremTheme) private var theme

  private struct Ranking: Equatable {
    let query: [Double]?
    let vectors: [[Double]]?
  }

  init(
    search: EmbeddingController, index: EmbeddingIndexController, iface: Client.EmbeddingInterface,
    text: String, added: [TheoremEmbedding.Document], query: String, hasColumns: Bool
  ) {
    self.search = search
    self.index = index
    self.iface = iface
    self.hasColumns = hasColumns
    _documents = State(
      wrappedValue: EmbeddingDocumentsForm(
        text: text, documents: added.map { ($0.input, $0.from) }, rules: iface.inputs))
    _query = State(wrappedValue: EmbeddingQueryForm(query, rules: iface.inputs))
  }

  var body: some View {
    ConsolePage(
      requestLabel: words(.embeddingDocuments), hasResponse: hasResponse, hasColumns: hasColumns,
      request: {
        EmbeddingDocumentsCard(
          form: documents, isRunning: isIndexing, onRun: embed, onStop: { index.cancel() })
      },
      response: {
        ResponseColumn(label: words(.embeddingResults), isCentered: isIndexing) {
          if isIndexing {
            ClockedLoading(label: progress, startedAt: index.state.startedAt)
          } else {
            results
          }
        }
      })
  }

  private var isIndexing: Bool { index.state.status == .indexing }
  private var hasResponse: Bool {
    isIndexing || index.state.result != nil || index.state.failure != nil
  }

  private var progress: String {
    guard let progress = index.state.progress else { return words(.embeddingIndexing) }
    return words(
      .embeddingIndexingProgress,
      [
        "done": .init(number: min(progress.done + 1, progress.total)),
        "total": .init(number: progress.total),
      ])
  }

  private func embed() {
    documents.settle()
    guard documents.isReady else { return }
    indexed = documents.documents
    pointed = nil
    let inputs = documents.inputs
    Task { await index.index(inputs, rules: iface.inputs) }
  }

  @ViewBuilder private var results: some View {
    let result = index.state.result
    let standing = standing
    let found = search.state.result
    let vector = standing == .otherModel ? nil : found?.embeddings.first?.values
    let ranking = Ranking(query: vector, vectors: result?.vectors)
    let current = ranked.flatMap { $0.by == ranking ? $0.matches : nil }
    IndexCard(
      index: index, documents: indexed, query: current == nil ? nil : vector,
      matches: current ?? [],
      pointed: $pointed
    )
    .task(id: ranking) { await rank(ranking) }
    if let result {
      ConsoleSection(isInset: false) {
        EmbeddingQueryCard(
          form: query, index: standing, isRunning: search.state.status == .embedding,
          onRun: { input in Task { await search.embed([input], .init(task: .query)) } },
          onStop: { search.cancel() })
        if standing != .otherModel, search.state.status != .idle || found != nil {
          EmbeddingMatches(
            index: result, search: search, documents: indexed, matches: current,
            pointed: $pointed
          )
          .padding(theme.space(4))
        }
      }
    }
  }

  /// Off the main thread, since a long index takes long to rank.
  private func rank(_ ranking: Ranking) async {
    guard let query = ranking.query, let vectors = ranking.vectors else {
      ranked = nil
      return
    }
    let matches = try? await Client.rankMatches(query, documents: vectors)
    if !Task.isCancelled { ranked = (ranking, matches ?? []) }
  }

  private var standing: IndexStanding {
    guard let result = index.state.result else { return .fresh }
    if let model = search.state.result?.model, model != result.model { return .otherModel }
    return result.inputs == documents.inputs ? .fresh : .stale
  }
}
