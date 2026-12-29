import Foundation
import Testing
import os

@testable import Theorem

extension HostRequest {
  init(
    _ url: String, _ method: String = "GET", headers: [(name: String, value: String)] = [],
    body: Data? = nil, credentials: Credentials = .include
  ) {
    self.init(url: url, method: method, headers: headers, body: body, credentials: credentials)
  }
}

private func network(
  _ base: String, _ limits: URLSessionNetwork.Limits = .init(), cookies: HTTPCookieStorage? = nil,
  background: BackgroundTime = BackgroundTime(nil)
) throws -> URLSessionNetwork {
  URLSessionNetwork(
    baseURL: try #require(URL(string: base)), limits: limits, cookies: cookies,
    background: background)
}

extension [ResponseEvent] {
  fileprivate var isOver: Bool {
    switch last {
    case .end, .fail: true
    default: false
    }
  }
  fileprivate var head: ResponseHead? {
    if case .head(let head) = first { head } else { nil }
  }
  fileprivate var text: String {
    String(
      decoding: reduce(into: Data()) { if case .chunk(let data) = $1 { $0.append(data) } },
      as: UTF8.self)
  }
  fileprivate var failure: String? {
    if case .fail(let message) = last { message } else { nil }
  }
}

private func load(_ network: URLSessionNetwork, _ request: HostRequest) async throws
  -> [ResponseEvent]
{
  let heard = Heard<ResponseEvent>()
  let running = network.fetch(request) { heard.add($0) }
  defer { running.stop() }
  return try await heard.wait(for: \.isOver)
}

struct FetchTests {
  @Test func aRequestAndItsReplyCrossWhole() async throws {
    let asked = Heard<Peer.Head>()
    let server = try await LocalServer { peer in
      let head = try await peer.head()
      asked.add(head)
      let body = try await peer.body(head)
      try await peer.reply(
        "201 Created",
        ["X-One: a", "X-One: b", "Set-Cookie: s=1", "Content-Type: application/json"],
        String(decoding: body, as: UTF8.self))
    }
    let network = try network(server.url())
    let events = try await load(
      network,
      HostRequest(
        server.url("/a?b=c%20d"), "POST",
        headers: [("x-many", "1"), ("x-many", "2"), ("authorization", "Bearer t")],
        body: Data("héllo".utf8)))
    #expect(events.text == "héllo")
    let head = try #require(events.head)
    #expect(head.status == 201)
    #expect(head.url == server.url("/a?b=c%20d"))
    let headers = Dictionary(uniqueKeysWithValues: head.headers)
    #expect(headers["x-one"] == "a, b")
    #expect(headers["set-cookie"] == nil)
    let sent = try #require(asked.all.first)
    #expect(sent.method == "POST")
    #expect(sent.path == "/a?b=c%20d")
    #expect(sent.headers["authorization"] == "Bearer t")
    #expect(sent.headers["x-many"]?.replacingOccurrences(of: " ", with: "") == "1,2")
    #expect(sent.headers["content-type"] == "application/octet-stream")
    network.shutDown()
  }

