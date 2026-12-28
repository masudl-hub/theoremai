import Foundation
import Testing
import TheoremWire

@testable import Theorem

@Suite struct OrderedJSONTests {
  private struct Holder: Codable, Equatable {
    var name: String
    var data: JSONValue
    var fields: JSONObject
    var list: [JSONValue]
    var named: [String: JSONValue]
  }

  private static let object =
    #"{"zeta":1,"alpha":{"y":[{"q":null,"b":true}],"x":"é\n\"\\/"},"mid":0.5,"10":-7}"#

  @Test func keepsTheOrderBothWaysAtAnyDepth() throws {
    let text =
      #"{"name":"n","data":\#(Self.object),"fields":\#(Self.object),"list":[1,\#(Self.object)],"named":{"one":\#(Self.object)}}"#
    let holder = try OrderedJSON.decode(Holder.self, from: Data(text.utf8))
    for fields in [
      holder.data.object, holder.fields, holder.list[1].object, holder.named["one"]?.object,
    ] {
      #expect(fields?.keys == ["zeta", "alpha", "mid", "10"])
      #expect(fields?["alpha"]?.object?.keys == ["y", "x"])
      #expect(fields?["alpha"]?["y"]?[0]?.object?.keys == ["q", "b"])
    }
    let written = String(decoding: try OrderedJSON.encode(holder), as: UTF8.self)
    #expect(written.components(separatedBy: Self.object).count == 5)
    #expect(try OrderedJSON.decode(Holder.self, from: Data(written.utf8)) == holder)
  }

  /// Both readers must say the same of each value, since either may read it.
  @Test(arguments: [
    "0", "-0", "1.0", "1e3", "0.1", "9007199254740993", "18446744073709551615", "-1.5E-7", "1e300",
    #""a\u00e9\ud83d\ude00\b\f\n\r\t\/""#, #""\u0000""#, "[ ]", "{ }", " [ 1 , { \"a\" : [ ] } ] ",
    "null", "[true,false,null]", #"{"":{"":""}}"#,
  ])
  func readsWhatAPlainDecoderReads(_ text: String) throws {
    let plain = try JSONDecoder().decode(JSONValue.self, from: Data(text.utf8))
    let ordered = try OrderedJSON.decode(JSONValue.self, from: Data(text.utf8))
    #expect(plain == ordered)
    #expect(try JSONDecoder().decode(JSONValue.self, from: OrderedJSON.encode(ordered)) == plain)
  }

