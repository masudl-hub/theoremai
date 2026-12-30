import Observation
import TheoremWire

/// The trace records that a host sent back, as the trace screens show them.
@MainActor @Observable public final class TraceFeed {
  public private(set) var records: [Wire.TraceRecord]

  /// Give it `records` to show a recording.
  public init(_ records: [Wire.TraceRecord] = []) { self.records = records }

  public func push(_ record: Wire.TraceRecord) { records.append(record) }
}
