import SwiftUI
import TheoremWire

/// The transcript of a chat: it scrolls, keeps to the end while a reply streams, and loads earlier
/// messages near its top.
public struct TheoremChatTranscript: View {
  private let chat: ChatController
  private let slots: ChatTranscriptSlots
  private let look: ChatTranscriptLook
  @State private var calls = TranscriptCalls()

  public init(
    _ chat: ChatController, slots: ChatTranscriptSlots = ChatTranscriptSlots(),
    look: ChatTranscriptLook = ChatTranscriptLook()
  ) {
    self.chat = chat
    self.slots = slots
    self.look = look
  }

  public var body: some View {
    let state = chat.state
    ScrollingTranscript(
      rows: state.rows, earlier: state.earlier,
      kit: calls.kit(
        actions: actions, slots: slots, look: shownLook,
        agent: state.iface?.handle.map { words(.agentHandle, ["handle": .string($0)]) },
        blocks: slots.isEmpty ? [] : state.shownBlocks),
      loadEarlier: { Task { await chat.loadEarlier() } })
  }

  var actions: ChatTranscriptActions {
    var actions = ChatTranscriptActions()
    if chat.state.held == nil { actions.retry = { id in Task { await chat.retry(id) } } }
    actions.edit = { id in Task { await chat.edit(id) } }
    actions.resolveGate = { answer in Task { await chat.resolveGate(answer) } }
    return actions
  }

  /// The app's look, with what the profile decides: whether it shows tools' data, and pictures.
  var shownLook: ChatTranscriptLook {
    var look = look
    guard let iface = chat.state.iface else { return look }
    look.showToolData =
      look.showToolData && shared(true) { try Client.interfaceShowsToolData(iface) }
    look.labels = look.labels ?? iface.lines
    if case .image(let profile) = iface {
      look.showsLargePictures = look.showsLargePictures ?? true
      look.imageAspectRatio =
        look.imageAspectRatio
        ?? shared(nil) { try Client.parseAspectRatio(profile.image.aspectRatio) }
    }
    return look
  }
}

/// Where the list stands in its window.
struct ScrollPlace: Equatable {
  /// How far the list is scrolled.
  var top: CGFloat = 0
  var height: CGFloat = 0
  var window: CGFloat = 0
  var toEnd: CGFloat { height - top - window }
}

/// Whether the list keeps to its end.
@MainActor struct EndFollower {
  private(set) var isFollowing = true
  private var last = (top: CGFloat(0), height: CGFloat(0), window: CGFloat(0))
  /// Nearer to the end than this counts as at the end.
  static let near: CGFloat = 40

  /// Takes a new place, and says whether to go to the end.
  mutating func move(top: CGFloat, height: CGFloat, window: CGFloat) -> Bool {
    let toEnd = height - top - window
    let wentUp = top < last.top - 2
    let shrank = height < last.height - 0.5 || window > last.window + 0.5
    let grew = height > last.height + 0.5 || window < last.window - 0.5
    last = (top, height, window)
    if toEnd <= Self.near {
      isFollowing = true
    } else if wentUp, !shrank {
      isFollowing = false
    }
    return isFollowing && grew && toEnd > 0.5
  }

  mutating func goToEnd() { isFollowing = true }
}

/// When to ask for the page before the first row.
struct EarlierPager {
  /// The first row that a page was already asked for.
  private var asked: String?
  /// Older messages load once the first is this near to the top, in heights of the window.
  static let reach: CGFloat = 1
  var isWaiting: Bool { asked != nil }

  /// Whether to load now. A page that brings no rows leaves the first one in reach, and asking again
  /// at once would never end, so it waits until the person scrolls away and back. A page that failed
  /// waits until the person asks for it.
  mutating func shouldLoad(
    before first: String?, top: CGFloat, window: CGFloat, earlier: Client.ChatEarlier
  ) -> Bool {
    // why: The line for earlier messages comes in at a guessed height, which for a moment moves the
    // list down by more than itself. Only a whole window further is the person's own scroll.
    if top >= window * (Self.reach + 1) { asked = nil }
    guard top < window * Self.reach, earlier == .more, let first, asked != first else {
      return false
    }
    asked = first
    return true
  }
}

