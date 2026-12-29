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

/// Turns the microphone of a call off and on. A slash on the icon means that a press mutes.
public struct LiveMicToggle: View {
  private let call: LiveCallController
  public init(_ call: LiveCallController) { self.call = call }

  public var body: some View {
    let isMuted = call.state.isMuted
    CallToggle(
      icon: isMuted ? .micOn : .micOff, label: words(.liveMicrophone),
      tip: words(isMuted ? .liveUnmute : .liveMute), isOn: !isMuted
    ) { call.toggleMic() }
    .disabled(!call.state.sessionActive)
  }
}

/// Turns the camera off and on, and turns it around while it is on.
struct LiveCameraControls: View {
  let call: LiveCallController

  var body: some View {
    let isOn = call.state.isVideoOn
    Group {
      CallToggle(
        icon: isOn ? .videoOff : .videoOn, label: words(.liveCamera),
        tip: words(isOn ? .liveCameraOff : .liveCameraOn), isOn: isOn
      ) { Task { await call.toggleVideo() } }
      if isOn {
        CallButton(icon: .flipCamera, label: words(.liveFlipCamera)) {
          Task { await call.flipCamera() }
        }
      }
    }
    .disabled(!call.state.sessionActive)
  }
}

struct LiveEndButton: View {
  let call: LiveCallController

  var body: some View {
    CallButton(icon: .endCall, label: words(.liveEndCall), kind: .destructive) { call.end() }
      .disabled(!call.state.sessionActive)
  }
}

/// Ends the call that is on, or starts one when it can start again.
struct LiveCallButton: View {
  let call: LiveCallController

  var body: some View {
    if call.state.canRestart {
      CallButton(icon: .startCall, label: words(.liveStartCall), kind: .primary) {
        Task { await call.restart() }
      }
    } else {
      LiveEndButton(call: call)
    }
  }
}
