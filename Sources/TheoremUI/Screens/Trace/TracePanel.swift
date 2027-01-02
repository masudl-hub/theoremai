import SwiftUI
import Theorem
import TheoremWire

extension View {
  /// Adds the trace beside the view where there is room, and over it on a phone, with a button that
  /// opens it. With `isOpen` the app has its own control, and the button does not show. It adds
  /// nothing while `iface` does not say that the profile records traces.
  public func theoremTrace(
    _ feed: TraceFeed, iface: Wire.ProfileInterface?, isOpen: Binding<Bool>? = nil
  ) -> some View {
    theoremTrace([feed], isRecorded: iface?.observability?.record == true, isOpen: isOpen)
  }

  /// The same for more than one feed, whose records show as one trace. With `hasRow` the button has
  /// a row of its own, for a view with controls in its top corner.
  func theoremTrace(
    _ feeds: [TraceFeed], isRecorded: Bool, isOpen: Binding<Bool>? = nil, hasRow: Bool = false
  ) -> some View {
    modifier(TraceBeside(feeds: feeds, isRecorded: isRecorded, isOpen: isOpen, hasRow: hasRow))
  }
}

private struct TraceBeside: ViewModifier {
  let feeds: [TraceFeed]
  let isRecorded: Bool
  let isOpen: Binding<Bool>?
  let hasRow: Bool
  @State private var isOpenHere = false
  @State private var width: CGFloat?
  @Environment(\.theoremTheme) private var theme

  func body(content: Content) -> some View {
    if isRecorded {
      GeometryReader { room in
        let isWide = room.size.width >= SidePanel<EmptyView, EmptyView>.wideWidth
        SidePanel(isOpen: open, width: $width, labels: labels) {
          if hasRow, isOpen == nil {
            VStack(alignment: .trailing, spacing: 0) {
              // The row stays while the trace is open, so the view below does not jump.
              if open.wrappedValue { opener.hidden() } else { opener }
              content.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
          } else {
            content.overlay(alignment: .topTrailing) {
              if isOpen == nil, !open.wrappedValue { opener }
            }
          }
        } panel: {
          // A sheet covers the app's own control, so there the trace always has a way out.
          FeedPane(
            feeds: feeds, hide: isOpen == nil || !isWide ? { open.wrappedValue = false } : nil)
        }
      }
    } else {
      content
    }
  }

  private var open: Binding<Bool> { isOpen ?? $isOpenHere }

  private var opener: some View {
    IconButton(.trace, label: labels.show) { open.wrappedValue = true }
      .background(
        theme.colors.card,
        in: RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
      )
      .padding(theme.space(2))
  }

  private var labels: SidePanelLabels {
    SidePanelLabels(
      name: words(.panelTraceName), show: words(.panelTraceShow), hide: words(.panelTraceHide),
      resize: words(.panelTraceResize))
  }
}

/// The trace of what the feeds hold, while they fill.
private struct FeedPane: View {
  let feeds: [TraceFeed]
  let hide: (() -> Void)?
  @State private var model = TraceModel()

  var body: some View {
    GeometryReader { room in
      TracePane(
        model: model, isWide: room.size.width >= SidePanel<EmptyView, EmptyView>.wideWidth
      ) {
        if let hide { IconButton(.trace, label: words(.panelTraceHide), action: hide) }
      }
      .frame(width: room.size.width, height: room.size.height, alignment: .top)
    }
    .follows(records, with: model)
  }

  private var records: [Wire.TraceRecord] {
    guard feeds.count > 1 else { return feeds.first?.records ?? [] }
    return feeds.flatMap(\.records).map { (began: began($0), record: $0) }.enumerated().sorted {
      ($0.element.began, $0.offset) < ($1.element.began, $1.offset)
    }.map(\.element.record)
  }

  private func began(_ record: Wire.TraceRecord) -> Double {
    record.spans.first.flatMap { Double($0.startTimeUnixNano) } ?? 0
  }
}