  @Test(arguments: ["text/event-stream", "text/plain", "application/x-ndjson", "application/json"])
  func eachPieceComesAtOnce(type: String) async throws {
    let go = Heard<Int>()
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      try await peer.stream(["Content-Type: \(type)", "X-Content-Type-Options: nosniff"])
      for n in 1...3 {
        try await peer.chunk("\(n)")
        _ = try await go.wait(for: { $0.count >= n })
      }
      try await peer.chunk("")
    }
    let network = try network(server.url())
    let heard = Heard<ResponseEvent>()
    _ = network.fetch(HostRequest(server.url())) { heard.add($0) }
    for n in 1...3 {
      _ = try await heard.wait(for: { $0.text.count >= n }, .seconds(3))
      go.add(n)
    }
    #expect(try await heard.wait(for: \.isOver).failure == nil)
    network.shutDown()
  }

  @Test func aReplyThatBreaksFails() async throws {
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      try await peer.stream()
      try await peer.chunk("part")
      try await Task.sleep(for: .milliseconds(50))
      peer.reset()
    }
    let network = try network(server.url())
    let events = try await load(network, HostRequest(server.url()))
    #expect(events.text == "part")
    #expect(events.failure != nil)
    network.shutDown()
  }

  @Test func aReplyThatStallsFails() async throws {
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      try await peer.stream()
      for _ in 0..<5 {
        try await peer.chunk("x")
        try await Task.sleep(for: .milliseconds(400))
      }
      await peer.waitForEnd()
    }
    let network = try network(server.url(), .init(idle: 1))
    let events = try await load(network, HostRequest(server.url()))
    #expect(events.text == "xxxxx")
    #expect(events.failure != nil)
    network.shutDown()
  }

  @Test func aStoppedRequestSaysNothingMoreAndLeaves() async throws {
    let left = Heard<Bool>()
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      try await peer.stream()
      try await peer.chunk("x")
      await peer.waitForEnd()
      left.add(true)
    }
    let network = try network(server.url())
    let heard = Heard<ResponseEvent>()
    let running = network.fetch(HostRequest(server.url())) { heard.add($0) }
    _ = try await heard.wait(for: { $0.text == "x" })
    running.stop()
    running.stop()
    _ = try await left.wait(for: { !$0.isEmpty })
    #expect(heard.all.count == 2)
    let early = Heard<ResponseEvent>()
    network.fetch(HostRequest(server.url())) { early.add($0) }.stop()
    try await Task.sleep(for: .milliseconds(100))
    #expect(early.all.isEmpty)
    network.shutDown()
  }

  @Test(arguments: [
    "", "nowhere", "file:///etc/hosts", "ftp://a/b", "http://", "http://127.0.0.1:1/",
  ])
  func aBadAddressFails(url: String) async throws {
    let network = try network("http://127.0.0.1/")
    let events = try await load(network, HostRequest(url))
    #expect(events.count == 1 && events.failure != nil)
    network.shutDown()
  }

  @Test func whatIsNotHttpFails() async throws {
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      try await peer.send("\u{1}\u{2}garbage\r\n\r\n")
    }
    let network = try network(server.url())
    let events = try await load(network, HostRequest(server.url()))
    #expect(events.failure != nil || events.head != nil)
    network.shutDown()
  }

  @Test func redirectsKeepWhatTheyMay() async throws {
    let seen = Heard<Peer.Head>()
    let other = try await LocalServer { peer in
      seen.add(try await peer.head())
      try await peer.reply("200 OK", [], "other")
    }
    let far = other.url("/far")
    let server = try await LocalServer { peer in
      let head = try await peer.head()
      let body = try await peer.body(head)
      seen.add(head)
      switch head.path {
      case "/near": try await peer.reply("307 Temporary Redirect", ["Location: /end"])
      case "/carry": try await peer.reply("307 Temporary Redirect", ["Location: \(far)"])
      case "/away": try await peer.reply("302 Found", ["Location: \(far)"])
      case "/loop": try await peer.reply("302 Found", ["Location: /loop"])
      default: try await peer.reply("200 OK", [], String(decoding: body, as: UTF8.self))
      }
    }
    let network = try network(server.url())
    let auth = [
      (name: "authorization", value: "Bearer t"), (name: "x-api-key", value: "k"),
      (name: "accept", value: "text/x"),
    ]
    let near = try await load(
      network, HostRequest(server.url("/near"), "POST", headers: auth, body: Data("b".utf8)))
    #expect(near.text == "b")
    #expect(near.head?.url == server.url("/end"))
    #expect(seen.all.last?.method == "POST")
    #expect(seen.all.last?.headers["authorization"] == "Bearer t")
    let away = try await load(network, HostRequest(server.url("/away"), headers: auth))
    #expect(away.text == "other")
    #expect(seen.all.last?.headers["authorization"] == nil)
    #expect(seen.all.last?.headers["x-api-key"] == nil)
    #expect(seen.all.last?.headers["accept"] == "text/x")
    let before = seen.all.filter { $0.path == "/far" }.count
    let carry = try await load(
      network, HostRequest(server.url("/carry"), "POST", headers: auth, body: Data("b".utf8)))
    #expect(carry.head?.status == 307)
    #expect(seen.all.filter { $0.path == "/far" }.count == before)
    #expect(try await load(network, HostRequest(server.url("/loop"))).failure != nil)
    network.shutDown()
  }

  @Test func cookiesFollowTheCredentials() async throws {
    let seen = Heard<String>()
    let server = try await LocalServer { peer in
      let head = try await peer.head()
      seen.add("\(head.path) \(head.headers["cookie"] ?? "-")")
      try await peer.reply(
        "200 OK",
        head.path.hasPrefix("/set") ? ["Set-Cookie: \(head.path.dropFirst(4))=1; Path=/"] : [])
    }
    let jar = HTTPCookieStorage.sharedCookieStorage(forGroupContainerIdentifier: UUID().uuidString)
    let network = try network("http://elsewhere.test/", cookies: jar)
    let own = try TheoremTests.network(server.url(), cookies: jar)
    for (network, path, credentials) in [
      (network, "/seta", HostRequest.Credentials.omit), (network, "/setb", .sameOrigin),
      (network, "/1", .include), (network, "/setc", .include), (network, "/2", .include),
      (network, "/3", .omit), (network, "/4", .sameOrigin), (own, "/5", .sameOrigin),
    ] {
      _ = try await load(network, HostRequest(server.url(path), credentials: credentials))
    }
    #expect(
      seen.all.filter { !$0.hasPrefix("/set") }
        == ["/1 -", "/2 c=1", "/3 -", "/4 -", "/5 c=1"])
    network.shutDown()
    own.shutDown()
  }

  @Test func manyStreamsRunAtOnce() async throws {
    let open = Heard<Int>()
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      try await peer.stream()
      try await peer.chunk("x")
      open.add(1)
      await peer.waitForEnd()
    }
    let network = try network(server.url())
    for _ in 0..<20 { _ = network.fetch(HostRequest(server.url())) { _ in } }
    _ = try await open.wait(for: { $0.count == 20 })
    network.shutDown()
  }

  @Test func nothingStartsAfterTheShutdown() async throws {
    let server = try await LocalServer { peer in
      _ = try await peer.head()
      await peer.waitForEnd()
    }
    let network = try network(server.url())
    let heard = Heard<ResponseEvent>()
    _ = network.fetch(HostRequest(server.url())) { heard.add($0) }
    network.shutDown()
    network.shutDown()
    #expect(try await heard.wait(for: \.isOver).failure != nil)
    #expect(try await load(network, HostRequest(server.url())).failure != nil)
    let socket = Heard<SocketEvent>()
    _ = network.openSocket(url: server.url("/", "ws"), protocols: []) { socket.add($0) }
    _ = try await socket.wait(for: { $0.count == 1 })
  }

  @Test @MainActor func timeInTheBackgroundIsHeldWhileAReplyRuns() async throws {
    @MainActor final class Phone {
      var isAway = false
      var held: Set<Int> = []
      var asked = 0
      var over: (@MainActor @Sendable () -> Void)?
    }
    let phone = Phone()
    let time = BackgroundTime(
      .init(
        ask: { over in
          phone.asked += 1
          phone.held.insert(phone.asked)
          phone.over = over
          return phone.asked
        }, giveBack: { phone.held.remove($0) }, isInBackground: { phone.isAway }))
    func settle() async throws { try await Task.sleep(for: .milliseconds(20)) }
    time.enteredBackground()
    #expect(phone.asked == 0)
    time.entersForeground()
    time.begin()
    time.begin()
    try await settle()
    #expect(phone.asked == 0)
    phone.isAway = true
    time.enteredBackground()
    #expect(phone.held == [1])
    time.end()
    try await settle()
    #expect(phone.held == [1])
    time.end()
    try await settle()
    #expect(phone.held.isEmpty)
    time.begin()
    try await settle()
    #expect(phone.held == [2])
    phone.over?()
    #expect(phone.held.isEmpty)
    time.end()
    time.begin()
    try await settle()
    #expect(phone.held == [3])
    time.entersForeground()
    #expect(phone.held.isEmpty)
  }
}

