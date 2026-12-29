import Observation
import SwiftUI
import Theorem
import TheoremWire

/// What an open trace shows, read by the shared core away from the main thread.
///
/// What is picked is held by its id, so it stays when new records come. The last reading stays on
/// screen until the next one is ready.
@MainActor @Observable final class TraceModel {
  /// One filter of the search, with what its editor started from.
  struct Filter: Identifiable, Equatable {
    let id: UUID
    let field: Client.TraceSearchField
    let filter: Client.TraceFilter
  }

  private struct Due: OptionSet {
    let rawValue: Int
    static let turns = Due(rawValue: 1)
    static let span = Due(rawValue: 2)
    static let matches = Due(rawValue: 4)
    static let all: Due = [.turns, .span, .matches]
  }

  private(set) var reading: Client.TraceReading?
  /// Counts the readings, so that what is made from one is made once.
  private(set) var version = 0
  /// Whether the records have been read once. Until then nothing is known of them.
  private(set) var isRead = false
  private(set) var span: Client.TraceSpanReading?
  private(set) var openId: String?
  /// The spans that the filters let through, or nil without a filter.
  private(set) var matches: Set<String>?
  private(set) var filters: [Filter] = []
  private(set) var records: [Wire.TraceRecord] = []
  private var pickedId: String?

  @ObservationIgnored private var due: Due = []
  @ObservationIgnored private var work: Task<Void, Never>?

  /// The open turn, or nil for the whole conversation. A trace of one turn opens it.
  var turn: Client.TraceTurnReading? {
    guard let reading else { return nil }
    return pickedId == nil && reading.turns.count > 1 ? nil : reading.open
  }

  /// The place of the open turn among the turns.
  var index: Int? {
    turn.flatMap { turn in reading?.turns.firstIndex { $0.id == turn.id } }
  }

  /// The open step, once it has been read.
  var openSpan: Client.TraceSpanReading? { openId == nil ? nil : span }

  var isEmpty: Bool { isRead && reading?.turns.isEmpty != false }

  func show(_ records: [Wire.TraceRecord]) {
    self.records = records
    if records.isEmpty {
      reading = nil
      isRead = true
      return
    }
    ask(.all)
  }

  /// Opens a turn, or the whole conversation. The step that was open closes.
  func pick(_ id: String?) {
    pickedId = id
    close()
    matches = nil
    if id == nil {
      filters = []
    } else {
      ask(filters.isEmpty ? .turns : [.turns, .matches])
    }
  }

  func open(_ id: String) {
    hold()
    openId = id
    ask(.span)
  }

  func close() {
    openId = nil
    span = nil
  }

  func put(_ field: Client.TraceSearchField, _ filter: Client.TraceFilter, at id: UUID? = nil) {
    hold()
    let made = Filter(id: id ?? UUID(), field: field, filter: filter)
    if let at = filters.firstIndex(where: { $0.id == made.id }) {
      filters[at] = made
    } else {
      filters.append(made)
    }
    ask(.matches)
  }

  func remove(_ id: UUID) {
    filters.removeAll { $0.id == id }
    ask(.matches)
  }

  func removeFilters() {
    filters = []
    ask(.matches)
  }

  /// Waits until all that was asked for has been read.
  func settled() async {
    while let work { await work.value }
  }

  // why: A lone turn opens by itself. Once the person has opened a step in it or searched it, a
  // second turn that arrives must not take it away.
  private func hold() {
    if pickedId == nil { pickedId = turn?.id }
  }

  private func ask(_ what: Due) {
    due.formUnion(what)
    guard work == nil else { return }
    work = Task { [weak self] in
      while let self, !self.due.isEmpty { await self.read() }
      self?.work = nil
    }
  }

  /// Reads what is due. What was asked for meanwhile is read in the next round.
  private func read() async {
    let now = due
    due = []
    do {
      if now.contains(.turns), !records.isEmpty {
        let picked = pickedId
        let made = try await Client.traceReading(records, turnId: picked)
        if picked == pickedId || pickedId == nil, !records.isEmpty {
          reading = made
          version += 1
          isRead = true
        }
      }
      if now.contains(.span), let id = openId {
        let made = try await Client.traceSpanReading(records, id: id)
        if id == openId {
          span = made
          if made == nil { openId = nil }
        }
      }
      if now.contains(.matches) {
        let asked = filters
        guard let turn, !asked.isEmpty else {
          if filters.isEmpty { matches = nil }
          return
        }
        let made = try await Client.traceMatches(
          records, turnId: turn.id, filters: asked.map(\.filter))
        if asked == filters { matches = made.map(Set.init) }
      }
    } catch {
      assertionFailure("The shared core failed: \(error)")
      isRead = true
    }
  }
}

/// Tells one list of records from another by what grows in it.
struct TraceStamp: Hashable {
  private let parts: [Part]

  private struct Part: Hashable {
    let first: String?
    let spans: Int
  }

  init(_ records: [Wire.TraceRecord]) {
    parts = records.map {
      Part(first: $0.spans.first.map { "\($0.traceId):\($0.spanId)" }, spans: $0.spans.count)
    }
  }
}
