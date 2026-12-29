import SwiftUI
import Theorem
import TheoremWire

/// The options in the person's order, then those they have not ranked.
///
/// A press ranks one. A drag moves one, and across the line it ranks one or lets it go.
struct RankingField: View {
  let question: Wire.QuestionRanking
  let field: AskField
  @State private var over: String?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    let ranked = ranked
    let rest = question.options.map(\.id).filter { !ranked.contains($0) }
    VStack(spacing: theme.space(1)) {
      ForEach(ranked, id: \.self) { id in
        row(id, place: ranked.firstIndex(of: id), of: ranked.count)
      }
      if !ranked.isEmpty, !rest.isEmpty {
        AskNote(text: words(.askNotRanked))
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, theme.space(2))
          .padding(.vertical, theme.space(1))
          .contentShape(Rectangle())
          .whenLive { note in
            note.dropDestination(for: String.self) { ids, _ in place(ids, before: nil) }
          }
      }
      ForEach(rest, id: \.self) { id in row(id, place: nil, of: ranked.count) }
    }
  }

  private var ranked: [String] {
    guard case .ranking(let answer) = field.answer else { return [] }
    return answer.value ?? []
  }

  private func row(_ id: String, place: Int?, of count: Int) -> some View {
    let option = question.options.first { $0.id == id }
    let label = option?.label ?? id
    return RankRow(
      label: label, detail: option?.description, place: place, isOver: over == id
    ) {
      if place == nil { rank(ranked + [id]) } else { rank(ranked.filter { $0 != id }) }
    }
    .whenLive { row in
      row.draggable(id) { Text(verbatim: label).padding(theme.space(2)) }
        .dropDestination(for: String.self) { ids, _ in
          place == nil ? release(ids) : self.place(ids, before: id)
        } isTargeted: {
          over = $0 ? id : over == id ? nil : over
        }
    }
    .accessibilityActions {
      if let place, place > 0 {
        Button(words(.astryxListReorderMoveUp)) { move(place, to: place - 1) }
      }
      if let place, place < count - 1 {
        Button(words(.astryxListReorderMoveDown)) { move(place, to: place + 1) }
      }
    }
  }

  /// Puts the option in the row it was dropped on, and that row moves out of its way.
  private func place(_ ids: [String], before target: String?) -> Bool {
    guard let id = known(ids), id != target else { return false }
    let ranked = ranked
    let from = ranked.firstIndex(of: id)
    let to = target.flatMap(ranked.firstIndex) ?? ranked.count
    var next = ranked.filter { $0 != id }
    next.insert(id, at: min(to, next.count))
    guard from != to else { return false }
    rank(next)
    return true
  }

  private func release(_ ids: [String]) -> Bool {
    guard let id = known(ids), ranked.contains(id) else { return false }
    rank(ranked.filter { $0 != id })
    return true
  }

  /// Text can be dragged here from anywhere.
  private func known(_ ids: [String]) -> String? {
    ids.first { id in question.options.contains { $0.id == id } }
  }

  private func move(_ from: Int, to: Int) {
    var next = ranked
    next.swapAt(from, to)
    rank(next)
  }

  private func rank(_ value: [String]) {
    withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) {
      field.give(
        value.isEmpty
          ? nil : .ranking(.init(questionId: question.id, mode: .answered, value: value)))
    }
  }
}

private struct RankRow: View {
  let label: String
  let detail: String?
  let place: Int?
  let isOver: Bool
  let action: () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let place {
      HStack(spacing: theme.space(2)) {
        PlaceMark(place: place + 1, isFilled: false)
        OptionWords(label: label, detail: detail)
        IconButton(.remove, label: words(.askRemove), size: 12, action: action)
      }
      .modifier(RowSurface(fill: isOver ? .picked : .filled))
    } else {
      Button(action: action) {
        OptionWords(label: label, detail: detail)
          .frame(minHeight: 24)
          .modifier(RowSurface(fill: isOver ? .picked : .open))
      }
      .buttonStyle(PressableRowStyle())
    }
  }
}