extension SocketEvent {
  fileprivate var text: String {
    switch self {
    case .opened(let name): "opened \(name)"
    case .text(let text): "text \(text.count < 100 ? text : "of \(text.utf8.count)")"
    case .bytes(let bytes): "bytes \(bytes.count)"
    case .closed(let code, let reason, let clean): "closed \(code) \(reason) \(clean)"
    }
  }
}

struct SocketTests {
  private func talk(
    _ limits: URLSessionNetwork.Limits = .init(), protocols: [String] = [],
    _ serve: @escaping @Sendable (Peer) async throws -> Void,
    _ act: (any HostSocket, Heard<String>) async throws -> Void = { _, _ in }
  ) async throws -> [String] {
    let server = try await LocalServer(serve)
    let network = try network(server.url(), limits)
    let heard = Heard<String>()
    let socket = network.openSocket(url: server.url("/live", "ws"), protocols: protocols) {
      heard.add($0.text)
    }
    try await act(socket, heard)
    let all = try await heard.wait(for: { $0.last?.hasPrefix("closed") == true })
    try await Task.sleep(for: .milliseconds(50))
    #expect(heard.all == all)
    network.shutDown()
    return all
  }

  @Test func messagesCrossInOrder() async throws {
    let got = Heard<Peer.Frame>()
    let events = try await talk(protocols: ["a", "b"]) { peer in
      let head = try await peer.upgrade(["Sec-WebSocket-Protocol: b"])
      #expect(head.headers["sec-websocket-protocol"]?.contains("b") == true)
      #expect(head.path == "/live")
      for n in 0..<50 { try await peer.send(.text("\(n)")) }
      try await peer.send(.init(kind: 2, data: Data(count: 3)))
      while true {
        let frame = try await peer.frame()
        got.add(frame)
        if frame.kind == 8 { return try await peer.send(frame) }
      }
    } _: { socket, heard in
      _ = try await heard.wait(for: { $0.count == 52 })
      for n in 0..<50 { socket.send("\(n)") }
      socket.send(Data(count: 300_000))
      socket.close(code: 4001, reason: "done")
      socket.send("late")
      socket.close(code: 1000, reason: "")
    }
    #expect(events.first == "opened b")
    #expect(events[1..<51].elementsEqual((0..<50).map { "text \($0)" }))
    #expect(events[51...] == ["bytes 3", "closed 4001 done true"])
    // why: `closed` does not wait for the server, which may still be reading.
    let frames = try await got.wait(for: { $0.last?.kind == 8 })
    try #require(frames.count == 52)
    #expect(frames.prefix(50).elementsEqual((0..<50).map { .text("\($0)") }))
    #expect(frames[50] == .init(kind: 2, data: Data(count: 300_000)))
    #expect(frames[51] == .close(4001, "done"))
  }

