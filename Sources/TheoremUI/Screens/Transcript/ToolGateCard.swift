import SwiftUI
import TheoremWire

/// A tool that waits for the person: an approval, or a sign-in.
struct ToolGateCard: View {
  private let gate: Wire.ToolGate?
  private let toolName: String
  private let agent: String?
  private let input: JSONValue?
  private let showsInput: Bool
  private let answer: Client.AnsweringGateAction?
  private let onAnswer: (GateAnswer) -> Void

  /// `agent` is the asking agent's name as it shows, such as `@concierge`. `answer` is the one on
  /// its way.
  init(
    gate: Wire.ToolGate, toolName: String, agent: String? = nil, input: JSONValue? = nil,
    answer: Client.AnsweringGateAction? = nil, showsInput: Bool = true,
    onAnswer: @escaping (GateAnswer) -> Void
  ) {
    self.gate = gate
    self.toolName = toolName
    self.agent = agent
    self.input = input
    self.showsInput = showsInput
    self.answer = answer
    self.onAnswer = onAnswer
  }

  var body: some View {
    switch gate {
    case .approval(let approval):
      ToolApproval(
        gate: .approval(approval), toolName: toolName, agent: agent,
        input: showsInput ? input : nil, decided: decided, onAnswer: onAnswer)
    case .auth(let auth):
      AuthChallengeCard(
        auth.authChallenge, toolName: toolName, isSubmitted: answer == .auth
      ) { onAnswer(.signedIn(secret: $0)) }
    case .unknown, nil: EmptyView()
    }
  }

  private var decided: ApprovalAnswer? {
    switch answer {
    case .allow: .allow
    case .deny: .deny
    case .auth, .unknown, nil: nil
    }
  }
}

/// Asks whether a tool may run.
struct ToolApproval: View {
  let gate: Wire.ToolGate
  let toolName: String
  var agent: String?
  var input: JSONValue?
  var decided: ApprovalAnswer?
  /// Whether the card has buttons.
  var takesAnswers = true
  let onAnswer: (GateAnswer) -> Void
  @State private var kept = Kept<Asked, Said>()

  private struct Asked: Equatable {
    let gate: Wire.ToolGate
    let toolName: String
    let agent: String?
    let input: JSONValue?
  }

  private struct Said {
    let title: String
    let input: String
  }

  var body: some View {
    let said = kept(Asked(gate: gate, toolName: toolName, agent: agent, input: input)) {
      Said(
        title: shared(toolName) {
          try Client.approvalHeading(gate, toolName: toolName, agent: agent)
        },
        input: written(gate.preparedArguments.map(JSONValue.object) ?? input))
    }
    if takesAnswers { card(said) } else { note(said.title) }
  }

  private func note(_ title: String) -> some View {
    ActionCard(title: title) {
    } content: {
      if let summary = gate.summary, !summary.isEmpty { SignInLine(text: summary, isBody: true) }
    }
  }

  private func card(_ said: Said) -> some View {
    ApprovalCard(
      title: said.title, access: access?.kind, accessLabel: access.map { words($0.label) } ?? "",
      summary: gate.summary, input: said.input,
      labels: ApprovalLabels(
        approve: words(.gateApprovalApprove), deny: words(.gateApprovalDeny),
        input: words(.gateApprovalInput), code: .screens),
      decided: decided,
      onAnswer: { onAnswer($0 == .allow ? .allow : .deny) })
  }

  private var access: (kind: ToolAccess, label: LabelKey)? {
    switch gate.access {
    case .readOnly: (.readOnly, .toolAccessReadOnly)
    case .readWrite: (.readWrite, .toolAccessReadWrite)
    case .destructive: (.destructive, .toolAccessDestructive)
    case .unknown, nil: nil
    }
  }

  private func written(_ value: JSONValue?) -> String {
    switch value {
    case nil, .null: ""
    case .string(let text): text
    case .some(let value): shared("") { try Client.json(value) }
    }
  }
}

