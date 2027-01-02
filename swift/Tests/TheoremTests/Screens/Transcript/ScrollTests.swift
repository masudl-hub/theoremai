import AppKit
import Observation
import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor @Observable private final class Book {
  var rows: [Client.ChatRow]
  var earlier = Client.ChatEarlier.none_
  var loads = 0
  var onLoad: () -> Void = {}
  @ObservationIgnored let track = ScrollTrack()
  @ObservationIgnored var slots = ChatTranscriptSlots()
  @ObservationIgnored var look = ChatTranscriptLook()
  init(_ rows: [Client.ChatRow]) { self.rows = rows }
}

private struct BookView: View {
  let book: Book
  @State private var calls = TranscriptCalls()
  var body: some View {
    ScrollingTranscript(
      rows: book.rows, earlier: book.earlier,
      kit: calls.kit(
        actions: ChatTranscriptActions(), slots: book.slots, look: book.look,
        agent: nil, blocks: []),
      loadEarlier: {
        book.loads += 1
        book.onLoad()
      },
      track: book.track)
  }
}

@MainActor private func said(_ numbers: Range<Int>) -> [Client.ChatRow] {
  numbers.map { number in
    let words = String(repeating: "Leaf \(number) turns yellow. ", count: 1 + abs(number * 7) % 9)
    return number.isMultiple(of: 2)
      ? Rows.asked("Question \(number)", key: "q\(number)")
      : Rows.replied(words + "\n\n- one\n- **two**", key: "r\(number)")
  }
}

@MainActor @Suite(.serialized) struct ScrollTests {
  private func scroller(_ stage: Stage) throws -> NSScrollView {
    func find(_ view: NSView) -> NSScrollView? {
      if let found = view as? NSScrollView, found.frame.height > 300 { return found }
      return view.subviews.lazy.compactMap(find).first
    }
    return try #require(find(stage.host))
  }

  private func toEnd(_ view: NSScrollView) -> CGFloat {
    (view.documentView?.frame.height ?? 0) - view.contentView.bounds.maxY
  }

  /// Scrolls in steps, as the keys and the scroll bar do.
  private func scroll(_ view: NSScrollView, to top: CGFloat, _ stage: Stage) {
    while abs(view.contentView.bounds.minY - top) >= 1 {
      let left = view.contentView.bounds.minY - top
      step(view, by: max(-300, min(300, left)))
      stage.settle(0.02)
      if abs(view.contentView.bounds.minY - top) >= abs(left) { break }
    }
    stage.settle(0.1)
  }

  private func step(_ view: NSScrollView, by delta: CGFloat) {
    NotificationCenter.default.post(
      name: NSScrollView.willStartLiveScrollNotification, object: view)
    view.contentView.scroll(to: CGPoint(x: 0, y: view.contentView.bounds.minY - delta))
    view.reflectScrolledClipView(view.contentView)
    NotificationCenter.default.post(name: NSScrollView.didLiveScrollNotification, object: view)
    NotificationCenter.default.post(name: NSScrollView.didEndLiveScrollNotification, object: view)
  }

  /// Lets tasks run too, which a view starts when what it draws changes.
  private func rest(_ stage: Stage, _ seconds: Double, turns least: Int = 12) async {
    let end = Date().addingTimeInterval(seconds)
    var turns = 0
    // why: Other suites share the main thread, so time alone does not say that the tasks ran.
    while Date() < end || turns < least {
      try? await Task.sleep(for: .milliseconds(5))
      stage.settle(0.01)
      turns += 1
    }
  }

  /// Where the list and each question in it lie. The questions tell a list that stands wrong from a
  /// row that changed its height.
  ///
  /// `track` is what the list itself takes to be so, and the row that it holds.
  private func lie(_ view: NSScrollView, _ stage: Stage, _ track: ScrollTrack) -> String {
    let rows = stage.elements.compactMap { element -> String? in
      guard element.label.contains("Question"),
        let frame = element.node.value(forKey: "accessibilityFrame") as? NSValue
      else { return nil }
      return "\(element.label) \(frame.rectValue.maxY)"
    }
    let height = view.documentView?.frame.height ?? 0
    let hold = track.hold
    let held = hold.map { "\($0), lies at \(track.rows.places[$0.key]?.top ?? .nan)" }
    return "scrolled \(view.contentView.bounds.minY) of \(height): "
      + rows.joined(separator: ", ")
      + "\n  the list has \(track.place), moving \(String(describing: track.isMoving)), "
      + "holds \(held ?? "no row")"
  }