  @Test(arguments: [(1000, ""), (1001, "away"), (1011, "é"), (3000, "own"), (4999, "last")])
  func theServersGoodbyeIsHeard(code: Int, reason: String) async throws {
    let answer = Heard<Peer.Frame>()
    let events = try await talk { peer in
      try await peer.upgrade()
      for n in 0..<20 { try await peer.send(.text("\(n)")) }
      try await peer.send(.close(UInt16(code), reason))
      answer.add(try await peer.frame())
    }
    #expect(events.count == 22)
    #expect(events.last == "closed \(code) \(reason) true")
    #expect(try await answer.wait(for: { !$0.isEmpty }).first?.kind == 8)
  }

  @Test func aGoodbyeWithNoCodeIs1005() async throws {
    let events = try await talk { peer in
      try await peer.upgrade()
      try await peer.send(.close(nil))
      _ = try await peer.frame()
    }
    #expect(events.last == "closed 1005  true")
  }

  @Test func ourGoodbyeWithNoCode() async throws {
    let got = Heard<Peer.Frame>()
    let events = try await talk { peer in
      try await peer.upgrade()
      let frame = try await peer.frame()
      got.add(frame)
      try await peer.send(frame)
    } _: { socket, heard in
      _ = try await heard.wait(for: { !$0.isEmpty })
      socket.close(code: nil, reason: "")
    }
    #expect(events.last == "closed 1000  true")
    // why: `closed` does not wait for the server, which may still be reading.
    #expect(try await got.wait(for: { !$0.isEmpty }) == [.close(1000)])
  }

