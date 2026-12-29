import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

@MainActor @Suite(.serialized) struct TraceScreenTests {
  private func model(_ records: [Wire.TraceRecord]) async -> TraceModel {
    let model = TraceModel()
    model.show(records)
    await model.settled()
    return model
  }

  private func pane(_ model: TraceModel, isWide: Bool = false) -> some View {
    TracePane(model: model, isWide: isWide) { EmptyView() }
  }

  // MARK: What is open

  @Test func aTraceOfOneTurnOpensItself() async throws {
    let one = await model(try TraceFixtures.records())
    #expect(one.turn != nil)
    let more = await model(try TraceFixtures.conversation(3))
    #expect(more.turn == nil && more.reading?.turns.count == 3)
  }

  @Test func whatIsOpenStaysOpenWhenRecordsCome() async throws {
    let records = try TraceFixtures.conversation(3)
    let model = await model([records[0]])
    let turn = try #require(model.turn)
    let step = try #require(turn.bars.dropFirst().first?.mark.id)
    model.open(step)
    await model.settled()
    #expect(model.openSpan?.mark.id == step)
    model.show(records)
    #expect(model.openSpan?.mark.id == step, "it stays while the new records are read")
    await model.settled()
    #expect(model.turn?.id == turn.id && model.openSpan?.mark.id == step)
    #expect(model.reading?.turns.count == 3)
    model.pick(nil)
    #expect(model.turn == nil && model.openSpan == nil)
  }

  @Test func aLoneTurnStaysOpenWhenAnotherArrives() async throws {
    let records = try TraceFixtures.conversation(2)
    let model = await model(Array(records.prefix(1)))
    let first = try #require(model.turn?.id)
    model.show(records)
    await model.settled()
    #expect(model.reading?.turns.count == 2 && model.turn?.id == first)
  }

  @Test func recordsThatComeWhileOthersAreReadAreReadToo() async throws {
    let records = try TraceFixtures.conversation(3)
    let model = TraceModel()
    for count in 1...3 { model.show(Array(records.prefix(count))) }
    await model.settled()
    #expect(model.reading?.turns.count == 3)
    model.show([])
    await model.settled()
    #expect(model.isEmpty)
  }

