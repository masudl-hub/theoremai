import Foundation

#if canImport(UIKit)
  import UIKit
#endif

/// Asks iOS for time to go on in the background while a reply runs. iOS gives about 30 seconds, and
/// suspends the app after that.
///
/// The time is asked for when the app leaves the screen, not with each request: iOS warns of an app
/// that holds it for longer than it needs.
@MainActor
final class BackgroundTime {
  /// What the system does for this.
  struct System: Sendable {
    /// Asks for time, and calls what it is given when that runs out. Nil when there is none.
    var ask: @MainActor @Sendable (_ over: @escaping @MainActor @Sendable () -> Void) -> Int?
    var giveBack: @MainActor @Sendable (Int) -> Void
    var isInBackground: @MainActor @Sendable () -> Bool
  }

  /// That of this app. A Mac app and an app extension have none.
  nonisolated static let ofTheApp = BackgroundTime(app)

  private let system: System?
  private var running = 0
  private var held: Int?
  private var isWatching = false

  nonisolated init(_ system: System?) { self.system = system }

  /// A reply starts. Called on any thread.
  nonisolated func begin() {
    onMain { time in
      time.running += 1
      time.watch()
      if time.system?.isInBackground() == true { time.hold() }
    }
  }

  /// A reply is over. Called on any thread.
  nonisolated func end() {
    onMain { time in
      time.running -= 1
      if time.running == 0 { time.release() }
    }
  }

  func enteredBackground() {
    if running > 0 { hold() }
  }

  func entersForeground() { release() }

  private nonisolated func onMain(_ run: @escaping @MainActor @Sendable (BackgroundTime) -> Void) {
    guard system != nil else { return }
    // why: A `Task` for each would not keep their order.
    DispatchQueue.main.async { MainActor.assumeIsolated { run(self) } }
  }

  private func hold() {
    guard held == nil, let system else { return }
    held = system.ask { [weak self] in self?.release() }
  }

  /// invariant: The system ends an app that does not give the time back when it is over.
  private func release() {
    guard let id = held else { return }
    held = nil
    system?.giveBack(id)
  }

  private func watch() {
    guard !isWatching else { return }
    isWatching = true
    #if os(iOS)
      let center = NotificationCenter.default
      center.addObserver(
        forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil
      ) { [weak self] _ in MainActor.assumeIsolated { self?.enteredBackground() } }
      center.addObserver(
        forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil
      ) { [weak self] _ in MainActor.assumeIsolated { self?.entersForeground() } }
    #endif
  }

  private nonisolated static var app: System? {
    #if os(iOS)
      guard !Bundle.main.bundlePath.hasSuffix(".appex") else { return nil }
      return System(
        ask: { over in
          let id = UIApplication.shared.beginBackgroundTask(withName: "Theorem reply") {
            MainActor.assumeIsolated { over() }
          }
          return id == .invalid ? nil : id.rawValue
        },
        giveBack: {
          UIApplication.shared.endBackgroundTask(UIBackgroundTaskIdentifier(rawValue: $0))
        },
        isInBackground: { UIApplication.shared.applicationState == .background })
    #else
      return nil
    #endif
  }
}
