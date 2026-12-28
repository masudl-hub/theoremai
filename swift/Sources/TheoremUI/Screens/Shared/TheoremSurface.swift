import SwiftUI

extension View {
  /// What Theorem's screens draw with, for an app that places the parts of a screen by itself.
  /// `TheoremChat` and the other whole screens have it already.
  ///
  /// - Parameters:
  ///   - toolMedia: which files of tools show: those sent to the person, or also those that only the
  ///     model read.
  ///   - media: the addresses of files that tools name. Keep it in a `@State`.
  public func theoremSurface(
    toolMedia: Client.ToolMediaShown = .sent, media: ToolMediaAddresses? = nil
  ) -> some View {
    modifier(TheoremSurface(shown: toolMedia, addresses: media))
  }
}

private struct TheoremSurface: ViewModifier {
  let shown: Client.ToolMediaShown
  let addresses: ToolMediaAddresses?

  func body(content: Content) -> some View {
    content
      .environment(\.theoremInkWave, SharedWave.heights)
      .environment(\.toolMediaShown, shown)
      .environment(\.toolMediaAddresses, addresses)
      .environment(\.locale, Formats.locale)
  }
}

/// The wave of the shared core. The bars of one frame come from one answer of it.
@MainActor enum SharedWave {
  private static var phases: [Int: [Double]] = [:]

  static let heights: InkWaveHeights = { frame in
    let start = phases[frame.count] ?? shared([]) { try Client.inkWavePhases(Double(frame.count)) }
    phases[frame.count] = start
    let (input, output) = (frame.levels.input, frame.levels.output)
    return shared(Array(repeating: 0, count: frame.count)) {
      let driver = try Client.inkWaveDriver(
        Client.InkWaveStatus(rawValue: frame.status.rawValue), toolActive: frame.isToolActive,
        inputLevel: input, outputLevel: output, frozen: frame.isFrozen)
      return try Client.computeInkBarTargets(
        phases: start, timeMs: frame.milliseconds, driver: driver, inputLevel: input,
        outputLevel: output, frozen: frame.isFrozen)
    }
  }
}