  @Test func aFilterFindsStepsAndGoesOnToTheNextTurn() async throws {
    let model = await model(try TraceFixtures.conversation(2))
    model.pick(try #require(model.reading?.turns.first?.id))
    await model.settled()
    let field = try #require(model.turn?.search.first { $0.kind == .number })
    let filter = Client.TraceFilter(
      field: field.key, operator: "greaterThan",
      value: Client.TraceFilterValue(type: "float", value: .double(0)))
    model.put(field, filter)
    await model.settled()
    #expect(model.matches?.isEmpty == false)
    let id = try #require(model.filters.first?.id)
    model.put(
      field,
      Client.TraceFilter(
        field: field.key, operator: "lessThan",
        value: Client.TraceFilterValue(type: "float", value: .double(-1))), at: id)
    await model.settled()
    #expect(model.filters.count == 1 && model.matches == [])
    model.pick(try #require(model.reading?.turns.last?.id))
    await model.settled()
    #expect(model.filters.count == 1 && model.matches == [])
    model.remove(id)
    await model.settled()
    #expect(model.matches == nil)
    model.put(field, filter)
    model.pick(nil)
    await model.settled()
    #expect(model.filters.isEmpty && model.matches == nil)
  }

  // MARK: What a press does

  @Test func aTurnOpensAndGoesBack() async throws {
    let model = await model(try TraceFixtures.conversation(3))
    let stage = Stage(height: 3_000) { pane(model) }
    #expect(stage.says(words(.panelTraceConversation, ["count": .int(3)])))
    let title = try #require(model.reading?.turns.first?.row.title)
    let row = try #require(
      stage.elements.first { $0.role == "AXButton" && $0.label.contains(title) })
    #expect(stage.press(row.label))
    await model.settled()
    stage.settle()
    #expect(model.index == 0)
    #expect(stage.element(words(.panelTracePrevious))?.isEnabled == false)
    #expect(stage.press(words(.panelTraceNext)))
    await model.settled()
    stage.settle()
    #expect(model.index == 1)
    #expect(stage.press(words(.panelTraceConversationBack)))
    #expect(model.turn == nil)
  }

  @Test func aStepOpensInPlaceOnAPhoneAndCloses() async throws {
    let model = await model(try TraceFixtures.records())
    let step = try #require(model.turn?.bars.last?.mark.id)
    let stage = Stage(height: 3_000) { pane(model) }
    #expect(stage.element(words(.panelTraceConversationBack)) == nil, "there is one turn")
    model.open(step)
    await model.settled()
    stage.settle(0.5)
    #expect(!stage.says(words(.panelTraceTimeline)))
    #expect(stage.press(words(.panelTraceBack)))
    #expect(model.openSpan == nil)
  }

  @Test func theButtonIsThereOnlyWhenTheProfileRecords() async throws {
    let feed = TraceFeed(try TraceFixtures.records())
    let show = words(.panelTraceShow)
    func stage(_ isRecorded: Bool, _ isOpen: Binding<Bool>? = nil) -> Stage {
      Stage(width: 900) {
        Text(verbatim: "Main").frame(maxWidth: .infinity, maxHeight: .infinity)
          .theoremTrace([feed], isRecorded: isRecorded, isOpen: isOpen)
      }
    }
    #expect(stage(false).element(show) == nil)
    #expect(stage(true, .constant(false)).element(show) == nil)
    let own = stage(true)
    #expect(own.press(show))
    own.settle(0.5)
    #expect(own.element(show) == nil)
    #expect(own.press(words(.panelTraceHide)))
    own.settle(0.5)
    #expect(own.element(show) != nil)
  }

  @Test func aCheckIsAButtonOnlyWhereItOpensItsStep() async throws {
    let reading = try await Client.traceReading(try TraceFixtures.records())
    let checks = try #require(reading.open?.checks)
    guard let check = checks.acted.first else { return }
    var opened: String?
    let pressed = Stage { TraceGuardrails(checks: checks) { opened = $0 } }
    let row = try #require(pressed.elements.first { $0.role == "AXButton" })
    pressed.press(row.label)
    #expect(opened == check.spanId)
    let still = Stage { TraceGuardrails(checks: checks) }
    #expect(!still.elements.contains { $0.role == "AXButton" })
  }

  // MARK: Numbers

  @Test func aNumberIsReadAsThePersonWritesIt() {
    let german = NumberReader(locale: Locale(identifier: "de_DE"))
    #expect(german.number("1,5") == 1.5)
    #expect(german.number("1.234,5") == 1234.5)
    #expect(german.number("1.234") == 1234)
    #expect(german.number("1.5") == 1.5)
    #expect(german.text(1234.5) == "1234,5")
    let english = NumberReader(locale: Locale(identifier: "en_US"))
    #expect(english.number("1,234.5") == 1234.5)
    #expect(english.number("-3") == -3)
    #expect(english.number("1.") == 1)
    #expect(
      english.number("abc") == nil && english.number("") == nil && english.number("inf") == nil)
    let french = NumberReader(locale: Locale(identifier: "fr_FR"))
    #expect(french.number("1 234,5") == 1234.5)
    let arabic = NumberReader(locale: Locale(identifier: "ar_EG"))
    #expect(arabic.number(arabic.text(12.5)) == 12.5)
    #expect(arabic.number(arabic.text(-12.5)) == -12.5)
  }

  // MARK: Pictures

  /// A pane as tall as a renderer can draw.
  private func part(_ model: TraceModel, isWide: Bool = false) -> some View {
    pane(model, isWide: isWide).frame(maxHeight: 4_000, alignment: .top).clipped()
  }

