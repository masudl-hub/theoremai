import Foundation
import TheoremWire

@testable import Theorem

/// Rows as the shared core writes them, for tests of how they are drawn.
@MainActor enum Rows {
  static func row(_ json: String) -> Client.ChatRow {
    do { return try OrderedJSON.decode(Client.ChatRow.self, from: Data(json.utf8)) } catch {
      fatalError("\(error)\n\(json)")
    }
  }

  static func quoted(_ text: String) -> String {
    let data = try? JSONEncoder().encode(text)
    return data.map { String(decoding: $0, as: UTF8.self) } ?? "\"\""
  }

  static func asked(_ text: String, key: String = "q", more: String = "") -> Client.ChatRow {
    sent(
      """
      {"kind":"block","key":"\(key)t","block":{"kind":"user-text","id":"\(key)t",\
      "text":\(quoted(text))}}
      """, key: key, copyText: text, more: more)
  }

  static func sent(
    _ parts: String, key: String = "q", copyText: String = "", inBubble: Bool = false,
    more: String = ""
  ) -> Client.ChatRow {
    row(
      """
      {"kind":"user","key":"\(key)","at":1700000000000,"parts":[\(parts)],\
      "hasDetailsInBubble":\(inBubble),"host":[],"isNewest":false,\
      "copyText":\(quoted(copyText)),"blockIds":["\(key)t"]\(more)}
      """)
  }

  static func call(
    _ name: String = "search_beds", id: String = "c1", status: String = "complete",
    more: String = "", tool: String = ""
  ) -> String {
    """
    {"key":"\(id)","name":"\(name)","status":"\(status)","tool":{"name":"\(name)",\
    "callId":"\(id)","arguments":{"bed":"B"}\(tool)}\(more)}
    """
  }

  static func part(_ kind: String, key: String = "p", _ more: String) -> String {
    """
    {"kind":"\(kind)","key":"\(key)","streaming":false,"signedIn":[],\(more)}
    """
  }

  static func replied(
    _ text: String, key: String = "r", streaming: Bool = false, more: String = ""
  ) -> Client.ChatRow {
    reply(
      body: """
        [{"kind":"block","key":"\(key)b","streaming":\(streaming),"signedIn":[],\
        "block":{"kind":"text","id":"\(key)b","text":\(quoted(text))}}]
        """, key: key, streaming: streaming, copyText: text, more: more)
  }

  static func reply(
    body: String = "[]", key: String = "r", streaming: Bool = false, copyText: String = "",
    trace: String = "[]", approvals: String = "[]", signIns: String = "[]",
    signedIn: String = "[]", awaitsImage: Bool = false, more: String = ""
  ) -> Client.ChatRow {
    row(
      """
      {"kind":"assistant","streaming":\(streaming),"key":"\(key)","at":1700000001000,"host":[],\
      "isNewest":false,"copyText":\(quoted(copyText)),"trace":\(trace),\
      "hasTrace":\(trace != "[]"),"hasSteps":\(trace != "[]"),"signedIn":\(signedIn),\
      "approvals":\(approvals),"body":\(body),"signIns":\(signIns),\
      "awaitsImage":\(awaitsImage),"blockIds":["\(key)b"]\(more)}
      """)
  }
}