/// What the list knows of its scrolling. A plain class, so that a scroll draws nothing again.
@MainActor final class ScrollTrack {
  var follower = EndFollower()
  var pager = EarlierPager()
  var place = ScrollPlace()
  var isChecking = false
  /// The first row and the earlier messages of now, for a check that began before they changed.
  private(set) var top: (first: String?, earlier: Client.ChatEarlier) = (nil, .none_)
  let rows = RowPlaces()
  private(set) var hold: RowHold?
  private var isPuttingBack = false
  private var holding: Task<Void, Never>?
  private var looking: Task<Void, Never>?
  /// Reads where the list lies now. Nil where it is not on screen.
  var look: () -> ScrollPlace? = { nil }
  var scroll: (_ key: String, _ anchor: UnitPoint) -> Void = { _, _ in }
  var redraw: () -> Void = {}
  /// Whether the person moves the list. Nil until the system says.
  /// Whether the person moved the list since it last went to its end.
  var isPlacedByHand = false
  var isMoving: Bool? { didSet { if isMoving != false { hold = nil } } }

  init() { rows.onChange = { [weak self] in self?.putBack() } }

  /// Takes what is at the top now. Where that changes, the row that the person reads is held.
  func take(first: String?, earlier: Client.ChatEarlier) {
    guard top != (first, earlier) else { return }
    top = (first, earlier)
    // why: A scroll sent to a list in motion would stop it, and in motion no one sees it slip.
    let canHold = isMoving == false && !follower.isFollowing
    hold = canHold ? rows.hold(top: place.top, window: place.window) : nil
    holding?.cancel()
    guard hold != nil else { return }
    // why: A second in short waits, not by the clock. The list settles on the main thread, and one
    // that is busy for longer than that would leave the row where it slipped to.
    holding = Task { [weak self] in
      for _ in 0..<20 {
        try? await Task.sleep(for: .milliseconds(50))
        if Task.isCancelled { return }
        await self?.putBackAtRest()
      }
      if !Task.isCancelled { self?.letGo() }
    }
  }

  /// Looks once more where the list lies after it told its place. Gives a place it did not tell.
  func lookAgain(
    _ move: @escaping @MainActor (ScrollPlace) -> Void, toEnd: @escaping @MainActor () -> Void
  ) {
    looking?.cancel()
    // why: The SwiftUI of macOS 15 can leave out the last report of a scroll. A row held by the
    // report before it would be put back some points from where the person reads it.
    looking = Task { [weak self] in
      try? await Task.sleep(for: .milliseconds(50))
      guard !Task.isCancelled, let self, let found = self.look() else { return }
      guard found == self.place else { return move(found) }
      // why: A list that comes in as it goes to its end can stop some points short of it.
      if self.follower.isFollowing, self.isMoving == false, !self.isPlacedByHand,
        found.toEnd > 0.5
      {
        toEnd()
      }
    }
  }

  func letGo() { hold = nil }

  func goToEnd() {
    letGo()
    follower.goToEnd()
  }

  /// Puts the held row back where it was. The SwiftUI of iOS 18 and macOS 15 keeps a row's place
  /// only roughly as rows come above it.
  func putBack() {
    guard hold != nil, !isPuttingBack else { return }
    isPuttingBack = true
    // why: The list and its rows tell their places one by one, and only all of them agree.
    Task {
      isPuttingBack = false
      guard let key = hold?.key,
        let anchor = hold?.anchor(for: rows.places[key], top: place.top, window: place.window)
      else { return }
      await go(to: key, anchor)
    }
  }

  /// Puts back a row that no longer moves, so that no change of place calls `putBack`.
  private func putBackAtRest() async {
    guard !isPuttingBack, let key = hold?.key,
      let anchor = hold?.anchorAtRest(
        for: rows.places[key], top: place.top, window: place.window)
    else { return }
    await go(to: key, anchor)
  }

  private func go(to key: String, _ anchor: UnitPoint) async {
    scroll(key, anchor)
    // why: The next time the list is drawn it goes to that place once more. If the person's own
    // scroll were what draws it, that scroll would be undone.
    await Task.yield()
    redraw()
  }
}

/// What the end of a transcript has to tell a person who cannot see it change.
struct TranscriptNews: Equatable {
  private(set) var key: String?
  /// A reply that still grows is heard once, when it is whole.
  private(set) var isWriting = false
  private(set) var words = ""

  @MainActor init(_ rows: [Client.ChatRow]) {
    guard let last = rows.last else { return }
    key = last.key
    switch last {
    case .assistant(let row):
      isWriting = row.streaming
      if !isWriting { words = Self.joined([row.copyText, Self.words(of: row.notice)]) }
    case .user(let row):
      let notSent = row.notSent.map {
        Self.joined([TheoremUI.words(.transcriptNotSent), $0.reason])
      }
      words = Self.joined([notSent, Self.words(of: row.notice)])
    case .divider(let row): words = row.label
    case .unknown: break
    }
  }