  @Test func aBrokenConnectionIs1006() async throws {
    for isReset in [true, false] {
      let events = try await talk { peer in
        try await peer.upgrade()
        try await peer.send(.text("x"))
        try await Task.sleep(for: .milliseconds(50))
        if isReset { peer.reset() }
      }
      #expect(events == ["opened ", "text x", "closed 1006  false"])
    }
  }

  @Test func aRefusedSocketIs1006() async throws {
    let events = try await talk { peer in
      _ = try await peer.head()
      try await peer.reply("403 Forbidden")
    }
    #expect(events == ["closed 1006  false"])
    let network = try network("http://127.0.0.1/")
    for url in ["", "http://127.0.0.1/", "ws://127.0.0.1:1/", "ws://"] {
      let heard = Heard<String>()
      _ = network.openSocket(url: url, protocols: []) { heard.add($0.text) }
      #expect(try await heard.wait(for: { !$0.isEmpty }) == ["closed 1006  false"])
    }
    network.shutDown()
  }

  @Test func aGoodbyeBehindMessagesThatNeverLeaveIs1006() async throws {
    let events = try await talk(.init(goodbye: 0.5)) { peer in
      try await peer.upgrade()
      try await Task.sleep(for: .seconds(3))
    } _: { socket, heard in
      _ = try await heard.wait(for: { !$0.isEmpty })
      for _ in 0..<20 { socket.send(Data(count: 1 << 20)) }
      socket.close(code: 1000, reason: "")
    }
    #expect(events.last == "closed 1006  false")
  }

  @Test func aSocketThatIsClosedWhileItOpensIs1006() async throws {
    let events = try await talk { peer in
      _ = try await peer.head()
      await peer.waitForEnd()
    } _: { socket, _ in
      try await Task.sleep(for: .milliseconds(50))
      socket.close(code: 1000, reason: "")
    }
    #expect(events == ["closed 1006  false"])
  }

  @Test func bigMessagesCross() async throws {
    let size = 5 << 20
    let got = Heard<Int>()
    let events = try await talk { peer in
      try await peer.upgrade()
      try await peer.send(.text(String(repeating: "x", count: size)))
      got.add(try await peer.frame().data.count)
      try await peer.send(.close(1000))
      _ = try await peer.frame()
    } _: { socket, heard in
      _ = try await heard.wait(for: { $0.count == 2 })
      socket.send(Data(count: size))
    }
    #expect(events[1] == "text of \(size)")
    #expect(got.all == [size])
  }

  // why: `talk` waits about ten seconds for the end, and no limit but `ping` ends it that soon. A
  // tighter time here would fail on a busy machine, whose shared threads run late.
  @Test func aSilentConnectionIsFoundDead() async throws {
    let events = try await talk(.init(ping: 0.2)) { peer in
      try await peer.upgrade()
      await peer.waitForEnd()
    }
    #expect(events.last == "closed 1006  false")
  }

  @Test func aQuietConnectionThatAnswersLives() async throws {
    // why: This server shares its threads with every other test, so it may take seconds to answer.
    // Four questions take longer than the socket lives with no answer, and than `idle`.
    let events = try await talk(.init(idle: 5, ping: 1.5)) { peer in
      try await peer.upgrade()
      var answered = 0
      while answered < 4 {
        let frame = try await peer.frame()
        guard frame.kind == 9 else { continue }
        try await peer.send(.init(kind: 10, data: frame.data))
        answered += 1
      }
      try await peer.send(.text("still here"))
      try await peer.send(.close(1000))
      _ = try await peer.frame()
    }
    #expect(events == ["opened ", "text still here", "closed 1000  true"])
  }

  @Test func aDroppedSocketSaysNothing() async throws {
    let left = Heard<Bool>()
    let server = try await LocalServer { peer in
      try await peer.upgrade()
      await peer.waitForEnd()
      left.add(true)
    }
    let network = try network(server.url())
    let heard = Heard<String>()
    let socket = network.openSocket(url: server.url("/", "ws"), protocols: []) {
      heard.add($0.text)
    }
    _ = try await heard.wait(for: { !$0.isEmpty })
    socket.drop()
    socket.drop()
    socket.close(code: 1000, reason: "")
    _ = try await left.wait(for: { !$0.isEmpty })
    #expect(heard.all == ["opened "])
    network.shutDown()
  }
}
