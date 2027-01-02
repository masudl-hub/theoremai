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
        input: shared("") { try Client.approvalInput(gate, input: input) })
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
}

/// What a sign-in is for: the service, the resource, and what it asks to do there.
private struct SignInDetails: View {
  let form: Client.SignInForm
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    SignInLine(text: form.detail, isBody: true)
    if let resource = form.resource { SignInLine(text: resource) }
    if !form.scopes.isEmpty {
      FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
        ForEach(Array(form.scopes.enumerated()), id: \.offset) { FileToken($1) }
      }
    }
    if let unavailable = form.unavailable { SignInLine(text: unavailable, isBody: true) }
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

@MainActor extension Wire.AuthChallenge {
  /// The form that asks for this sign-in.
  fileprivate func form(isSubmitted: Bool = false) -> Client.SignInForm {
    shared(Client.SignInForm(detail: service, scopes: [])) {
      try Client.signInForm(self, isSubmitted: isSubmitted)
    }
  }

  fileprivate func request(_ form: Client.SignInForm) -> SignInRequest? {
    form.page.flatMap(URL.init(string:)).map {
      SignInRequest(url: $0, service: service, slot: slot)
    }
  }
}

@MainActor extension Client.SignInForm {
  /// Which of the form's buttons can be pressed.
  fileprivate func buttons(
    typed: String, answering: Client.Answering? = nil
  ) -> Client.SignInButtons {
    shared(Client.SignInButtons(canSignIn: false, canDecline: answering == nil)) {
      try Client.signInButtons(
        Client.SignInButtonsForm(key: key, page: page), typed: typed, answering: answering)
    }
  }
}

/// Takes a key. It never shows, and leaves with the view.
private struct KeyField: View {
  let field: Client.SignInKeyField
  @Binding var secret: String
  let onSubmit: () -> Void
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
    VStack(alignment: .leading, spacing: theme.space(1.5)) {
      Text(verbatim: field.name).typeStyle(theme.type.label).accessibilityHidden(true)
      Group {
        if isStill {
          Text(verbatim: field.placeholder).foregroundStyle(theme.colors.textDisabled)
        } else {
          SecureField(field.placeholder, text: $secret)
            .textFieldStyle(.plain)
            .autocorrectionDisabled()
            .submitLabel(.done)
            .onSubmit(onSubmit)
            .accessibilityLabel(field.name)
            .accessibilityHint(field.note ?? "")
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
      if let note = field.note { SignInLine(text: note).accessibilityHidden(true) }
    }
  }
}

/// Holds a typed key until it is sent, once.
@MainActor private struct KeyDraft {
  var text = ""

  mutating func take() -> String? {
    let typed = text
    guard let key = shared(nil, { try Client.signInKey(typed) }) else { return nil }
    text = ""
    return key
  }
}

/// Asks the person to sign in to a service, or for its key, as a card.
public struct AuthChallengeCard: View {
  private let challenge: Wire.AuthChallenge
  private let toolName: String
  private let isSubmitted: Bool
  private let onDecline: (() -> Void)?
  private let onSignedIn: (String?) -> Void
  @State private var draft = KeyDraft()
  @Environment(\.theoremTheme) private var theme

  /// `onSignedIn` gets the key the person typed, once, or nil after a sign-in on the service's
  /// page. The card does not keep the key. With `onDecline` the card has a Not now button.
  public init(
    _ challenge: Wire.AuthChallenge, toolName: String, isSubmitted: Bool = false,
    onDecline: (() -> Void)? = nil, onSignedIn: @escaping (String?) -> Void
  ) {
    self.challenge = challenge
    self.toolName = toolName
    self.isSubmitted = isSubmitted
    self.onDecline = onDecline
    self.onSignedIn = onSignedIn
  }

  public var body: some View {
    let form = challenge.form(isSubmitted: isSubmitted)
    SignInAction(request: challenge.request(form), onSignedIn: { onSignedIn(nil) }) {
      isOpen, open in
      ActionCard(title: title) {
        if let tag = form.tag {
          Text(verbatim: tag).typeStyle(theme.type.supporting)
        }
      } content: {
        SignInDetails(form: form)
        if isSubmitted {
          HStack(spacing: theme.space(1.5)) {
            IconView(.success, size: 14).accessibilityHidden(true)
            Text(verbatim: words(.gateAuthProvided, ["slot": .string(challenge.slot)]))
              .typeStyle(theme.type.supporting)
          }
          .foregroundStyle(theme.colors.textSuccess)
        } else if let key = form.key {
          KeyField(field: key, secret: $draft.text, onSubmit: submit)
        }
      } actions: {
        if !isSubmitted {
          let canSignIn = form.buttons(typed: draft.text).canSignIn
          if form.key != nil {
            Button(action: submit) { Text(verbatim: words(.gateAuthSubmit)) }
              .buttonStyle(TheoremButtonStyle(.primary))
              .disabled(!canSignIn)
          } else if form.page != nil {
            Button(action: open) { Text(verbatim: words(.gateAuthAuthorize)) }
              .buttonStyle(TheoremButtonStyle(.primary, isLoading: isOpen))
              .disabled(!canSignIn || isOpen)
          }
          if let onDecline {
            Button(action: onDecline) { Text(verbatim: words(.gateAuthNotNow)) }
              .buttonStyle(TheoremButtonStyle(.secondary))
          }
        }
      }
    }
    .onDisappear { draft.text = "" }
  }

  private var title: String { shared(toolName) { try Client.signInTitle(toolName) } }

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
    let form = challenge.form()
    let buttons = form.buttons(typed: draft.text, answering: onItsWay)
    SignInAction(request: challenge.request(form), onSignedIn: { onAnswer(.signedIn()) }) {
      isOpen, open in
      VStack(alignment: .leading, spacing: theme.space(2)) {
        SignInDetails(form: form)
        if let key = form.key, takesAnswers {
          KeyField(field: key, secret: $draft.text, onSubmit: submit)
            .disabled(answering != nil)
        }
        if takesAnswers {
          FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
            Button(action: form.key != nil ? submit : open) {
              Text(verbatim: words(.gateAuthContinue))
            }
            .buttonStyle(TheoremButtonStyle(.primary, isLoading: answering == .signIn || isOpen))
            .disabled(!buttons.canSignIn || isOpen)
            Button {
              onAnswer(.deny)
            } label: {
              Text(verbatim: words(.gateAuthNotNow))
            }
            .buttonStyle(TheoremButtonStyle(.secondary, isLoading: answering == .notNow))
            .disabled(!buttons.canDecline)
          }
        }
      }
    }
    .onDisappear { draft.text = "" }
  }

  private var onItsWay: Client.Answering? {
    switch answering {
    case .signIn: .auth
    case .notNow: .deny
    case nil: nil
    }
  }

  private func submit() {
    guard answering == nil, let key = draft.take() else { return }
    onAnswer(.signedIn(secret: key))
  }
}
