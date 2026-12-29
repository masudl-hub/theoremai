import SwiftUI

/// The parts of `TheoremLive` that an app can change.
public struct TheoremLiveSlots {
  /// What shows before a call.
  public var landing = LiveSlot.standard
  /// The profile's handle and the call's state.
  public var header = LiveSlot.standard
  /// The call's failure, and that its session ended.
  public var notices = LiveSlot.standard
  public var waveform = LiveSlot.standard
  /// The captions beside the call. `nothing` also takes away the control that opens them.
  public var captions = LiveSlot.standard
  /// The sheet for a tool that waits for the person. With `nothing`, answer it with
  /// `LiveCallController.resolveGate(_:)`.
  public var gate = LiveSlot.standard
  public var controls = LiveControlsSlot.standard
  var pin: (@MainActor (LiveCallController) -> AnyView)?

  public init() {}

  /// Puts a view between the wave and the controls, where Theorem draws nothing.
  public mutating func pin<Content: View>(
    @ViewBuilder _ content: @escaping @MainActor (LiveCallController) -> Content
  ) {
    pin = { AnyView(content($0)) }
  }
}

/// A whole screen for live calls: the start, the call with its wave and controls, its captions, and
/// the tools that ask. The app owns the call, so the call goes on when this view goes away. Call
/// `LiveCallController.close()` when the call is not needed any more.
public struct TheoremLive: View {
  private let call: LiveCallController
  private let slots: TheoremLiveSlots
  private let video: LiveVideoOptions
  private let isTraceOpen: Binding<Bool>?
  private let captionsStartOpen: Bool
  private let toolMedia: Client.ToolMediaShown
  private let media: ToolMediaAddresses?
  private let onMinimize: (() -> Void)?
  @State private var isCaptionsOpen: Bool?
  @State private var captionsWidth: CGFloat?
  @State private var traces = TraceFeed()
  @State private var tracesSeen = 0
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - video: how the camera is drawn, and what is drawn over it.
  ///   - isTraceOpen: whether the trace is open, for an app with a control of its own.
  ///   - captionsStartOpen: whether the captions are open when a call starts. In a narrow place,
  ///     such as a phone, they are a sheet and always start closed.
  ///   - onMinimize: makes the call small, such as a `LiveCallTile`. Without it there is no control.
  public init(
    _ call: LiveCallController, slots: TheoremLiveSlots = TheoremLiveSlots(),
    video: LiveVideoOptions = LiveVideoOptions(), isTraceOpen: Binding<Bool>? = nil,
    captionsStartOpen: Bool = true, toolMedia: Client.ToolMediaShown = .sent,
    media: ToolMediaAddresses? = nil, onMinimize: (() -> Void)? = nil
  ) {
    self.call = call
    self.slots = slots
    self.video = video
    self.isTraceOpen = isTraceOpen
    self.captionsStartOpen = captionsStartOpen
    self.toolMedia = toolMedia
    self.media = media
    self.onMinimize = onMinimize
  }

  public var body: some View {
    GeometryReader { room in
      content(isWide: room.size.width >= SidePanel<EmptyView, EmptyView>.wideWidth)
        .frame(width: room.size.width, height: room.size.height)
    }
    .theoremTrace(traces, iface: call.settings.iface, isOpen: isTraceOpen)
    .background(theme.colors.body)
    .theoremSurface(toolMedia: toolMedia, media: media)
    .onChange(of: call.state.traces.count, initial: true) { keepTraces() }
    .task(id: ObjectIdentifier(call)) { call.follow() }
  }

  @ViewBuilder private func content(isWide: Bool) -> some View {
    if !call.state.callStarted {
      slots.landing.fill(call) { LiveLanding(call: call) }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else if slots.captions.isNothing {
      stage(showsCamera: true, captions: nil).overlay { gate }
    } else {
      let isOpen = Binding {
        isCaptionsOpen ?? (isWide && captionsStartOpen)
      } set: {
        isCaptionsOpen = $0
      }
      SidePanel(
        isOpen: isOpen, width: $captionsWidth,
        labels: SidePanelLabels(
          name: words(.panelCaptionsName), show: words(.panelCaptionsShow),
          hide: words(.panelCaptionsHide), resize: words(.panelCaptionsResize))
      ) {
        stage(showsCamera: !isWide || !isOpen.wrappedValue, captions: isOpen)
          .overlay { if isWide || !isOpen.wrappedValue { gate } }
      } panel: {
        slots.captions.fill(call) {
          LiveCaptionsPanel(call) {
            if isWide, call.state.isVideoOn { LiveVideoPreview(call, options: video) }
          }
        }
        // A view under a sheet cannot open a second one.
        .overlay { if !isWide { gate } }
      }
    }
  }

  private var gate: some View { slots.gate.fill(call) { LiveToolGateDialog(call) } }

  private func stage(showsCamera: Bool, captions: Binding<Bool>?) -> some View {
    LiveStage(
      call: call, slots: slots, video: video, showsCamera: showsCamera, captions: captions,
      onMinimize: onMinimize)
  }

  private func keepTraces() {
    let all = call.state.traces
    if all.count < tracesSeen {
      traces = TraceFeed()
      tracesSeen = 0
    }
    for record in all.dropFirst(tracesSeen) { traces.push(record) }
    tracesSeen = all.count
  }
}