  /// What to say, or nil when nothing new is there. Another conversation is not news.
  func said(after old: TranscriptNews, in rows: [Client.ChatRow]) -> String? {
    guard !isWriting, !words.isEmpty, words != old.words || key != old.key else { return nil }
    let goesOn = old.isWriting || rows.contains { $0.key == old.key }
    return old.key != nil && goesOn ? words : nil
  }

  @MainActor private static func words(of notice: Client.TurnNotice?) -> String? {
    notice.map {
      $0.kind == .failed ? joined([TheoremUI.words(.transcriptFailed), $0.text]) : $0.text
    }
  }

  private static func joined(_ parts: [String?]) -> String {
    parts.compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }.joined(separator: ", ")
  }
}

/// A transcript in a scroll view of its own.
struct ScrollingTranscript: View {
  let rows: [Client.ChatRow]
  let earlier: Client.ChatEarlier
  let kit: TranscriptKit
  let loadEarlier: @MainActor () -> Void
  @State var track = ScrollTrack()
  @State private var isAway = false
  /// A message came at the end while the person read further up.
  @State private var hasNew = false
  @State private var held: String?
  /// How often the list put a row back. A change draws the list again.
  @State private var putBacks = 0
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion
  @Environment(\.drawsStill) private var isStill
  nonisolated private static let end = "end of transcript"
  nonisolated private static let space = "transcript window"

  var body: some View {
    let _ = track.take(first: rows.first?.key, earlier: earlier)
    let _ = kit.calls.loadEarlier = loadEarlier
    let _ = putBacks
    if isStill {
      content(isLazy: false)
    } else {
      GeometryReader { window in
        ScrollViewReader { reader in
          ScrollView {
            VStack(spacing: 0) {
              content(isLazy: true)
                .frame(minHeight: window.size.height, alignment: .top)
                .coordinateSpace(name: RowPlaces.space)
                .background {
                  GeometryReader { list in
                    Color.clear.onAppear {
                      track.look = {
                        let place = Self.place(of: list, window: window.size.height)
                        return place.height > 0 ? place : nil
                      }
                    }
                  }
                }
                .onGeometryChange(for: ScrollPlace.self) { [height = window.size.height] list in
                  Self.place(of: list, window: height)
                } action: { place in
                  move(to: place, reader)
                }
              Color.clear.frame(height: 0).id(Self.end)
            }
          }
          .scrollPosition(id: place, anchor: .top)
          .modifier(OpensAtEnd())
          .onScrollMotion { isMoving, isByHand in
            track.isMoving = isMoving
            if isByHand { track.isPlacedByHand = true }
          }
          .onAppear {
            track.scroll = { reader.scrollTo($0, anchor: $1) }
            track.redraw = { putBacks += 1 }
          }
          .onDisappear { track.letGo() }
          .coordinateSpace(name: Self.space)
          .onChange(of: earlier) {
            checkTop()
            sayFailure()
          }
          .onChange(of: TranscriptNews(rows)) { old, new in
            guard let said = new.said(after: old, in: rows) else { return }
            AccessibilityNotification.Announcement(said).post()
          }
          .onChange(of: rows.last?.key) { if isAway { hasNew = true } }
          .onChange(of: isAway) { if !isAway { hasNew = false } }
          .overlay(alignment: .bottom) {
            if isAway { jump(reader) }
          }
        }
      }
    }
  }

  nonisolated private static func place(of list: GeometryProxy, window: CGFloat) -> ScrollPlace {
    let frame = list.frame(in: .named(space))
    return ScrollPlace(top: -frame.minY, height: frame.height, window: window)
  }

  /// The row that keeps its place as rows come above it. None at the end, where the end is kept.
  private var place: Binding<String?> {
    Binding(
      get: { isAway ? held : nil },
      set: { key in
        // why: The line for earlier messages goes as its page lands, so a list that held it would
        // lose its place.
        if let key, !EarlierLine.holds(key) { held = key }
      })
  }

  private func content(isLazy: Bool) -> some View {
    TranscriptRows(
      rows: rows, kit: kit, isLazy: isLazy, earlier: EarlierLine(earlier),
      places: isLazy ? track.rows : nil
    )
    .equatable()
    .padding(.top, theme.space(8))
    .padding(.bottom, kit.look.roomAtEnd ?? theme.space(4))
    .inReadingColumn()
    .padding(.horizontal, theme.space(4))
  }

  // why: The line can be above what is on screen, and one drawn again would say it again.
  private func sayFailure() {
    guard earlier == .failed, kit.slots.earlierFailed == nil else { return }
    AccessibilityNotification.Announcement(words(.transcriptEarlierFailed)).post()
  }

