import Foundation

/// The network of one engine, on a `URLSession` of its own. It is of no use after `shutDown`.
final class URLSessionNetwork: HostNetwork {
  struct Limits: Sendable {
    /// How long a reply may say nothing. The client watches a stream's own keep-alive and gives up
    /// far sooner; this ends what it does not watch.
    var idle: TimeInterval = 300
    /// The system's own limit is 1 MiB, less than one long reply of a voice model.
    var messageBytes = 64 << 20
    /// How often a socket is asked whether it still lives. The second question that finds no answer
    /// ends it.
    var ping: TimeInterval = 15
    /// How long a goodbye may wait for the messages before it to go out.
    var goodbye: TimeInterval = 5
  }

  private let router: TaskRouter
  private let session: URLSession
  private let baseURL: URL
  private let limits: Limits
  private let background: BackgroundTime

  /// `cookies` keeps what replies set and gives it to requests that may send it.
  init(
    baseURL: URL, limits: Limits = Limits(), cookies: HTTPCookieStorage? = .shared,
    background: BackgroundTime = .ofTheApp
  ) {
    self.baseURL = baseURL
    self.limits = limits
    self.background = background
    let configuration = URLSessionConfiguration.default
    configuration.httpCookieStorage = cookies
    configuration.urlCache = nil
    configuration.urlCredentialStorage = nil
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    configuration.timeoutIntervalForRequest = limits.idle
    // why: Over HTTP/1.1 each open stream holds a connection, and six of them would block the rest.
    configuration.httpMaximumConnectionsPerHost = 32
    router = TaskRouter()
    let deliveries = OperationQueue()
    deliveries.maxConcurrentOperationCount = 1
    deliveries.underlyingQueue = router.queue
    session = URLSession(configuration: configuration, delegate: router, delegateQueue: deliveries)
  }

  func fetch(
    _ request: HostRequest, tell: @escaping @Sendable (ResponseEvent) -> Void
  ) -> any Running {
    let fetch = Fetch(
      request, sentFrom: baseURL, router: router, background: background, tell: tell)
    router.queue.async { [session] in fetch.start(in: session) }
    return fetch
  }

  func openSocket(
    url: String, protocols: [String], tell: @escaping @Sendable (SocketEvent) -> Void
  ) -> any HostSocket {
    let socket = Socket(limits: limits, router: router, tell: tell)
    router.queue.async { [session] in socket.open(url, protocols: protocols, in: session) }
    return socket
  }

  func shutDown() {
    router.queue.async { [router, session] in
      router.isOpen = false
      session.invalidateAndCancel()
    }
  }
}

/// What a `URLSession` says of one task. Called on the router's queue.
protocol TaskListener: AnyObject {
  func redirect(to request: URLRequest) -> URLRequest?
  func received(_ response: URLResponse)
  func received(_ data: Data)
  func opened(_ name: String?)
  func closed(_ code: URLSessionWebSocketTask.CloseCode, _ reason: Data?)
  func completed(_ error: (any Error)?)
}

extension TaskListener {
  /// A WebSocket follows no redirect, as in a browser.
  func redirect(to request: URLRequest) -> URLRequest? { nil }
  func received(_ response: URLResponse) {}
  func received(_ data: Data) {}
  func opened(_ name: String?) {}
  func closed(_ code: URLSessionWebSocketTask.CloseCode, _ reason: Data?) {}
}

/// Takes what a session says to the task that it is about.
///
/// why unchecked: `NSObject` is not `Sendable`. The two variables are used on `queue` only, on which
/// the session calls its delegate.
final class TaskRouter: NSObject, URLSessionDataDelegate, URLSessionWebSocketDelegate,
  @unchecked Sendable
{
  let queue = DispatchQueue(
    label: "theorem.network", qos: .userInitiated, autoreleaseFrequency: .workItem)
  private var listeners: [Int: any TaskListener] = [:]
  /// invariant: A session that was invalidated raises an exception when it is asked for a task.
  var isOpen = true

  func start(_ task: URLSessionTask, _ listener: any TaskListener) {
    dispatchPrecondition(condition: .onQueue(queue))
    listeners[task.taskIdentifier] = listener
    task.resume()
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(listeners[task.taskIdentifier]?.redirect(to: request))
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    listeners[dataTask.taskIdentifier]?.received(response)
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    listeners[dataTask.taskIdentifier]?.received(data)
  }

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didOpenWithProtocol name: String?
  ) {
    listeners[webSocketTask.taskIdentifier]?.opened(name)
  }

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didCloseWith code: URLSessionWebSocketTask.CloseCode, reason: Data?
  ) {
    listeners[webSocketTask.taskIdentifier]?.closed(code, reason)
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?
  ) {
    listeners.removeValue(forKey: task.taskIdentifier)?.completed(error)
  }
}

extension URL {
  /// The scheme, host and port, as the Fetch standard compares them. Nil for one with no host.
  var origin: String? {
    guard let scheme = scheme?.lowercased(), let host = host()?.lowercased() else { return nil }
    let port = port ?? (scheme == "https" || scheme == "wss" ? 443 : 80)
    return "\(scheme)://\(host):\(port)"
  }
}
