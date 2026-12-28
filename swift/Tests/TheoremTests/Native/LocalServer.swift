import CryptoKit
import Foundation
import Network

/// A server on this machine that does with each connection just what a test says, so that it can
/// also misbehave.
final class LocalServer: Sendable {
  private let listener: NWListener
  let port: UInt16

  init(_ serve: @escaping @Sendable (Peer) async throws -> Void) async throws {
    let options = NWProtocolTCP.Options()
    options.noDelay = true
    let parameters = NWParameters(tls: nil, tcp: options)
    parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    let listener = try NWListener(using: parameters)
    self.listener = listener
    listener.newConnectionHandler = { connection in
      connection.start(queue: .global())
      let peer = Peer(connection)
      Task {
        do { try await serve(peer) } catch {}
        peer.finish()
      }
    }
    port = try await withCheckedThrowingContinuation { ready in
      listener.stateUpdateHandler = { state in
        switch state {
        case .ready:
          listener.stateUpdateHandler = nil
          ready.resume(returning: listener.port?.rawValue ?? 0)
        case .failed(let error):
          listener.stateUpdateHandler = nil
          ready.resume(throwing: error)
        default: break
        }
      }
      listener.start(queue: .global())
    }
  }

  deinit { listener.cancel() }

  func url(_ path: String = "/", _ scheme: String = "http") -> String {
    "\(scheme)://127.0.0.1:\(port)\(path)"
  }
}

/// One connection to a `LocalServer`. Used by one task at a time.
final class Peer: @unchecked Sendable {
  private let connection: NWConnection
  private var buffer = Data()

  init(_ connection: NWConnection) { self.connection = connection }

  struct Ended: Error {}

  struct Head {
    var method = ""
    var path = ""
    var headers: [String: String] = [:]
  }

  func send(_ data: Data) async throws {
    try await withCheckedThrowingContinuation { (sent: CheckedContinuation<Void, any Error>) in
      connection.send(
        content: data,
        completion: .contentProcessed { error in
          if let error { sent.resume(throwing: error) } else { sent.resume() }
        })
    }
  }

  func send(_ text: String) async throws { try await send(Data(text.utf8)) }

  /// Says that no more comes, and closes.
  func finish() {
    connection.send(
      content: nil, contentContext: .finalMessage, isComplete: true, completion: .idempotent)
    DispatchQueue.global().asyncAfter(deadline: .now() + 0.2) { [connection] in connection.cancel()
    }
  }

  /// Breaks the connection with a reset.
  func reset() { connection.forceCancel() }

  private func more() async throws {
    let data: Data = try await withCheckedThrowingContinuation { read in
      connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { data, _, _, error in
        if let data, !data.isEmpty {
          read.resume(returning: data)
        } else {
          read.resume(throwing: error ?? Ended())
        }
      }
    }
    buffer.append(data)
  }

  func read(_ count: Int) async throws -> Data {
    while buffer.count < count { try await more() }
    defer { buffer = Data(buffer.dropFirst(count)) }
    return Data(buffer.prefix(count))
  }

  /// Waits until the other side is gone.
  func waitForEnd() async { while (try? await more()) != nil { buffer = Data() } }

  func head() async throws -> Head {
    let end = Data("\r\n\r\n".utf8)
    while buffer.range(of: end) == nil { try await more() }
    guard let range = buffer.range(of: end) else { throw Ended() }
    let lines = String(decoding: buffer[..<range.lowerBound], as: UTF8.self)
      .components(separatedBy: "\r\n")
    buffer = Data(buffer[range.upperBound...])
    let first = lines[0].split(separator: " ")
    var head = Head(method: String(first[0]), path: String(first[1]))
    for line in lines.dropFirst() {
      let parts = line.split(separator: ":", maxSplits: 1)
      head.headers[parts[0].lowercased()] = parts[1].trimmingCharacters(in: .whitespaces)
    }
    return head
  }

  func body(_ head: Head) async throws -> Data {
    try await read(Int(head.headers["content-length"] ?? "0") ?? 0)
  }

  func reply(_ status: String = "200 OK", _ headers: [String] = [], _ body: String = "")
    async throws
  {
    let lines =
      ["HTTP/1.1 \(status)", "Connection: close", "Content-Length: \(body.utf8.count)"] + headers
    try await send(lines.joined(separator: "\r\n") + "\r\n\r\n" + body)
  }

  /// The head of a reply that goes on, for `chunk`.
  func stream(_ headers: [String] = ["Content-Type: text/event-stream"]) async throws {
    let lines = ["HTTP/1.1 200 OK", "Connection: close", "Transfer-Encoding: chunked"] + headers
    try await send(lines.joined(separator: "\r\n") + "\r\n\r\n")
  }

  func chunk(_ text: String) async throws {
    try await send("\(String(text.utf8.count, radix: 16))\r\n\(text)\r\n")
  }

  // MARK: WebSocket

  struct Frame: Equatable {
    var kind: UInt8
    var data: Data
    static func text(_ text: String) -> Frame { Frame(kind: 1, data: Data(text.utf8)) }
    static func close(_ code: UInt16?, _ reason: String = "") -> Frame {
      let code = code.map { Data([UInt8($0 >> 8), UInt8($0 & 255)]) } ?? Data()
      return Frame(kind: 8, data: code + Data(reason.utf8))
    }
  }

  @discardableResult
  func upgrade(_ headers: [String] = []) async throws -> Head {
    let head = try await head()
    let key = (head.headers["sec-websocket-key"] ?? "") + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
    let accept = Data(Insecure.SHA1.hash(data: Data(key.utf8))).base64EncodedString()
    let lines =
      [
        "HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade",
        "Sec-WebSocket-Accept: \(accept)",
      ] + headers
    try await send(lines.joined(separator: "\r\n") + "\r\n\r\n")
    return head
  }

  func send(_ frame: Frame) async throws {
    var bytes = Data([0x80 | frame.kind])
    let count = frame.data.count
    if count < 126 {
      bytes.append(UInt8(count))
    } else if count < 65536 {
      bytes.append(contentsOf: [126, UInt8(count >> 8), UInt8(count & 255)])
    } else {
      bytes.append(127)
      bytes.append(contentsOf: (0..<8).reversed().map { UInt8((count >> ($0 * 8)) & 255) })
    }
    try await send(bytes + frame.data)
  }

  /// The next whole message, a ping and a goodbye among them.
  func frame() async throws -> Frame {
    var whole: Frame?
    while true {
      let start = try await read(2)
      var count = Int(start[1] & 127)
      if count > 125 {
        count = try await read(count == 126 ? 2 : 8).reduce(0) { $0 << 8 | Int($1) }
      }
      let mask = [UInt8](try await read(4))
      var data = [UInt8](try await read(count))
      for at in data.indices { data[at] ^= mask[at & 3] }
      let kind = start[0] & 15
      if kind > 7 { return Frame(kind: kind, data: Data(data)) }
      whole = Frame(kind: whole?.kind ?? kind, data: (whole?.data ?? Data()) + data)
      if start[0] & 0x80 != 0, let whole { return whole }
    }
  }
}
