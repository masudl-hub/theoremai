import Foundation

/// One request and its reply.
///
/// probed December 28, 2026: The system holds back the first 512 bytes of a reply that is
/// `text/plain` or has no type, unless its `x-content-type-options` is `nosniff`.
///
/// why unchecked: Its variables are used on the router's queue only.
final class Fetch: Running, TaskListener, @unchecked Sendable {
  private let request: HostRequest
  private let base: URL
  private let router: TaskRouter
  private let background: BackgroundTime
  private var tell: (@Sendable (ResponseEvent) -> Void)?
  private var task: URLSessionTask?
  private var hasHead = false
  private var from: URL?

  init(
    _ request: HostRequest, sentFrom base: URL, router: TaskRouter, background: BackgroundTime,
    tell: @escaping @Sendable (ResponseEvent) -> Void
  ) {
    self.request = request
    self.base = base
    self.router = router
    self.background = background
    self.tell = tell
  }

  func start(in session: URLSession) {
    guard tell != nil else { return }
    guard router.isOpen else { return finish(.fail("The client core was shut down")) }
    guard let url = URL(string: request.url), url.origin != nil,
      ["http", "https"].contains(url.scheme?.lowercased())
    else { return finish(.fail("\(request.url) is not an address of the web")) }
    var asked = URLRequest(url: url)
    asked.httpMethod = request.method
    for (name, value) in request.headers { asked.addValue(value, forHTTPHeaderField: name) }
    asked.httpShouldHandleCookies = mayUseCookies(url)
    asked.httpBody = request.body
    // why: The system calls a body with no type a web form.
    if request.body != nil, asked.value(forHTTPHeaderField: "content-type") == nil {
      asked.setValue("application/octet-stream", forHTTPHeaderField: "content-type")
    }
    from = url
    let task = session.dataTask(with: asked)
    self.task = task
    background.begin()
    router.start(task, self)
  }

  func stop() {
    router.queue.async { [self] in
      tell = nil
      task?.cancel()
    }
  }

  private func finish(_ event: ResponseEvent) {
    let tell = tell
    self.tell = nil
    tell?(event)
  }

  private func mayUseCookies(_ url: URL) -> Bool {
    switch request.credentials {
    case .include: true
    case .omit: false
    case .sameOrigin: url.origin == base.origin
    }
  }

  func redirect(to next: URLRequest) -> URLRequest? {
    guard let url = next.url, ["http", "https"].contains(url.scheme?.lowercased()) else {
      return nil
    }
    var next = next
    let isSameOrigin = url.origin == from?.origin
    if !isSameOrigin {
      // why: A browser asks the other origin first. Here nothing does, so what the app gave for its
      // own host, the body included, stays there.
      guard ["GET", "HEAD"].contains(next.httpMethod ?? "GET") else { return nil }
      for (name, _) in request.headers where !Self.isForAnyone(name) {
        next.setValue(nil, forHTTPHeaderField: name)
      }
    }
    next.httpShouldHandleCookies = mayUseCookies(url)
    // why: The system drops this header on every redirect, the Fetch standard on one that leaves
    // the origin.
    let given = isSameOrigin ? request.headers.first { $0.name == "authorization" }?.value : nil
    next.setValue(given, forHTTPHeaderField: "authorization")
    if isSameOrigin { from = url } else { from = nil }
    return next
  }

  /// The headers that the Fetch standard sends to any origin without asking it.
  private static func isForAnyone(_ name: String) -> Bool {
    ["accept", "accept-language", "content-language", "content-type"].contains(name.lowercased())
  }

  func received(_ response: URLResponse) {
    guard !hasHead, let response = response as? HTTPURLResponse else { return }
    hasHead = true
    let headers = response.allHeaderFields.compactMap { name, value -> (String, String)? in
      guard let name = (name as? String)?.lowercased(), let value = value as? String,
        name != "set-cookie", name != "set-cookie2"
      else { return nil }
      return (name, value)
    }
    tell?(
      .head(
        ResponseHead(
          status: response.statusCode, statusText: "", headers: headers.sorted { $0.0 < $1.0 },
          url: response.url?.absoluteString ?? request.url)))
  }

  func received(_ data: Data) {
    if !data.isEmpty { tell?(.chunk(data)) }
  }

  func completed(_ error: (any Error)?) {
    background.end()
    task = nil
    if let error {
      finish(.fail(error.localizedDescription))
    } else {
      finish(hasHead ? .end : .fail("The reply is not one of HTTP"))
    }
  }
}
