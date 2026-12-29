import SwiftUI
import TheoremWire

/// The rows of a transcript, one under the other. The view around it scrolls.
///
/// A chat's rows are `ChatController.state.rows`, and a call's are `LiveCallState.rows`.
/// ``TheoremChatTranscript`` also scrolls, and loads earlier messages.
public struct ChatTranscript: View {
  private let rows: [Client.ChatRow]
  private let actions: ChatTranscriptActions
  private let slots: ChatTranscriptSlots
  private let look: ChatTranscriptLook
  private let agent: String?
  private let blocks: [Wire.TranscriptBlock]
  @State private var calls = TranscriptCalls()
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - agent: the agent's name on its approval cards.
  ///   - blocks: the blocks that the rows are made of, such as `ChatState.shownBlocks`, for slots
  ///     that take a message's blocks. Left out, a slot gets the blocks that the message shows.
  public init(
    _ rows: [Client.ChatRow], actions: ChatTranscriptActions = ChatTranscriptActions(),
    slots: ChatTranscriptSlots = ChatTranscriptSlots(),
    look: ChatTranscriptLook = ChatTranscriptLook(), agent: String? = nil,
    blocks: [Wire.TranscriptBlock] = []
  ) {
    self.rows = rows
    self.actions = actions
    self.slots = slots
    self.look = look
    self.agent = agent
    self.blocks = blocks
  }

  public var body: some View {
    TranscriptRows(
      rows: rows,
      kit: calls.kit(actions: actions, slots: slots, look: look, agent: agent, blocks: blocks)
    )
    .equatable()
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

extension TranscriptCalls {
  /// What the rows read, with the actions and blocks of now.
  func kit(
    actions: ChatTranscriptActions, slots: ChatTranscriptSlots, look: ChatTranscriptLook,
    agent: String?, blocks: [Wire.TranscriptBlock]
  ) -> TranscriptKit {
    self.actions = actions
    if !slots.isEmpty { use(blocks) }
    return TranscriptKit(
      slots: slots, look: look, agent: agent, canRetry: actions.retry != nil,
      canEdit: actions.edit != nil, canAnswer: actions.resolveGate != nil, calls: self)
  }
}

/// All rows, drawn as they come into view where a lazy stack holds them.
struct TranscriptRows: View, Equatable {
  let rows: [Client.ChatRow]
  let kit: TranscriptKit
  var isLazy = false
  /// What the first line says of the messages before `rows`, while they load or once they did not.
  var earlier: EarlierLine?
  /// Learns where each row lies, for a list that holds one in its place.
  var places: RowPlaces?
  @Environment(\.theoremTheme) private var theme

  nonisolated static func == (one: Self, other: Self) -> Bool {
    one.isLazy == other.isLazy && one.earlier == other.earlier
      && one.kit == other.kit && one.rows == other.rows
  }

  var body: some View {
    if isLazy {
      LazyVStack(alignment: .leading, spacing: theme.space(4)) { list }.scrollTargetLayout()
    } else {
      VStack(alignment: .leading, spacing: theme.space(4)) { list }
    }
  }

  private var list: some View {
    ForEach(entries) {
      TranscriptEntryView(entry: $0, kit: kit).equatable().placed($0.id, in: places)
    }
  }

  // why: As one of the rows, the line comes and goes without moving what is on screen. Beside the
  // rows, a page that lands as the line goes would send the list to its first row.
  private var entries: [TranscriptEntry] {
    (earlier.map { [.earlier($0)] } ?? []) + rows.map(TranscriptEntry.row)
  }
}

/// The line at the top of a transcript about the messages before its first row.
enum EarlierLine: String, CaseIterable {
  case loading = "loading earlier"
  case failed = "earlier failed"

  init?(_ earlier: Client.ChatEarlier) {
    switch earlier {
    case .loading: self = .loading
    case .failed: self = .failed
    case .none_, .more, .unknown: return nil
    }
  }

  static func holds(_ key: String) -> Bool { EarlierLine(rawValue: key) != nil }
}

/// A row of the list, or the line for earlier messages.
private enum TranscriptEntry: Identifiable, Equatable {
  case row(Client.ChatRow)
  case earlier(EarlierLine)

  var id: String {
    switch self {
    case .row(let row): row.placeKey
    case .earlier(let line): line.rawValue
    }
  }
}

// why: One view for each entry. A choice made in the ForEach has the list visit every row.
private struct TranscriptEntryView: View, Equatable {
  let entry: TranscriptEntry
  let kit: TranscriptKit

  nonisolated static func == (one: Self, other: Self) -> Bool {
    one.kit == other.kit && one.entry == other.entry
  }

  var body: some View {
    switch entry {
    case .row(let row): TranscriptRow(row: row, kit: kit)
    case .earlier(.loading): LoadingEarlier(slot: kit.slots.loadingEarlier)
    case .earlier(.failed):
      EarlierFailed(slot: kit.slots.earlierFailed) { [calls = kit.calls] in calls.loadEarlier() }
    }
  }
}

extension Client.ChatRow {
  /// What tells the row apart in the list.
  var placeKey: String { key ?? "" }
}

private struct TranscriptRow: View {
  let row: Client.ChatRow
  let kit: TranscriptKit

  var body: some View {
    Group {
      switch row {
      case .divider(let divider): DividerRow(label: divider.label)
      case .user(let message): UserRow(row: message)
      case .assistant(let reply): ReplyRow(row: reply)
      case .unknown: EmptyView()
      }
    }
    .environment(\.transcript, kit)
  }
}

private struct DividerRow: View {
  let label: String
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: theme.space(2)) {
      line
      Text(verbatim: label).typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
        .layoutPriority(1)
      line
    }
    .padding(.vertical, theme.space(1))
    .accessibilityElement(children: .combine)
  }

  private var line: some View {
    Rectangle().fill(theme.colors.border).frame(minWidth: 16, maxHeight: 1)
      .accessibilityHidden(true)
  }
}
