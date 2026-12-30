import Foundation

/// One WebSocket.
///
/// probed December 28, 2026: The system does not wait for the answer to our goodbye, so `closed`
/// then has our own code and is clean whether or not the other side answers.
///
/// why unchecked: Its variables are used on the router's queue only.
final class Socket: HostSocket, TaskListener, @unchecked Sendable {
  private let limits: URLSessionNetwork.Limits
  private let router: TaskRouter
  private var tell: (@Sendable (SocketEvent) -> Void)?
  private var task: URLSessionWebSocketTask?
  private var isOpen = false
  /// How many messages the system has not taken yet.
  private var sending = 0
  private var goodbye: (code: URLSessionWebSocketTask.CloseCode, reason: Data?)?
  private var isLeaving = false
  private var heardGoodbye: (code: Int, reason: String)?
  /// `closed` waits for both: the last message may come after the system says that all is over.
  private var hasReadAll = false
  private var isCompleted = false
  private var missedPings = 0
  private var pinger: (any DispatchSourceTimer)?

  init(
    limits: URLSessionNetwork.Limits, router: TaskRouter,
    tell: @escaping @Sendable (SocketEvent) -> Void
  ) {
    self.limits = limits
    self.router = router
    self.tell = tell
  }

  func open(_ address: String, protocols: [String], in session: URLSession) {
    guard tell != nil else { return }
    guard router.isOpen, let url = URL(string: address), url.origin != nil,
      ["ws", "wss"].contains(url.scheme?.lowercased())
    else { return finish() }
    let task = session.webSocketTask(with: url, protocols: protocols)
    task.maximumMessageSize = limits.messageBytes
    self.task = task
    router.start(task, self)
    read(task)
  }

  // MARK: What the core asks for

  func send(_ text: String) { send(.string(text)) }
  func send(_ bytes: Data) { send(.data(bytes)) }

  private func send(_ message: URLSessionWebSocketTask.Message) {
    router.queue.async { [self] in
      guard let task, goodbye == nil, !isLeaving else { return }
      sending += 1
      task.send(message) { [self] _ in
        router.queue.async { [self] in
          sending -= 1
          missedPings = 0
          leaveWhenSent()
        }
      }
    }
  }

  func close(code: Int?, reason: String) {
    router.queue.async { [self] in
      guard task != nil, goodbye == nil, !isLeaving else { return }
      let code = URLSessionWebSocketTask.CloseCode(rawValue: code ?? 1000) ?? .normalClosure
      goodbye = (code, reason.isEmpty ? nil : Data(reason.utf8))
      // why: A socket that is still opening has nobody to say goodbye to.
      guard isOpen else {
        isLeaving = true
        task?.cancel()
        return
      }
      leaveWhenSent()
      router.queue.asyncAfter(deadline: .now() + limits.goodbye) { [weak self] in
        self?.task?.cancel()
      }
    }
  }

  func drop() {
    router.queue.async { [self] in
      tell = nil
      task?.cancel()
      end()
    }
  }

  /// why: The system throws away what it has not sent when it is told to close.
  private func leaveWhenSent() {
    guard let goodbye, sending == 0, !isLeaving, let task else { return }
    isLeaving = true
    task.cancel(with: goodbye.code, reason: goodbye.reason)
  }

  // MARK: What the connection says

  private func read(_ task: URLSessionWebSocketTask) {
    task.receive { [weak self] result in
      guard let self else { return }
      router.queue.async { [self] in
        switch result {
        case .success(let message):
          missedPings = 0
          switch message {
          case .string(let text): tell?(.text(text))
          case .data(let bytes): tell?(.bytes(bytes))
          @unknown default: break
          }
          read(task)
        case .failure:
          hasReadAll = true
          finishWhenOver()
        }
      }
    }
  }

  func opened(_ name: String?) {
    isOpen = true
    tell?(.opened(protocol: name ?? ""))
    ping()
  }

  func closed(_ code: URLSessionWebSocketTask.CloseCode, _ reason: Data?) {
    heardGoodbye = (code.rawValue, reason.map { String(decoding: $0, as: UTF8.self) } ?? "")
  }

  func completed(_ error: (any Error)?) {
    isCompleted = true
    finishWhenOver()
  }

  private func finishWhenOver() {
    if hasReadAll && isCompleted { finish() }
  }

  private func finish() {
    let tell = tell
    self.tell = nil
    end()
    if let heardGoodbye {
      tell?(.closed(code: heardGoodbye.code, reason: heardGoodbye.reason, clean: true))
    } else {
      tell?(.closed(code: 1006, reason: "", clean: false))
    }
  }

  private func end() {
    pinger?.cancel()
    pinger = nil
    task = nil
  }

  /// why: A phone that changes networks may never hear that a quiet connection is gone.
  private func ping() {
    let pinger = DispatchSource.makeTimerSource(queue: router.queue)
    pinger.schedule(deadline: .now() + limits.ping, repeating: limits.ping)
    pinger.setEventHandler { [weak self] in
      guard let self, let task else { return }
      guard missedPings < 2 else {
        task.cancel()
        return
      }
      missedPings += 1
      task.sendPing { [weak self] error in
        guard error == nil, let self else { return }
        router.queue.async { [self] in missedPings = 0 }
      }
    }
    self.pinger = pinger
    pinger.resume()
  }
}