  /// Rests as `rest` does, for longer while the list has yet to settle, and says when the list came
  /// to each place it had.
  private func follow(
    _ view: NSScrollView, _ stage: Stage, _ track: ScrollTrack, _ seconds: Double,
    until isSettled: () -> Bool
  ) async -> String {
    let began = Date()
    var (path, last, turns) = ([String](), "", 0)
    // why: The list puts a row back for twenty short waits, and each look lets one of them end.
    while Date() < began.addingTimeInterval(seconds) || turns < 12 || (!isSettled() && turns < 60) {
      await rest(stage, 0.01, turns: 1)
      turns += 1
      let now = lie(view, stage, track)
      guard now != last else { continue }
      last = now
      path.append("at \(Int(Date().timeIntervalSince(began) * 1_000)) ms, \(now)")
    }
    return path.joined(separator: "\n") + "\nafter \(turns) looks, "
      + "\(Int(Date().timeIntervalSince(began) * 1_000)) ms"
  }

  private func reaches(_ stage: Stage, _ isTrue: () -> Bool) async -> Bool {
    let end = Date().addingTimeInterval(20)
    while !isTrue(), Date() < end { await rest(stage, 0.02) }
    return isTrue()
  }

  private func top(_ stage: Stage, _ label: String) -> CGFloat? {
    guard let node = stage.elements.first(where: { $0.label.contains(label) })?.node,
      let frame = node.value(forKey: "accessibilityFrame") as? NSValue
    else { return nil }
    return frame.rectValue.maxY
  }

  @Test func itOpensAtTheEndAndKeepsToItWhileAReplyGrows() throws {
    let book = Book(said(0..<60))
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    stage.settle(0.3)
    let view = try scroller(stage)
    #expect(abs(toEnd(view)) < 2)
    #expect(view.contentView.bounds.minY > 700)
    for count in 1...12 {
      let text = String(repeating: "More words come in. ", count: count * 12)
      book.rows = said(0..<60) + [Rows.replied(text, key: "new", streaming: true)]
      stage.settle(0.06)
    }
    stage.settle(0.2)
    #expect(abs(toEnd(view)) < 2, "\(toEnd(view)) from the end")
  }

  @Test func itStaysWhereThePersonScrollsAndHasAWayBack() throws {
    let book = Book(said(0..<60))
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    stage.settle(0.3)
    let view = try scroller(stage)
    let jump = words(.astryxChatLayoutScrollButtonScrollToBottom)
    #expect(stage.element(jump) == nil)
    scroll(view, to: view.contentView.bounds.minY - 900, stage)
    stage.settle(0.3)
    let before = view.contentView.bounds.minY
    for count in 1...6 {
      let text = String(repeating: "More words come in. ", count: count * 12)
      book.rows = said(0..<60) + [Rows.replied(text, key: "new", streaming: true)]
      stage.settle(0.06)
    }
    #expect(abs(view.contentView.bounds.minY - before) < 2)
    #expect(stage.press(words(.astryxChatLayoutNewMessages)))
    stage.settle(0.8)
    #expect(abs(toEnd(view)) < 2, "\(toEnd(view)) from the end")
    #expect(stage.element(jump) == nil)
    scroll(view, to: view.contentView.bounds.minY - 1_500, stage)
    stage.settle(0.3)
    let again = view.contentView.bounds.minY
    #expect(toEnd(view) > 1_000)
    book.rows = said(0..<61)
    stage.settle(0.3)
    #expect(abs(view.contentView.bounds.minY - again) < 2)
    #expect(stage.press(words(.astryxChatLayoutNewMessages)))
    stage.settle(0.8)
    #expect(stage.element(words(.astryxChatLayoutNewMessages)) == nil)
    scroll(view, to: view.contentView.bounds.minY - 900, stage)
    stage.settle(0.3)
    #expect(stage.element(jump) != nil)
  }