/// What a sign-in is for: the service, the resource, and what it asks to do there.
private struct SignInDetails: View {
  let challenge: Wire.AuthChallenge
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    SignInLine(text: words(.gateAuthDetail, ["service": .string(challenge.service)]), isBody: true)
    if let resource = challenge.resource, !resource.isEmpty {
      SignInLine(text: words(.gateAuthResource, ["resource": .string(resource)]))
    }
    if let scopes = challenge.requiredScopes, !scopes.isEmpty {
      FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
        ForEach(Array(scopes.enumerated()), id: \.offset) { FileToken($1) }
      }
    }
    if challenge.authType == .oauth2, challenge.signInPage == nil {
      SignInLine(text: words(.gateAuthNoOauth), isBody: true)
    }
  }
}

private struct SignInLine: View {
  let text: String
  var isBody = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    Text(verbatim: text).typeStyle(isBody ? theme.type.body : theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .fixedSize(horizontal: false, vertical: true)
  }
}

extension Wire.AuthChallenge {
  fileprivate var signInPage: SignInRequest? {
    // A tool's server gives the address, so it opens no other app.
    authorizationUrl.flatMap(URL.init(string:))
      .flatMap { $0.isSignInPage ? $0 : nil }
      .map { SignInRequest(url: $0, service: service, slot: slot) }
  }

  fileprivate var takesKey: Bool { authType != .oauth2 }
}

extension URL {
  /// An `https` page, or an `http` one on this device: a sign-in over plain `http` can be read on its way.
  var isSignInPage: Bool {
    guard let host = host()?.lowercased(), !host.isEmpty else { return false }
    switch scheme?.lowercased() {
    case "https": return true
    case "http": return ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host)
    default: return false
    }
  }
}

/// Takes a key. It never shows, and leaves with the view.
private struct KeyField: View {
  let challenge: Wire.AuthChallenge
  @Binding var secret: String
  let onSubmit: () -> Void
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    let name = words(challenge.authType == .apiKey ? .gateAuthApiKey : .gateAuthBearer)
    let placeholder = words(.gateAuthSecretPlaceholder, ["slot": .string(challenge.slot)])
    let note = words(.gateAuthSecretNote).trimmingCharacters(in: .whitespacesAndNewlines)
    let shape = RoundedRectangle(cornerRadius: theme.radius.element)
    VStack(alignment: .leading, spacing: theme.space(1.5)) {
      Text(verbatim: name).typeStyle(theme.type.label).accessibilityHidden(true)
      Group {
        if isStill {
          Text(verbatim: placeholder).foregroundStyle(theme.colors.textDisabled)
        } else {
          SecureField(placeholder, text: $secret)
            .textFieldStyle(.plain)
            .autocorrectionDisabled()
            .submitLabel(.done)
            .onSubmit(onSubmit)
            .accessibilityLabel(name)
            .accessibilityHint(note)
            #if os(iOS)
              .textInputAutocapitalization(.never)
            #endif
        }
      }
      .typeStyle(theme.type.body)
      .foregroundStyle(isEnabled ? theme.colors.text : theme.colors.textDisabled)
      .padding(.horizontal, theme.space(3))
      .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .background(theme.colors.body, in: shape)
      .overlay(shape.strokeBorder(theme.colors.borderControl))
      if !note.isEmpty { SignInLine(text: note).accessibilityHidden(true) }
    }
  }
}

/// Holds a typed key until it is sent, once.
@MainActor private struct KeyDraft {
  var text = ""
  var isEmpty: Bool { trimmed.isEmpty }
  private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

  mutating func take() -> String? {
    let key = trimmed
    guard !key.isEmpty else { return nil }
    text = ""
    return key
  }
}

/// Asks the person to sign in to a service, or for its key, as a card.
public struct AuthChallengeCard: View {
  private let challenge: Wire.AuthChallenge
  private let toolName: String
  private let isSubmitted: Bool
  private let onSignedIn: (String?) -> Void
  @State private var draft = KeyDraft()
  @Environment(\.theoremTheme) private var theme

