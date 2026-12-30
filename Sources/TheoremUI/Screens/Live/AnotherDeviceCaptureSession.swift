import Observation
import SwiftUI

/// The session of a composer with another device that takes photos and videos for it. The composer
/// keeps it in a `@State`, so that a connected device goes on sending after the sheet closes. It
/// ends when the composer goes away.
@MainActor @Observable
public final class AnotherDeviceCaptureSession {
  @ObservationIgnored private let connection: HostConnection
  @ObservationIgnored private let host: any AnotherDeviceCaptureHost
  /// Takes each photo and video, as the composer takes a picked file.
  @ObservationIgnored public var onFile: @MainActor @Sendable (ClientFile) -> Void
  private var run: AnotherDeviceCapture?

  public init(
    _ connection: HostConnection, host: any AnotherDeviceCaptureHost,
    onFile: @escaping @MainActor @Sendable (ClientFile) -> Void = { _ in }
  ) {
    self.connection = connection
    self.host = host
    self.onFile = onFile
  }

  /// Where the session stands, or nil while none runs.
  public var view: Client.AnotherDeviceCaptureView? {
    run.map { $0.state.view ?? .starting }
  }

  /// Whether a device is connected, and can send.
  public var isConnected: Bool {
    if case .connected = view { true } else { false }
  }

  /// Starts a session with a new code. One that runs ends.
  public func start() {
    let next = AnotherDeviceCapture(connection, host: host) { [weak self] file in
      self?.onFile(file)
    }
    next.follow()
    run = next
  }

  /// Ends the session, if one runs.
  public func stop() { run = nil }

  /// Lets the device that asks send files.
  public func connect() { run?.connect() }

  /// Turns the device that asks away.
  public func decline() { run?.decline() }
}