  @Test func anAppHearsHowFarItScrolled() throws {
    let book = Book(said(0..<60))
    var heard: [Double] = []
    book.slots.onScroll = { heard.append($0) }
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    stage.settle(0.3)
    let view = try scroller(stage)
    #expect(abs(try #require(heard.last) - view.contentView.bounds.minY) < 2)
    scroll(view, to: view.contentView.bounds.minY - 900, stage)
    stage.settle(0.3)
    #expect(abs(try #require(heard.last) - view.contentView.bounds.minY) < 2)
  }

  @Test func anAppGivesTheRoomUnderTheLastMessage() throws {
    // Every row is on screen both times, so the list measures each of them.
    func height(_ room: CGFloat) throws -> CGFloat {
      let book = Book(said(0..<3))
      book.look.roomAtEnd = room
      let stage = Stage(width: 390, height: 320) { BookView(book: book) }
      stage.settle(0.3)
      return try #require(scroller(stage).documentView).frame.height
    }
    #expect(try height(80) == height(60) + 20)
  }

  @Test func newsIsSaidOnceWhenItIsWhole() {
    let asked = Rows.asked("Hello", key: "q1")
    let writing = [asked, Rows.replied("Hel", key: "r1", streaming: true)]
    let whole = [asked, Rows.replied("Hello there", key: "r1")]
    let was = TranscriptNews(writing)
    #expect(was.said(after: TranscriptNews([asked]), in: writing) == nil)
    #expect(TranscriptNews(whole).said(after: was, in: whole) == "Hello there")
    #expect(TranscriptNews(whole).said(after: TranscriptNews(whole), in: whole) == nil)
    let other = [Rows.replied("Another talk", key: "z")]
    #expect(TranscriptNews(other).said(after: TranscriptNews(whole), in: other) == nil)
  }

  @Test(arguments: EarlierLine.allCases, [1, 1.9])
  func theLineForEarlierMessagesShows(_ line: EarlierLine, _ growth: CGFloat) throws {
    let shot = try Snapshot.draw(
      "\(line == .loading ? "rows-loading" : "earlier-failed")\(growth > 1 ? "-large" : "")",
      width: 390,
      growth: growth, theme: .phone
    ) {
      TranscriptRows(
        rows: said(0..<2),
        kit: TranscriptCalls().kit(
          actions: ChatTranscriptActions(), slots: ChatTranscriptSlots(),
          look: ChatTranscriptLook(), agent: nil, blocks: []),
        earlier: line
      ).padding(12)
    }
    #expect(shot.hasInk)
  }

  enum Landing: CaseIterable { case more, last, failed, unseen }