  @Test func everyStateDraws() async throws {
    let empty = await model([])
    #expect(try Snapshot.draw("trace-empty") { part(empty) }.hasInk)
    let talk = await model(try TraceFixtures.conversation(3))
    #expect(try Snapshot.draw("trace-conversation") { part(talk) }.hasInk)
    let turn = await model(try TraceFixtures.records())
    #expect(try Snapshot.draw("trace-turn") { part(turn) }.hasInk)
    #expect(try Snapshot.draw("trace-turn-large", growth: 2.4) { part(turn) }.hasInk)
    #expect(try Snapshot.draw("trace-turn-mirrored", direction: .rightToLeft) { part(turn) }.hasInk)
    let marks = try #require(turn.turn?.bars.map(\.mark))
    let kinds = Dictionary(grouping: marks, by: \.actor).values.compactMap(\.first)
    for mark in kinds {
      turn.open(mark.id)
      await turn.settled()
      let name = "trace-step-\(mark.actor.rawValue)"
      #expect(try Snapshot.draw(name) { part(turn) }.hasInk)
    }
    #expect(try Snapshot.draw("trace-wide", width: 1000) { part(turn, isWide: true) }.hasInk)
    #expect(try Snapshot.draw("trace-step-large", growth: 2.4) { part(turn) }.hasInk)
  }

  @Test func longWordsAndFailuresDraw() async throws {
    let long = String(repeating: "unbroken", count: 30)
    let record = TraceFixtures.changed(try TraceFixtures.record()) { span in
      var attributes = span["attributes"]?.object ?? [:]
      for key in ["gen_ai.tool.name", "gen_ai.request.model", "gen_ai.agent.name"]
      where attributes[key] != nil { attributes[key] = .string(long) }
      span["attributes"] = .object(attributes)
      span["status"] = .object(["code": .string("error"), "message": .string(long)])
    }
    let model = await model(try TraceFixtures.read([record]))
    #expect(try Snapshot.draw("trace-long") { part(model) }.hasInk)
    if let id = model.turn?.bars.dropFirst().first?.mark.id {
      model.open(id)
      await model.settled()
      #expect(try Snapshot.draw("trace-long-step") { part(model) }.hasInk)
    }
  }

  @Test func theFilterEditorDraws() async throws {
    let model = await model(try TraceFixtures.records())
    let fields = try #require(model.turn?.search)
    func editor(_ editing: TraceSearch.Editing) -> some View {
      TraceFilterEditor(
        fields: [TraceSearch.anyText] + fields, editing: editing, onApply: { _, _, _ in },
        onRemove: { _ in }, onCancel: {})
    }
    #expect(try Snapshot.draw("trace-filter-new") { editor(.new) }.hasInk)
    for kind in [Client.TraceSearchKind.options, .number, .text, .flag] {
      guard let field = fields.first(where: { $0.kind == kind }) else { continue }
      var draft = TraceFilterDraft(field)
      draft.number = 200
      draft.text = "a"
      draft.chosen = field.options?.prefix(1).map(\.value) ?? []
      let filter = try #require(draft.filter)
      model.put(field, filter)
      let held = try #require(model.filters.last)
      #expect(try Snapshot.draw("trace-filter-\(kind.rawValue)") { editor(.filter(held)) }.hasInk)
    }
    await model.settled()
    #expect(try Snapshot.draw("trace-filters") { part(model) }.hasInk)
  }

  @Test func theGuardrailReportDraws() async throws {
    let reading = try await Client.traceGuardrailReading(try TraceFixtures.records())
    #expect(
      try Snapshot.draw("trace-guardrails") {
        GuardrailReport(reading: reading) { Text(verbatim: "Head") }
      }.hasInk)
  }

  @Test func aLongTurnScrollsWithoutBuildingItAll() async throws {
    let model = await model(try TraceFixtures.long(400))
    let clock = ContinuousClock()
    let began = clock.now
    let stage = Stage(height: 800) { part(model) }
    let opened = clock.now - began
    let step = try #require(model.turn?.bars[5].mark.id)
    let again = clock.now
    model.open(step)
    await model.settled()
    stage.settle()
    if ProcessInfo.processInfo.environment["MEASURE"] != nil {
      print("MEASURE 400 spans open \(opened), a step \(clock.now - again)")
    }
    #expect(opened < .seconds(10))
  }
}
