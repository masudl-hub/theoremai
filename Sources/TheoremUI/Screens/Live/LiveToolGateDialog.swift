import SwiftUI
import TheoremWire

/// A tool of a call that waits for the person, as a sheet that must be answered. `TheoremLive` and
/// `LiveCallTile` have it. Draw it in a call view of your own too, or a gate waits unanswered. It
/// takes no room.
public struct LiveToolGateDialog: View {
  private let call: LiveCallController
  @State private var shown: String?
  public init(_ call: LiveCallController) { self.call = call }

  public var body: some View {
    Color.clear
      .frame(width: 0, height: 0)
      .accessibilityHidden(true)
      .sheet(item: item) { item in
        LiveGateSheet(prompt: item.prompt, handle: call.settings.iface.handle) {
          call.resolveGate($0)
        }
        .onAppear { shown = item.id }
        .interactiveDismissDisabled()
      }
  }

  private struct Item: Identifiable {
    let prompt: Client.LiveToolGatePrompt
    var id: String { prompt.callId }
  }

  private var item: Binding<Item?> {
    Binding {
      call.state.gatePrompt.map(Item.init)
    } set: { next in
      // A sheet that closes without an answer denies, and never the next tool's gate.
      guard next == nil, let prompt = call.state.gatePrompt, prompt.callId == shown else { return }
      call.resolveGate(.deny)
    }
  }
}

private struct LiveGateSheet: View {
  let prompt: Client.LiveToolGatePrompt
  let handle: String?
  let onAnswer: (GateAnswer) -> Void
  @State private var height: CGFloat = 320
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    ScrollView {
      LiveGateCard(prompt: prompt, handle: handle, onAnswer: onAnswer)
        .padding(theme.space(4))
        .onGeometryChange(for: CGFloat.self) {
          $0.size.height
        } action: {
          height = $0
        }
    }
    .scrollBounceBehavior(.basedOnSize)
    .background(theme.colors.body)
    #if os(macOS)
      .frame(width: 400, height: min(height, 640))
    #else
      .presentationDetents([.height(height), .large])
      .presentationBackground(theme.colors.body)
    #endif
  }
}

/// The gate as a card, with a way out of each gate that `ToolGateCard` gives none.
struct LiveGateCard: View {
  let prompt: Client.LiveToolGatePrompt
  /// The agent that asks.
  let handle: String?
  let onAnswer: (GateAnswer) -> Void
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    VStack(alignment: .trailing, spacing: theme.space(3)) {
      ToolGateCard(
        gate: prompt.gate, toolName: prompt.gate.tool ?? prompt.toolName,
        agent: handle.map { words(.agentHandle, ["handle": .string($0)]) },
        input: .object(prompt.input), onAnswer: onAnswer)
      if !isApproval {
        Button {
          onAnswer(.deny)
        } label: {
          Text(verbatim: words(.gateAuthNotNow))
        }
        .buttonStyle(TheoremButtonStyle(.secondary))
      }
    }
  }

  private var isApproval: Bool {
    if case .approval = prompt.gate { true } else { false }
  }
}
