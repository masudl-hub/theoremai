import SwiftUI
import TheoremWire

/// The parts of `LiveCallTile` that an app can change.
public struct LiveCallTileSlots {
  /// The camera, or the wave while the camera is off.
  public var media = LiveSlot.standard
  /// How long the call has run, or its state or step.
  public var time = LiveSlot.standard
  public var notices = LiveSlot.standard
  /// The sheet for a tool that waits for the person.
  public var gate = LiveSlot.standard
  public var controls = LiveControlsSlot.standard
  public init() {}
}

/// A small view of a call that is on, for the other screens of an app. It is as wide as the app
/// makes it, and the app places it.
public struct LiveCallTile: View {
  private let call: LiveCallController
  private let slots: LiveCallTileSlots
  private let video: LiveVideoOptions
  private let showsSteps: Bool
  private let onExpand: (() -> Void)?
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - showsSteps: whether the step of a tool takes the time's place while it runs.
  ///   - onExpand: opens the call in full. Without it the tile cannot be pressed.
  public init(
    _ call: LiveCallController, slots: LiveCallTileSlots = LiveCallTileSlots(),
    video: LiveVideoOptions = LiveVideoOptions(), showsSteps: Bool = true,
    onExpand: (() -> Void)? = nil
  ) {
    self.call = call
    self.slots = slots
    self.video = video
    self.showsSteps = showsSteps
    self.onExpand = onExpand
  }

  public var body: some View {
    card
      .overlay { slots.gate.fill(call) { LiveToolGateDialog(call) } }
      .theoremSurface()
      .task(id: ObjectIdentifier(call)) { call.follow() }
  }

  @ViewBuilder private var card: some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius.container, style: .circular)
    let drawn =
      content
      .clipShape(shape)
      .background { shape.fill(theme.colors.card).themeShadow(theme.shadows.high) }
      .contentShape(shape)
      .accessibilityElement(children: .contain)
    if let onExpand {
      // The card is not a button for VoiceOver: its own expand control is.
      drawn.onTapGesture(perform: onExpand)
    } else {
      drawn
    }
  }

  private var content: some View {
    VStack(spacing: 0) {
      slots.media.fill(call) {
        if call.state.isVideoOn {
          LiveVideoPreview(call, options: video)
        } else {
          Color.clear
            .aspectRatio(video.aspectRatio, contentMode: .fit)
            .overlay { LiveWave(call: call, shape: .pill).padding(.vertical, theme.space(4)) }
        }
      }
      VStack(spacing: theme.space(2)) {
        HStack(spacing: theme.space(1)) {
          slots.time.fill(call) { LiveTileTime(call: call, showsSteps: showsSteps) }
            .frame(maxWidth: .infinity, alignment: .leading)
          slots.controls.fill(call, controls)
        }
        slots.notices.fill(call) { LiveNotices(call) }
      }
      .padding(theme.space(2))
    }
  }

  private var controls: [LiveControl] {
    Client.LiveControlIdsHas(minimize: false, captions: false, expand: onExpand != nil)
      .ids(voice: call.state.voiceAvailable, video: false)
      .map { LiveControl(id: $0, view: AnyView(control($0))) }
  }

  @ViewBuilder private func control(_ id: LiveControlID) -> some View {
    switch id {
    case .mic: LiveMicToggle(call)
    case .call: LiveEndButton(call: call)
    case .expand:
      if let onExpand {
        CallButton(icon: .expandCall, label: words(.liveExpand), action: onExpand)
      }
    case .video, .snapshot, .minimize, .captions: EmptyView()
    }
  }
}

private struct LiveTileTime: View {
  let call: LiveCallController
  let showsSteps: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let state = call.state
    let step: String? =
      showsSteps
      ? shared(nil) {
        try Client.liveStepLabel(
          state.liveState, tool: state.activeTool, held: state.heldStep,
          labelCase: TheoremLabels.shared.toolLabelCase)
      } : nil
    let since: Double? = shared(nil) {
      try Client.liveClockStart(
        Client.LiveClockStartCall(
          sessionActive: state.sessionActive, connectedAt: state.connectedAt), step: step)
    }
    Group {
      if let since {
        TimelineView(.periodic(from: Date(timeIntervalSince1970: since / 1000), by: 1)) { at in
          Text(
            verbatim: shared("") {
              try Client.liveDuration(max(0, at.date.timeIntervalSince1970 * 1000 - since))
            })
        }
      } else {
        Text(verbatim: step ?? liveStatusWords(call, showsSteps: false))
      }
    }
    .typeStyle(theme.type.supporting, tabular: true)
    .foregroundStyle(theme.colors.text)
    .lineLimit(1)
    .truncationMode(.tail)
  }
}