  private func checkTop() {
    guard !track.isChecking else { return }
    track.isChecking = true
    Task {
      // why: A page that lands first grows the list and then moves it. Between the two, the first
      // row seems to be in reach.
      try? await Task.sleep(for: .milliseconds(50))
      track.isChecking = false
      loadIfNear()
    }
  }

  private func loadIfNear() {
    guard track.place.window > 0 else { return }
    if track.pager.shouldLoad(
      before: track.top.first, top: track.place.top, window: track.place.window,
      earlier: track.top.earlier)
    {
      loadEarlier()
    }
  }

  private func move(to place: ScrollPlace, _ reader: ScrollViewProxy) {
    track.place = place
    kit.slots.onScroll?(place.top)
    track.lookAgain {
      move(to: $0, reader)
    } toEnd: {
      reader.scrollTo(Self.end, anchor: .bottom)
    }
    track.putBack()
    if place.top < place.window * EarlierPager.reach || track.pager.isWaiting { checkTop() }
    if track.follower.move(top: place.top, height: place.height, window: place.window) {
      track.isPlacedByHand = false
      reader.scrollTo(Self.end, anchor: .bottom)
    }
    let away = !track.follower.isFollowing
    if away != isAway {
      withAnimation(theme.motion.ease(theme.motion.fast, reduced: reducesMotion)) { isAway = away }
    }
  }

  private func jump(_ reader: ScrollViewProxy) -> some View {
    let label = words(
      hasNew ? .astryxChatLayoutNewMessages : .astryxChatLayoutScrollButtonScrollToBottom)
    return Button {
      track.goToEnd()
      withAnimation(theme.motion.ease(theme.motion.fast, reduced: reducesMotion)) { isAway = false }
      withAnimation(reducesMotion ? nil : .easeOut(duration: 0.41)) {
        reader.scrollTo(Self.end, anchor: .bottom)
      } completion: {
        // why: Rows are measured as they come into view, so the end can lie further than it seemed.
        if track.follower.isFollowing { reader.scrollTo(Self.end, anchor: .bottom) }
      }
    } label: {
      HStack(spacing: theme.space(1)) {
        IconView(.chevronDown, size: 20)
        if hasNew { Text(verbatim: label).typeStyle(theme.type.label) }
      }
      .foregroundStyle(theme.colors.text)
      .padding(.leading, hasNew ? theme.space(2) : 0)
      .padding(.trailing, hasNew ? theme.space(3) : 0)
    }
    .buttonStyle(IconButtonStyle())
    .accessibilityLabel(label)
    .help(label)
    .background {
      if let ground = kit.slots.endButtonGround {
        ground().clipShape(.capsule(style: .circular)).themeShadow(theme.shadows.medium)
      } else {
        Capsule(style: .circular).fill(theme.colors.popover).themeShadow(theme.shadows.medium)
      }
    }
    .padding(.bottom, theme.space(3) + kit.look.endButtonLift)
    .transition(.opacity)
  }
}

/// Opens the list at its end. Before iOS 18 the first place that the list reports moves it there.
private struct OpensAtEnd: ViewModifier {
  func body(content: Content) -> some View {
    // why: Without `for:` the anchor also holds the end while the person reads further up.
    if #available(iOS 18, macOS 15, *) {
      content.defaultScrollAnchor(.bottom, for: .initialOffset)
    } else {
      content
    }
  }
}

struct LoadingEarlier: View {
  let slot: (@MainActor () -> AnyView)?
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let slot {
      slot()
    } else {
      HStack(spacing: theme.space(2)) {
        ProgressView().controlSize(.small).accessibilityHidden(true)
        Text(verbatim: words(.transcriptLoadingEarlier)).typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, theme.space(2))
      .accessibilityElement(children: .combine)
    }
  }
}

/// The line at the top when earlier messages did not load, with a way to ask for them again.
struct EarlierFailed: View {
  let slot: (@MainActor (ChatEarlierFailure) -> AnyView)?
  let retry: @MainActor @Sendable () -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let slot {
      slot(ChatEarlierFailure(retry: retry))
    } else {
      // why: Large text leaves no room for both on one line.
      ViewThatFits(in: .horizontal) {
        HStack(spacing: theme.space(2)) { line }
        VStack(spacing: theme.space(1)) { line }
      }
      .typeStyle(theme.type.supporting)
      .frame(maxWidth: .infinity)
      .padding(.vertical, theme.space(2))
    }
  }

  @ViewBuilder private var line: some View {
    Text(verbatim: words(.transcriptEarlierFailed)).foregroundStyle(theme.colors.textSecondary)
      .multilineTextAlignment(.center)
    TranscriptLink(.transcriptLoadEarlierAgain, action: retry)
  }
}
