import SwiftUI

/// How a call's round button looks. Its icon says what a press does.
struct CallButtonStyle: ButtonStyle {
  enum Kind { case primary, destructive, ghost, on }
  let kind: Kind
  @Environment(\.theoremTheme) private var theme
  @Environment(\.isEnabled) private var isEnabled
  @Environment(\.callControlSide) private var smallest
  @TypeGrowth private var growth: CGFloat

  /// The icon grows with the reader's text up to twice its size, and the circle stays around it.
  private var side: CGFloat { max(smallest, 22 * min(growth, 2)) }

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .foregroundStyle(ink)
      .frame(minWidth: side, minHeight: side)
      .background(fill, in: Circle())
      .overlay { if configuration.isPressed { Circle().fill(theme.colors.pressed) } }
      .opacity(isEnabled ? 1 : 0.5)
      .touchTarget(side)
  }

  private var ink: ThemeColor {
    switch kind {
    case .primary: theme.colors.onAccent
    case .destructive: theme.colors.textError
    case .ghost, .on: theme.colors.icon
    }
  }

  private var fill: ThemeColor {
    switch kind {
    case .primary: theme.colors.accent
    case .destructive: theme.colors.errorMuted
    case .ghost: ThemeColor(.clear)
    case .on: theme.colors.neutral
    }
  }
}

private struct CallControlSideKey: EnvironmentKey {
  static let defaultValue: CGFloat = 32
}

extension EnvironmentValues {
  /// The side of a call's round buttons.
  var callControlSide: CGFloat {
    get { self[CallControlSideKey.self] }
    set { self[CallControlSideKey.self] = newValue }
  }
}

struct CallButton: View {
  let icon: TheoremIcon
  let label: String
  var kind = CallButtonStyle.Kind.ghost
  let action: () -> Void

  var body: some View {
    Button(action: action) { IconView(icon, size: 16) }
      .buttonStyle(CallButtonStyle(kind: kind))
      .accessibilityLabel(label)
      .help(label)
  }
}

/// A round button that is on or off. VoiceOver says `label` with its state, and `tip` as the hint.
struct CallToggle: View {
  let icon: TheoremIcon
  let label: String
  let tip: String
  let isOn: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) { IconView(icon, size: 16) }
      .buttonStyle(CallButtonStyle(kind: isOn ? .on : .ghost))
      .help(tip)
      .accessibilityRepresentation {
        Toggle(
          isOn: Binding {
            isOn
          } set: { _ in
            action()
          }
        ) { Text(verbatim: label) }
        .accessibilityHint(tip)
      }
  }
}

extension Client.LiveControlStates {
  /// What the controls of `call` do now.
  @MainActor static func now(_ call: LiveCallController) -> Client.LiveControlStates {
    let state = call.state
    let off = Client.LiveToggle(isOn: false, label: "", tip: "")
    let none = Client.LiveControlStates(
      isActive: false, mic: off, camera: off, hasFlip: false, hasSnapshot: false,
      call: Client.LiveCallPress(does: .end, label: "", canPress: false))
    return shared(none) {
      try Client.liveControlStates(
        Client.LiveControlStatesCall(
          sessionActive: state.sessionActive, isMuted: state.isMuted, isVideoOn: state.isVideoOn,
          snapshotAvailable: state.snapshotAvailable, canRestart: state.canRestart))
    }
  }
}

/// Turns the microphone of a call off and on. A slash on the icon means that a press mutes.
public struct LiveMicToggle: View {
  private let call: LiveCallController
  public init(_ call: LiveCallController) { self.call = call }

  public var body: some View {
    let states = Client.LiveControlStates.now(call)
    let mic = states.mic
    CallToggle(icon: mic.isOn ? .micOff : .micOn, label: mic.label, tip: mic.tip, isOn: mic.isOn) {
      call.toggleMic()
    }
    .disabled(!states.isActive)
  }
}

/// Turns the camera off and on, and turns it around while it is on.
struct LiveCameraControls: View {
  let call: LiveCallController

  var body: some View {
    let states = Client.LiveControlStates.now(call)
    let camera = states.camera
    Group {
      CallToggle(
        icon: camera.isOn ? .videoOff : .videoOn, label: camera.label, tip: camera.tip,
        isOn: camera.isOn
      ) { Task { await call.toggleVideo() } }
      if states.hasFlip {
        CallButton(icon: .flipCamera, label: words(.liveFlipCamera)) {
          Task { await call.flipCamera() }
        }
      }
    }
    .disabled(!states.isActive)
  }
}

struct LiveEndButton: View {
  let call: LiveCallController

  var body: some View {
    CallButton(icon: .endCall, label: words(.liveEndCall), kind: .destructive) { call.end() }
      .disabled(!Client.LiveControlStates.now(call).isActive)
  }
}

/// Ends the call that is on, or starts one when it can start again.
struct LiveCallButton: View {
  let call: LiveCallController

  var body: some View {
    let button = Client.LiveControlStates.now(call).call
    switch button.does {
    case .start:
      CallButton(icon: .startCall, label: button.label, kind: .primary) {
        Task { await call.restart() }
      }
      .disabled(!button.canPress)
    case .end, .unknown:
      CallButton(icon: .endCall, label: button.label, kind: .destructive) { call.end() }
        .disabled(!button.canPress)
    }
  }
}