  @Test(arguments: ["", "{", "[1,]", #"{"a" 1}"#, "1e999", "tru", "[1 2]", #""a"#])
  func refusesWhatIsNoJSON(_ text: String) {
    #expect(throws: (any Error).self) {
      try OrderedJSON.decode(JSONValue.self, from: Data(text.utf8))
    }
  }

  /// The core and the app's tasks run on threads with a stack of 512 KB, as here.
  @Test(arguments: [("[", "]"), (#"{"a":"#, "}")])
  func deepJSONNeedsNoDeepStack(_ start: String, _ end: String) async throws {
    @Sendable func nested(_ depth: Int) -> Data {
      let inner = start == "[" ? "" : "1"
      return Data(
        (String(repeating: start, count: depth) + inner + String(repeating: end, count: depth)).utf8
      )
    }
    let isRight: Result<Bool, any Error> = await withCheckedContinuation { done in
      let thread = Thread {
        done.resume(
          returning: Result {
            let deep = try OrderedJSON.decode(JSONValue.self, from: nested(500))
            let again = try OrderedJSON.decode(JSONValue.self, from: OrderedJSON.encode(deep))
            return deep == again && deep.hashValue == again.hashValue
          })
      }
      thread.stackSize = 512 * 1024
      thread.start()
    }
    #expect(try isRight.get())
    #expect(throws: (any Error).self) { try OrderedJSON.decode(JSONValue.self, from: nested(600)) }
  }

  @Test func changesLikeADictionary() {
    var fields: JSONObject = ["b": 1, "a": 2]
    fields["c"] = 3
    fields["b"] = 4
    #expect(fields.keys == ["b", "a", "c"])
    #expect(fields.removeValue(forKey: "a") == 2)
    #expect(fields.map(\.key) == ["b", "c"])
    #expect(fields == ["c": 3, "b": 4])
    #expect(fields.hashValue == (["c": 3, "b": 4] as JSONObject).hashValue)
    #expect(fields.filter { $0.key == "c" } == ["c": 3])
  }

  @Test func theCoreKeepsTheOrderBothWays() async throws {
    let core = try engine("globalThis.theorem = { keys: (value) => [Object.keys(value), value] };")
    let value: JSONValue = ["zeta": 1, "alpha": ["y": 1, "b": 2], "mid": 3]
    let answer: JSONValue = try await core.call("keys", .value(value)).decode()
    #expect(answer[0] == ["zeta", "alpha", "mid"])
    #expect(answer[1]?.object?.keys == ["zeta", "alpha", "mid"])
    #expect(answer[1]?["alpha"]?.object?.keys == ["y", "b"])
  }

  /// The writer puts ordered values where marks stand in, so a person's text must never pass for one.
  @Test func textThatLooksLikeAMarkStaysText() throws {
    let words = [
      "theorem-", "theorem-\(UUID().uuidString)-0-", #""theorem-x-0-""#, "\\\"theorem-", "-\"",
      "\u{2028}",
    ]
    let holder = Holder(
      name: words.joined(), data: .array(words.map(JSONValue.string)),
      fields: JSONObject(words.map { ($0, .string($0)) }),
      list: words.map(JSONValue.string), named: ["theorem-0-": .string(words[1])])
    let again = try OrderedJSON.decode(Holder.self, from: OrderedJSON.encode(holder))
    #expect(again == holder)
    #expect(again.fields.keys == words)
  }

  @Test func manyValuesAreQuick() throws {
    let row = try OrderedJSON.decode(JSONValue.self, from: Data(Self.object.utf8))
    let holder = Holder(
      name: "n", data: 1, fields: [:], list: Array(repeating: row, count: 5000), named: [:])
    let clock = ContinuousClock()
    let took = try clock.measure {
      let again = try OrderedJSON.decode(Holder.self, from: OrderedJSON.encode(holder))
      #expect(again.list.count == 5000)
      #expect(again.list.last?.object?.keys == ["zeta", "alpha", "mid", "10"])
    }
    // It takes well under a second. A cost that grew with the square of the count would not pass.
    #expect(took < .seconds(20))
  }
}

@Suite struct ChangeTests {
  private func list(_ json: String) throws -> ListChange<Int> {
    try OrderedJSON.decode(ListChange<Int>.self, from: Data(json.utf8))
  }

  @Test(arguments: [
    (#"{"v":[9]}"#, [9]), (#"{"from":1,"to":2,"items":[7,8]}"#, [1, 7, 8, 3]),
    (#"{"from":3,"to":3,"items":[4]}"#, [1, 2, 3, 4]), (#"{"from":0,"to":3,"items":[]}"#, []),
    // Places past the end, as after a change that this app could not read.
    (#"{"from":7,"to":9,"items":[4]}"#, [1, 2, 3, 4]),
    (#"{"from":2,"to":1,"items":[4]}"#, [1, 2, 4, 3]),
  ])
  func aListTakesItsChange(_ json: String, _ expected: [Int]) throws {
    var items = [1, 2, 3]
    let change = try list(json)
    #expect(change.fault == nil)
    change.apply(to: &items)
    #expect(items == expected)
  }

  @Test(arguments: [
    #"{"v":["a"]}"#, #"{"from":1,"items":[4]}"#, #"{"from":0,"to":1,"items":[null]}"#,
  ])
  func aChangeThatDoesNotReadLeavesTheListAndSaysSo(_ json: String) throws {
    var items = [1, 2, 3]
    let change = try list(json)
    #expect(change.fault != nil)
    change.apply(to: &items)
    #expect(items == [1, 2, 3])
  }

  @Test func aFieldKeepsItsOrderAndItsNull() throws {
    var fields: JSONObject = [:]
    try OrderedJSON.decode(FieldChange<JSONObject>.self, from: Data(#"{"v":{"z":1,"a":2}}"#.utf8))
      .apply(to: &fields)
    #expect(fields.keys == ["z", "a"])
    var text: String? = "old"
    try OrderedJSON.decode(FieldChange<String?>.self, from: Data(#"{"v":null}"#.utf8)).apply(
      to: &text)
    #expect(text == nil)
  }
}
