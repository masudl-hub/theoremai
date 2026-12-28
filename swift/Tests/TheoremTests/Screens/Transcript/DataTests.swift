import Foundation
import SwiftUI
import Testing
import TheoremWire

@testable import Theorem
@testable import TheoremUI

func parsed(_ text: String) throws -> JSONValue {
  try OrderedJSON.decode(JSONValue.self, from: Data(text.utf8))
}

@MainActor func pictureData(
  _ color: Color = .orange, _ size: CGSize = CGSize(width: 120, height: 80)
) -> String {
  let renderer = ImageRenderer(content: color.frame(width: size.width, height: size.height))
  let image = renderer.cgImage.map { NSBitmapImageRep(cgImage: $0) }
  let data = image?.representation(using: .png, properties: [:]) ?? Data()
  return data.base64EncodedString()
}

@MainActor @Suite struct DataTests {
  static let long = String(repeating: "Donaudampfschifffahrt", count: 6)

  static let payloads: [(String, String)] = [
    (
      "fields",
      #"{"city":"Leeds","population":812000,"height_m":63.123456789,"open":true,"closed":false,"founded":"1207-01-01","updated_at":"2026-12-01T09:30:00Z","site":"https://example.com/a","nothing":null,"tags":["one","two",null,3],"note":"**Bold** words\n\n- one\n- two","forecast":[{"day":"Mon","high":12},{"day":"Tue","high":9}],"units":{"height_m":"m"}}"#
    ),
    (
      "table",
      #"[{"day":"Mon","high":12,"low":3.25,"sky":"clear"},{"day":"Tue","high":9,"low":null,"sky":"a very long description of the sky that does not fit in one cell at all"}]"#
    ),
    (
      "list",
      #"[{"title":"First result","description":"What the first page says","url":"https://example.com/1"},{"title":"Second","description":"More","url":"https://example.com/2","score":0.93}]"#
    ),
    (
      "rows",
      #"[{"name":"Alpha","detail":{"a":1,"b":{"c":2}}},{"name":"Beta","detail":{"a":2,"b":{"c":[1,2,3]}}}]"#
    ),
    ("tokens", #"["red","green","blue",null,4]"#),
    ("empty", "[]"), ("emptyObject", "{}"), ("null", "null"), ("text", #""Plain words""#),
    ("many", "[\((0..<80).map { #"{"n":\#($0),"v":"x"}"# }.joined(separator: ","))]"),
    ("long", #"{"\#(long)":"\#(long)","title":"\#(long)"}"#),
  ]

  @Test func everyShapeDraws() throws {
    for (name, text) in Self.payloads {
      let value = try parsed(text)
      for growth in [nil, 2.2] as [CGFloat?] {
        let shot = try Snapshot.draw("data-\(name)\(growth == nil ? "" : "-large")", growth: growth)
        {
          ShapedData(value, title: "Output")
            .environment(\.dynamicTypeSize, growth == nil ? .large : .accessibility3)
        }
        #expect(shot.hasInk, "\(name)")
      }
    }
  }

  @Test func readsPlainValues() throws {
    let stage = Stage {
      ShapedData(try! parsed(#"{"year":2026,"ratio":0.123456789,"ok":true}"#), title: "Output")
    }
    #expect(stage.says("2026"))
    #expect(stage.says("0.123457"))
    #expect(stage.says(words(.dataYes)))
  }

  @Test func theJsonIsOnePressAway() throws {
    let stage = Stage { ShapedData(try! parsed(#"{"first_name":"Ada"}"#), title: "Output") }
    #expect(!stage.says(#""first_name""#))
    #expect(stage.press(words(.dataJson)))
    #expect(stage.says(#""first_name""#))
    #expect(stage.press(words(.dataJson)))
    #expect(!stage.says(#""first_name""#))
  }

  @Test func aPlainValueHasNoJsonView() throws {
    let stage = Stage { ShapedData(.string("words"), title: "Output") }
    #expect(stage.says("words"))
    #expect(stage.element(words(.dataJson)) == nil)
  }

  @Test func manyRowsSayHowManyAreLeft() throws {
    let node = try ShapedNode(parsed(Self.payloads.first { $0.0 == "many" }!.1), depth: 0)
    #expect(node.more == 80 - Int(try Client.maxRows))
  }

  @Test func aHugeValueShowsItsStart() throws {
    let huge = JSONValue.array((0..<9_000).map { .string("item number \($0) of a long list") })
    let start = Date()
    let payload = ShapedPayload(huge, ledKeys: [])
    #expect(payload.isTooLarge && payload.node == nil)
    #expect(Date().timeIntervalSince(start) < 3)
  }

  @Test func fieldsAndColumnsKeepTheHostsOrder() throws {
    let record = try parsed(
      #"{"zebra":1,"mango":2,"apple":3,"kiwi":4,"pear":{"b":1},"fig":{"a":1}}"#)
    guard
      case .fields(let fields, let sections) = ShapedPayload(record, ledKeys: ["mango"]).node?.shape
    else {
      Issue.record("no fields")
      return
    }
    #expect(fields.map(\.id) == ["zebra", "apple", "kiwi"])
    #expect(sections.map(\.id) == ["pear", "fig"])
    let table = try parsed(#"[{"z":1,"m":2,"a":3},{"z":4,"m":5,"a":6}]"#)
    guard case .table(let headers, _) = ShapedPayload(table, ledKeys: []).node?.shape else {
      Issue.record("no table")
      return
    }
    #expect(headers.map { $0.lowercased() } == ["z", "m", "a"])
    let json = ShapedPayload(record, ledKeys: []).json
    let places = ["zebra", "mango", "apple", "kiwi", "pear", "fig"].map {
      json.range(of: "\"\($0)\"")?.lowerBound
    }
    #expect(
      places.allSatisfy { $0 != nil }
        && places.compactMap { $0 } == places.compactMap { $0 }.sorted())
    let again = try restated(record, as: JSONObject.self)
    #expect(again.keys == ["zebra", "mango", "apple", "kiwi", "pear", "fig"])
  }

  @Test func ledFieldsAreNotSaidTwice() throws {
    let value = try parsed(#"{"total":4,"name":"x"}"#)
    #expect(ShapedPayload(value, ledKeys: ["total", "name"]).node == nil)
    guard case .fields(let fields, _) = ShapedPayload(value, ledKeys: ["total"]).node?.shape else {
      Issue.record("no fields")
      return
    }
    #expect(fields.map(\.id) == ["name"])
  }

  @Test func aResultLeadsWithFiguresChartsAndPictures() throws {
    let results: [(String, String, [Client.ResultMedia])] = [
      ("figure", #"{"total_users":1234.567,"city":"Leeds"}"#, []),
      (
        "time",
        #"{"readings":[{"date":"2026-12-01","high":12.5,"low":3},{"date":"2026-12-02","high":14,"low":2},{"date":"2026-12-03","high":9,"low":-1}]}"#,
        []
      ),
      (
        "category",
        #"{"sales":[{"name":"North","amount":120},{"name":"South","amount":80},{"name":"East","amount":45}]}"#,
        []
      ),
      (
        "picture", #"{"ok":true}"#,
        [
          Client.ResultMedia(type: "image", mimeType: "image/png", data: pictureData()),
          Client.ResultMedia(
            type: "document", mimeType: "application/pdf", uri: "store://reports/annual.pdf"),
        ]
      ),
    ]
    for (name, text, parts) in results {
      let value = try parsed(text)
      #expect(try Snapshot.draw("result-\(name)") { ToolResult(value, parts: parts) }.hasInk)
    }
  }
}

@MainActor @Suite struct GateCardTests {
  static func approval(_ access: Wire.Access? = .destructive) -> Wire.ToolGate {
    .approval(
      Wire.GateApproval(
        preparedArguments: ["path": .string("/reports/annual.pdf")], tool: "delete_file",
        summary: "The file goes to the bin.", access: access, kind: .confirmation))
  }
  static func signIn(_ type: Wire.AuthType, url: String? = nil) -> Wire.ToolGate {
    .auth(
      Wire.GateAuth(
        tool: "read_calendar",
        authChallenge: Wire.AuthChallenge(
          slot: "calendar", authType: type, service: "Calendar", message: "",
          authorizationUrl: url, resource: "work calendar",
          requiredScopes: ["calendar.read", "calendar.events.write"])))
  }

  @Test func everyCardDraws() throws {
    let cards: [(String, Wire.ToolGate, Client.AnsweringGateAction?)] = [
      ("approval", Self.approval(), nil), ("approval-allow", Self.approval(.readOnly), .allow),
      ("key", Self.signIn(.apiKey), nil), ("bearer-sent", Self.signIn(.bearer), .auth),
      ("oauth", Self.signIn(.oauth2, url: "https://example.com/auth"), nil),
      ("oauth-none", Self.signIn(.oauth2), nil),
    ]
    for (name, gate, answer) in cards {
      for growth in [nil, 2.2] as [CGFloat?] {
        #expect(
          try Snapshot.draw("gate-\(name)\(growth == nil ? "" : "-large")", growth: growth) {
            ToolGateCard(gate: gate, toolName: "delete_file", agent: "@concierge", answer: answer) {
              _ in
            }
          }.hasInk)
      }
    }
  }

  @Test func aPressAnswersOnce() {
    var answers: [GateAnswer] = []
    let stage = Stage {
      ToolGateCard(gate: Self.approval(), toolName: "delete_file") { answers.append($0) }
    }
    #expect(stage.press(words(.gateApprovalDeny)))
    #expect(stage.press(words(.gateApprovalApprove)))
    #expect(answers == [.deny, .allow])
  }

  @Test func anAnswerOnItsWayHoldsBoth() {
    let stage = Stage {
      ToolGateCard(gate: Self.approval(), toolName: "delete_file", answer: .allow) { _ in }
    }
    #expect(!stage.press(words(.gateApprovalDeny)))
  }

  @Test func hiddenInputIsNotOffered() {
    let gate = Wire.ToolGate.approval(Wire.GateApproval(tool: "delete_file", kind: .confirmation))
    let shows = Stage {
      ToolGateCard(gate: gate, toolName: "x", input: .object(["a": .int(1)])) { _ in }
    }
    #expect(shows.element(words(.gateApprovalInput)) != nil)
    let hides = Stage {
      ToolGateCard(gate: gate, toolName: "x", input: .object(["a": .int(1)]), showsInput: false) {
        _ in
      }
    }
    #expect(hides.element(words(.gateApprovalInput)) == nil)
  }

  @Test func aSignInAnswersOnlyWhenItIsDone() async throws {
    var answers: [GateAnswer] = []
    var asked: [SignInRequest] = []
    var isDone = false
    let stage = Stage {
      ToolGateCard(
        gate: Self.signIn(.oauth2, url: "https://example.com/auth"), toolName: "read_calendar"
      ) { answers.append($0) }
      .theoremSignIn { request in
        asked.append(request)
        return isDone
      }
    }
    stage.press(words(.gateAuthAuthorize))
    try await until("it asks") { asked.count == 1 }
    try await Task.sleep(for: .milliseconds(50))
    #expect(answers.isEmpty)
    isDone = true
    stage.settle()
    stage.press(words(.gateAuthAuthorize))
    try await until("it answers") { answers == [.signedIn()] }
    #expect(asked.last?.slot == "calendar")
  }

  @Test func aRefusedCallbackIsNotSignedIn() throws {
    #expect(SignInCallback.isRefused(try #require(URL(string: "app://done?error=access_denied"))))
    #expect(!SignInCallback.isRefused(try #require(URL(string: "app://done?code=1"))))
  }
}
