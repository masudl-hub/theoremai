import SwiftUI
import TheoremWire

/// Taking photos and videos on another device, for the composer to offer beside this device's files.
struct AnotherDeviceCaptureSheet: View {
  init(_ start: @escaping @Sendable () async throws -> AnotherDeviceStart, host: any AnotherDeviceCaptureHost, connection: HostConnection, onFiles: @escaping @MainActor ([ClientFile]) -> Void, onClose: @escaping @MainActor () -> Void) {}
  var body: some View { EmptyView() }
}