  /// `at` is where the person reads as the page is asked for, and `up` how far they scroll as it
  /// loads.
  @Test(
    arguments: Landing.allCases,
    [(at: 0, up: 0), (at: 60, up: 300), (at: 180, up: 0), (at: 580, up: 90)])
  func anEarlierPageDoesNotMoveWhatIsRead(
    _ landing: Landing, _ place: (at: CGFloat, up: CGFloat)
  ) async throws {
    let book = Book(said(40..<80))
    book.earlier = .more
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    await rest(stage, 0.2)
    let view = try scroller(stage)
    #expect(book.loads == 0)
    scroll(view, to: place.at, stage)
    #expect(await reaches(stage) { book.loads == 1 })
    if landing != .unseen { book.earlier = .loading }
    await rest(stage, 0.1)
    scroll(view, to: max(0, view.contentView.bounds.minY - place.up), stage)
    await rest(stage, 0.1)
    let label = try #require(
      (40..<80).map { "Question \($0)" }.first { name in
        top(stage, name).map { (100..<650).contains($0) } ?? false
      })
    let start = try #require(top(stage, label))
    let before = lie(view, stage, book.track)
    #expect(abs(book.track.place.top - view.contentView.bounds.minY) < 1, "\(before)")
    if landing != .failed { book.rows = said(0..<80) }
    book.earlier = landing == .last ? .none_ : .more
    // why: At the very top the line itself is on screen, so the rows close up as it goes.
    var gap: CGFloat { landing == .failed && view.contentView.bounds.minY < 1 ? 60 : 2 }
    let path = await follow(view, stage, book.track, 0.3) {
      top(stage, label).map { abs($0 - start) < gap } ?? false
    }
    let landed = try #require(top(stage, label))
    #expect(
      abs(landed - start) < gap,
      "moved \(landed - start) of \(label), from \(start):\n\(before)\n\(path)")
    #expect(landing == .failed || view.contentView.bounds.minY > 2_000)
    #expect(book.loads == 1)
  }

  /// The SwiftUI of macOS 15 can leave out the last report of a scroll. This makes the list take
  /// the report before it for the last.
  @Test func theListFindsItsPlaceWhereTheLastReportWasLeftOut() async throws {
    let book = Book(said(40..<80))
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    await rest(stage, 0.2)
    let view = try scroller(stage)
    scroll(view, to: 1_000, stage)
    await rest(stage, 0.2)
    step(view, by: 100)
    stage.settle(0.01)
    book.track.place.top += 3.5
    await rest(stage, 0.2)
    let place = book.track.place
    #expect(abs(place.top - view.contentView.bounds.minY) < 1, "the list has \(place)")
  }

  /// The SwiftUI of macOS 15 leaves the row up to 65 points off as the page lands. This moves the
  /// list as far, in the same way: with no person behind it. A `stall` is how long the main thread
  /// is busy before the list can settle.
  @Test(
    arguments: [-65, -18, 18, 65, 2_000].map { (slip: $0, stall: 0) } + [(slip: 18, stall: 1.5)])
  func aRowThatSlippedIsPutBack(_ slip: CGFloat, _ stall: Double) async throws {
    let book = Book(said(40..<80))
    book.earlier = .more
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    await rest(stage, 0.2)
    let view = try scroller(stage)
    scroll(view, to: 180, stage)
    #expect(await reaches(stage) { book.loads == 1 })
    await rest(stage, 0.1)
    let start = try #require(top(stage, "Question 42"))
    book.rows = said(0..<80)
    stage.settle(0)
    let landed = view.contentView.bounds.minY
    #expect(landed > 2_000)
    usleep(UInt32(stall * 1_000_000))
    view.contentView.scroll(to: CGPoint(x: 0, y: landed + slip))
    view.reflectScrolledClipView(view.contentView)
    await rest(stage, 0.3)
    let end = try #require(top(stage, "Question 42"))
    #expect(abs(end - start) < 2, "moved \(end - start)")
    let before = view.contentView.bounds.minY
    step(view, by: -100)
    await rest(stage, 0.1)
    #expect(abs(view.contentView.bounds.minY - before - 100) < 2, "the person's scroll was undone")
  }

  @Test func aRowThatComesBackHasItsPlaceAgain() {
    let rows = RowPlaces()
    var changes = 0
    rows.onChange = { changes += 1 }
    rows.cameBack("q")
    #expect(rows.places.isEmpty && changes == 0)
    let place = RowPlaces.Place(top: 200, height: 72)
    rows.note("q", place)
    rows.cameBack("q")
    #expect(changes == 1)
    rows.left("q")
    #expect(rows.places["q"] == nil)
    rows.cameBack("q")
    #expect(rows.places["q"] == place)
    #expect(changes == 3)
  }

  /// Each scroll of this list misses by `miss`, or goes only a `part` of the way.
  @Test(
    arguments: [
      (miss: 0, part: 1), (miss: 4, part: 1), (miss: -9, part: 1), (miss: 0, part: 0.5),
    ])
  func aRowAtRestIsPutBackWhereScrollsMiss(_ miss: CGFloat, _ part: CGFloat) {
    let (window, height): (CGFloat, CGFloat) = (700, 72)
    var hold = RowHold(key: "q", top: 16, height: height)
    var row: CGFloat = 40
    var scrolls = 0
    for _ in 0..<20 {
      let place = RowPlaces.Place(top: row, height: height)
      guard let anchor = hold.anchorAtRest(for: place, top: 0, window: window) else { continue }
      scrolls += 1
      row += (anchor.y * (window - height) + miss - row) * part
    }
    #expect(abs(row - 16) <= 1, "at \(row)")
    #expect(scrolls < 12)
  }

  @Test func theListMovingUnderItselfIsNotThePersonLeaving() {
    var pager = EarlierPager()
    func loads(at top: CGFloat, _ first: String = "a") -> Bool {
      pager.shouldLoad(before: first, top: top, window: 700, earlier: .more)
    }
    #expect(!loads(at: 900))
    #expect(loads(at: 580))
    #expect(!loads(at: 746))
    #expect(!loads(at: 465))
    #expect(loads(at: 465, "b"))
    #expect(!loads(at: 1_400, "b"))
    #expect(loads(at: 465, "b"))
  }

  @Test func aFailedPageWaitsForThePersonToAsk() async throws {
    let book = Book(said(0..<2))
    book.earlier = .more
    book.onLoad = { [weak book] in book?.earlier = .loading }
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    #expect(await reaches(stage) { book.loads == 1 })
    book.earlier = .failed
    let failed = words(.transcriptEarlierFailed)
    #expect(await reaches(stage) { stage.elements.contains { $0.label.contains(failed) } })
    await rest(stage, 0.3)
    #expect(book.loads == 1)
    let again = words(.transcriptLoadEarlierAgain)
    #expect(stage.press(again))
    #expect(await reaches(stage) { book.loads == 2 })
    await rest(stage, 0.1)
    #expect(stage.element(again) == nil)
    book.rows = said(-20..<2)
    book.earlier = .none_
    await rest(stage, 0.3)
    #expect(!stage.elements.contains { $0.label.contains(failed) })
    #expect(book.loads == 2)
  }

  @Test func anAppDrawsItsOwnLineForAFailedPage() async throws {
    var slots = ChatTranscriptSlots()
    slots.earlierFailed = { failure in AnyView(Button("Ask the shed again", action: failure.retry))
    }
    let calls = TranscriptCalls()
    var asked = 0
    let kit = calls.kit(
      actions: ChatTranscriptActions(), slots: slots, look: ChatTranscriptLook(), agent: nil,
      blocks: [])
    let stage = Stage(width: 390, height: 700) {
      ScrollingTranscript(rows: said(0..<2), earlier: .failed, kit: kit) { asked += 1 }
    }
    await rest(stage, 0.1)
    #expect(stage.element(words(.transcriptLoadEarlierAgain)) == nil)
    #expect(stage.press("Ask the shed again"))
    #expect(asked == 1)
  }

  @Test func aPageWithNoRowsIsAskedForAgainOnlyOnComingBack() async throws {
    let book = Book(said(40..<80))
    book.earlier = .more
    book.onLoad = { [weak book] in book?.earlier = .loading }
    let stage = Stage(width: 390, height: 700) { BookView(book: book) }
    await rest(stage, 0.3)
    let view = try scroller(stage)
    scroll(view, to: 200, stage)
    #expect(await reaches(stage) { book.loads == 1 })
    await rest(stage, 0.15)
    book.earlier = .more
    await rest(stage, 0.3)
    #expect(book.loads == 1)
    scroll(view, to: 2_500, stage)
    await rest(stage, 0.15)
    scroll(view, to: 200, stage)
    #expect(await reaches(stage) { book.loads == 2 })
  }

  @Test(arguments: [100, 2_000]) func manyRows(_ count: Int) throws {
    let clock = ContinuousClock()
    let book = Book(said(0..<count))
    var stage: Stage?
    let opening = clock.measure {
      stage = Stage(width: 390, height: 700) { BookView(book: book) }
      stage?.settle(0)
    }
    let shown = try #require(stage)
    shown.settle(0.5)
    let view = try scroller(shown)
    #expect(abs(toEnd(view)) < 2)
    let base = book.rows
    func times(_ count: Int, _ step: (Int) -> Void) -> [Double] {
      (0..<count).map { index in
        let start = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)
        step(index)
        shown.settle(0)
        return Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) - start) / 1e6
      }.sorted()
    }
    let stream = times(60) { index in
      let text = String(repeating: "More words come in. ", count: index + 1)
      book.rows = base + [Rows.replied(text, key: "new", streaming: true)]
    }
    #expect(abs(toEnd(view)) < 2, "\(toEnd(view)) from the end")
    let scrolling = times(300) { index in
      step(view, by: 60)
    }
    print(
      "\(count) rows: open \(opening); a token \(stream[30]) ms, worst \(stream[59]); "
        + "60 pt of scrolling \(scrolling[150]) ms, 95% \(scrolling[285]), worst \(scrolling[299])")
  }
}
