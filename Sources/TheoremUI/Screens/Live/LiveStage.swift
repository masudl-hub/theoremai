import SwiftUI
import TheoremWire

/// The step or the state of a call, in words.
@MainActor func liveStatusWords(_ call: LiveCallController, showsSteps: Bool = true) -> String {
  let state = call.state
  let labelCase = TheoremLabels.shared.toolLabelCase
  return shared("") {
    if showsSteps,
      let step = try Client.liveStepLabel(
        state.liveState, tool: state.activeTool, held: state.heldStep, labelCase: labelCase)
    {
      return step
    }
    return try Client.liveStateLabel(
      state.liveState, tool: state.activeTool, labelCase: labelCase)
  }
}

/// The sound of a call as bars. It says nothing to VoiceOver, which reads the state beside it.
struct LiveWave: View {
  let call: LiveCallController
  let shape: InkWaveShape
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    InkWaveform(
      shape, status: InkWaveStatus(rawValue: call.state.status.rawValue) ?? .disconnected,
      isToolActive: call.state.toolActive
    ) { [levels = call.levels] in InkWaveLevels(input: levels.input, output: levels.output) }
    .foregroundStyle(theme.colors.icon)
    .accessibilityHidden(true)
  }
}

/// Before a call: the profile's handle, a greeting, and the buttons that start a call.
struct LiveLanding: View {
  let call: LiveCallController
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    GeometryReader { room in
      Scroller {
        VStack(alignment: .leading, spacing: theme.space(8)) {
          VStack(alignment: .leading, spacing: theme.space(1)) {
            Text(
              verbatim: words(
                .agentHandle, ["handle": .string(call.settings.iface.handle ?? "")])
            )
            .typeStyle(theme.type.large)
            Text(verbatim: words(.liveGreeting))
              .typeStyle(theme.type.headings[0])
              .accessibilityAddTraits(.isHeader)
          }
          .foregroundStyle(theme.colors.text)
          .fixedSize(horizontal: false, vertical: true)
          FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
            start(
              words(call.state.voiceAvailable ? .liveStartVoiceCall : .liveStartCall),
              icon: .startCall, kind: .primary, video: false)
            if call.state.videoAvailable {
              start(words(.liveStartVideoCall), icon: .videoOn, kind: .secondary, video: true)
            }
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .inReadingColumn()
        .padding(theme.space(3))
        .frame(minHeight: room.size.height)
      }
    }
  }

  private func start(
    _ label: String, icon: TheoremIcon, kind: ActionKind, video: Bool
  ) -> some View {
    Button {
      call.start(video: video)
    } label: {
      HStack(spacing: theme.space(2)) {
        IconView(icon, size: 16).accessibilityHidden(true)
        Text(verbatim: label)
      }
    }
    .buttonStyle(TheoremButtonStyle(kind))
  }
}

/// During a call: who it is with, its state, its wave and its controls.
struct LiveStage: View {
  let call: LiveCallController
  let slots: TheoremLiveSlots
  let video: LiveVideoOptions
  /// The camera stands here where the captions have no place beside the call.
  let showsCamera: Bool
  let captions: Binding<Bool>?
  let onMinimize: (() -> Void)?
  @State private var hasEntered = false
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion
  @Environment(\.drawsStill) private var isStill

  var body: some View {
    let isHere = hasEntered || reducesMotion || isStill
    VStack(spacing: theme.space(3)) {
      GeometryReader { room in
        Scroller {
          VStack(alignment: .leading, spacing: theme.space(3)) {
            slots.header.fill(call) { LiveHeader(call: call) }
            slots.notices.fill(call) { LiveNotices(call) }
            if showsCamera, call.state.isVideoOn {
              LiveVideoPreview(call, options: video)
                .clipShape(RoundedRectangle(cornerRadius: theme.radius.container, style: .circular))
                .frame(maxHeight: room.size.height * 0.6)
                .frame(maxWidth: .infinity)
            }
            Spacer(minLength: 0)
            slots.waveform.fill(call) {
              LiveWave(call: call, shape: .hero).frame(minHeight: 96, maxHeight: 320)
            }
          }
          .frame(maxWidth: .infinity, minHeight: room.size.height, alignment: .topLeading)
        }
        .scrollBounceBehavior(.basedOnSize)
      }
      if let pin = slots.pin { pin(call) }
      if !slots.controls.isNothing { controls }
    }
    .frame(maxWidth: 720)
    .padding(theme.space(3))
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .opacity(isHere ? 1 : 0)
    .offset(y: isHere ? 0 : 8)
    .onAppear {
      withAnimation(theme.motion.ease(theme.motion.medium, reduced: reducesMotion)) {
        hasEntered = true
      }
    }
  }

  private var controls: some View {
    VStack(spacing: theme.space(2)) {
      Rectangle().fill(theme.colors.border).frame(height: 1).accessibilityHidden(true)
      ViewThatFits(in: .horizontal) {
        #if os(iOS)
          row(side: 44, gap: theme.space(2))
          row(side: 44, gap: theme.space(0.5))
          row(side: 36, gap: theme.space(0.5))
        #else
          row(side: 32, gap: theme.space(2))
          row(side: 32, gap: theme.space(0.5))
        #endif
        FlowLayout(gap: theme.space(0.5), lineGap: theme.space(1)) {
          slots.controls.fill(call, list)
        }
      }
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel(words(.liveControls))
  }

  private func row(side: CGFloat, gap: CGFloat) -> some View {
    HStack(spacing: gap) { slots.controls.fill(call, list) }
      .environment(\.callControlSide, side)
  }

  private var list: [LiveControl] {
    let shown = Client.LiveControlIdsHas(
      minimize: onMinimize != nil, captions: captions != nil, expand: false,
      snapshot: Client.LiveControlStates.now(call).hasSnapshot)
    return shown.ids(voice: call.state.voiceAvailable, video: call.state.videoAvailable)
      .map { LiveControl(id: $0, view: AnyView(control($0))) }
  }

  @ViewBuilder private func control(_ id: LiveControlID) -> some View {
    switch id {
    case .mic: LiveMicToggle(call)
    case .video: LiveCameraControls(call: call)
    case .snapshot:
      CallButton(icon: .camera, label: words(.liveSnapshot)) { call.snapshot() }
        .disabled(!Client.LiveControlStates.now(call).isActive)
    case .minimize:
      if let onMinimize {
        CallButton(icon: .minimizeCall, label: words(.liveMinimize), action: onMinimize)
      }
    case .captions:
      if let captions {
        CallButton(
          icon: .callMessages,
          label: words(captions.wrappedValue ? .panelCaptionsHide : .panelCaptionsShow)
        ) { captions.wrappedValue.toggle() }
      }
    case .call: LiveCallButton(call: call)
    case .expand: EmptyView()
    }
  }
}

private struct LiveHeader: View {
  let call: LiveCallController
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .leading, spacing: theme.space(0.5)) {
      Text(
        verbatim: words(.agentHandle, ["handle": .string(call.settings.iface.handle ?? "")])
      )
      .typeStyle(theme.type.label)
      Text(verbatim: liveStatusWords(call))
        .typeStyle(theme.type.supporting)
        .accessibilityAddTraits(.updatesFrequently)
    }
    .foregroundStyle(theme.colors.textSecondary)
    .fixedSize(horizontal: false, vertical: true)
  }
}
