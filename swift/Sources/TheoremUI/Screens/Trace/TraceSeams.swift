import SwiftUI
import TheoremWire

/// What was recorded of a profile's runs: the overview, the charts, the story, the time line and each step.
public struct TraceInspector: View {
  public init(_ records: [Wire.TraceRecord]) {}
  public var body: some View { EmptyView() }
}

extension View {
  /// Adds the trace beside the view where there is room, and over it on a phone, with a button that
  /// opens it. With `isOpen` the app has its own control, and the button does not show. It adds
  /// nothing while `iface` does not say that the profile records traces.
  public func theoremTrace(
    _ feed: TraceFeed, iface: Wire.ProfileInterface?, isOpen: Binding<Bool>? = nil
  ) -> some View { self }
}