  /// `onSignedIn` gets the key the person typed, once, or nil after a sign-in on the service's
  /// page. The card does not keep the key.
  public init(
    _ challenge: Wire.AuthChallenge, toolName: String, isSubmitted: Bool = false,
    onSignedIn: @escaping (String?) -> Void
  ) {
    self.challenge = challenge
    self.toolName = toolName
    self.isSubmitted = isSubmitted
    self.onSignedIn = onSignedIn
  }

  public var body: some View {
    SignInAction(request: challenge.signInPage, onSignedIn: { onSignedIn(nil) }) {
      isOpen, open in
      ActionCard(title: title) {
        if let tag {
          Text(verbatim: words(tag)).typeStyle(theme.type.supporting)
        }
      } content: {
        SignInDetails(challenge: challenge)
        if isSubmitted {
          HStack(spacing: theme.space(1.5)) {
            IconView(.success, size: 14).accessibilityHidden(true)
            Text(verbatim: words(.gateAuthProvided, ["slot": .string(challenge.slot)]))
              .typeStyle(theme.type.supporting)
          }
          .foregroundStyle(theme.colors.textSuccess)
        } else if challenge.takesKey {
          KeyField(challenge: challenge, secret: $draft.text, onSubmit: submit)
        }
      } actions: {
        if !isSubmitted {
          if challenge.takesKey {
            Button(action: submit) { Text(verbatim: words(.gateAuthSubmit)) }
              .buttonStyle(TheoremButtonStyle(.primary))
              .disabled(draft.isEmpty)
          } else if challenge.signInPage != nil {
            Button(action: open) { Text(verbatim: words(.gateAuthAuthorize)) }
              .buttonStyle(TheoremButtonStyle(.primary, isLoading: isOpen))
              .disabled(isOpen)
          }
        }
      }
    }
    .onDisappear { draft.text = "" }
  }

  private var title: String {
    let name = shared(toolName) {
      try Client.toolNameLabel(toolName, words: Client.humanize(toolName).lowercased())
    }
    return words(.gateAuthTitle, ["tool": .string(name)])
  }

  private var tag: LabelKey? {
    switch challenge.authType {
    case .bearer: .gateTagBearer
    case .apiKey: .gateTagApiKey
    case .oauth2: .gateTagOauth2
    case .unknown: nil
    }
  }

  private func submit() {
    if let key = draft.take() { onSignedIn(key) }
  }
}

/// A sign-in the reply asks for, with no card: the reason, then Continue and Not now.
struct SignInQuestion: View {
  let challenge: Wire.AuthChallenge
  /// The answer on its way.
  var answering: SignInAnswer?
  /// Whether the person can answer here.
  var takesAnswers = true
  let onAnswer: (GateAnswer) -> Void
  @State private var draft = KeyDraft()
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    SignInAction(request: challenge.signInPage, onSignedIn: { onAnswer(.signedIn()) }) {
      isOpen, open in
      VStack(alignment: .leading, spacing: theme.space(2)) {
        SignInDetails(challenge: challenge)
        if challenge.takesKey, takesAnswers {
          KeyField(challenge: challenge, secret: $draft.text, onSubmit: submit)
            .disabled(answering != nil)
        }
        if takesAnswers {
          FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
            Button(action: challenge.takesKey ? submit : open) {
              Text(verbatim: words(.gateAuthContinue))
            }
            .buttonStyle(TheoremButtonStyle(.primary, isLoading: answering == .signIn || isOpen))
            .disabled(!canContinue || answering != nil || isOpen)
            Button {
              onAnswer(.deny)
            } label: {
              Text(verbatim: words(.gateAuthNotNow))
            }
            .buttonStyle(TheoremButtonStyle(.secondary, isLoading: answering == .notNow))
            .disabled(answering != nil)
          }
        }
      }
    }
    .onDisappear { draft.text = "" }
  }

  private var canContinue: Bool {
    challenge.takesKey ? !draft.isEmpty : challenge.signInPage != nil
  }

  private func submit() {
    guard answering == nil, let key = draft.take() else { return }
    onAnswer(.signedIn(secret: key))
  }
}
