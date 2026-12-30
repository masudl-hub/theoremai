import SwiftUI
import TheoremWire

/// What was said in a call, as a transcript, with a field to write to the agent where the profile
/// takes text. `TheoremLive` shows it beside the call.
public struct LiveCaptionsPanel<Leading: View>: View {
  private let call: LiveCallController
  private let composer: LiveSlot
  private let empty: LiveSlot
  private let leading: Leading
  @Environment(\.theoremTheme) private var theme

  /// - Parameters:
  ///   - composer: the text field at the end.
  ///   - empty: what shows while nothing was said.
  ///   - leading: what stands over the transcript, such as the camera.
  public init(
    _ call: LiveCallController, composer: LiveSlot = .standard, empty: LiveSlot = .standard,
    @ViewBuilder leading: () -> Leading = { EmptyView() }
  ) {
    self.call = call
    self.composer = composer
    self.empty = empty
    self.leading = leading()
  }

  public var body: some View {
    VStack(spacing: 0) {
      leading
      if call.state.rows.isEmpty {
        empty.fill(call) {
          PaneState(
            icon: .captions, title: words(.panelCaptionsEmptyTitle),
            message: words(.panelCaptionsEmptyDescription)
          ) { EmptyView() }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        transcript
      }
      composer.fill(call) {
        if call.state.textAvailable {
          LiveComposerBar(
            text: Binding {
              call.textDraft
            } set: {
              call.textDraft = $0
            },
            handle: call.settings.iface.handle ?? "", isDisabled: !Client.LiveControlStates.now(call).isActive
          ) { call.sendText($0) }
        }
      }
    }
  }

  private var transcript: some View {
    GeometryReader { room in
      Scroller {
        ChatTranscript(call.state.rows)
          .padding(theme.space(3))
          .frame(maxWidth: .infinity, minHeight: room.size.height, alignment: .top)
      }
      .defaultScrollAnchor(.bottom)
      .accessibilityElement(children: .contain)
      .accessibilityLabel(words(.panelCaptionsName))
    }
  }
}
