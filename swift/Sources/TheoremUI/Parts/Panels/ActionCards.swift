import SwiftUI

/// A card in the transcript that asks for something: a title, what it is about, and buttons.
public struct ActionCard<Tag: View, Content: View, Actions: View>: View {
  private let title: String
  private let icon: TheoremIcon?
  private let tag: Tag
  private let content: Content
  private let actions: Actions
  @AccessibilityFocusState private var isTitleFocused: Bool
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  /// VoiceOver goes to the title when the card comes.
  public init(
    title: String, icon: TheoremIcon? = nil, @ViewBuilder tag: () -> Tag = { EmptyView() },
    @ViewBuilder content: () -> Content, @ViewBuilder actions: () -> Actions = { EmptyView() }
  ) {
    self.title = title
    self.icon = icon
    self.tag = tag()
    self.content = content()
    self.actions = actions()
  }

  public var body: some View {
    AtMost(width: 400) {
      VStack(alignment: .leading, spacing: 0) {
        VStack(alignment: .leading, spacing: theme.space(3)) {
          VStack(alignment: .leading, spacing: theme.space(1)) {
            tag
            HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
              if let icon {
                IconView(icon, size: 16)
                  .foregroundStyle(theme.colors.icon)
                  .accessibilityHidden(true)
              }
              heading
            }
          }
          content
        }
        FlowLayout(
          gap: theme.space(2), lineGap: theme.space(2), top: theme.space(3), isTrailing: true
        ) { actions }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.vertical, theme.space(3))
      .padding(.horizontal, theme.space(4))
      .background(theme.colors.neutral, in: shape)
      .background(theme.colors.card, in: shape)
      .background { shape.fill(theme.colors.card).themeShadow(theme.shadows.medium) }
    }
    .accessibilityElement(children: .contain)
    .onAppear { isTitleFocused = true }
  }

  @ViewBuilder private var heading: some View {
    let words = Text(verbatim: title)
      .typeStyle(theme.type.large.with(weight: .semibold))
      .foregroundStyle(theme.colors.text)
      .fixedSize(horizontal: false, vertical: true)
      .accessibilityAddTraits(.isHeader)
    // `ImageRenderer` leaves out a view that can take VoiceOver's focus.
    if isStill { words } else { words.accessibilityFocused($isTitleFocused) }
  }

  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: theme.radius.chat) }
}

/// What a tool may do.
public enum ToolAccess: Sendable, Hashable {
  case readOnly, readWrite, destructive

  var icon: TheoremIcon {
    switch self {
    case .readOnly: .accessReadOnly
    case .readWrite: .accessReadWrite
    case .destructive: .accessDestructive
    }
  }
}

/// A person's answer to a tool that asks.
public enum ApprovalAnswer: Sendable, Hashable {
  case allow, deny
}

/// The words of an approval card.
public struct ApprovalLabels: Sendable {
  public var approve: String
  public var deny: String
  public var input: String
  public var code: CodeLabels

  public init(approve: String, deny: String, input: String, code: CodeLabels) {
    self.approve = approve
    self.deny = deny
    self.input = input
    self.code = code
  }
}

/// Asks whether a tool may run, with what it would run with.
public struct ApprovalCard: View {
  private let title: String
  private let access: ToolAccess?
  private let accessLabel: String
  private let summary: String?
  private let input: String?
  private let labels: ApprovalLabels
  private let decided: ApprovalAnswer?
  private let onAnswer: (ApprovalAnswer) -> Void
  @State private var showsInput = false
  @Environment(\.theoremTheme) private var theme

  /// `input` is the tool's input as JSON. `decided` is the answer on its way.
  public init(
    title: String, access: ToolAccess? = nil, accessLabel: String = "", summary: String? = nil,
    input: String? = nil, labels: ApprovalLabels, decided: ApprovalAnswer? = nil,
    onAnswer: @escaping (ApprovalAnswer) -> Void
  ) {
    self.title = title
    self.access = access
    self.accessLabel = accessLabel
    self.summary = summary
    self.input = input
    self.labels = labels
    self.decided = decided
    self.onAnswer = onAnswer
  }

  public var body: some View {
    ActionCard(title: title) {
      if let access {
        HStack(spacing: theme.space(1)) {
          IconView(access.icon, size: 12).accessibilityHidden(true)
          Text(verbatim: accessLabel).typeStyle(theme.type.supporting)
        }
        .foregroundStyle(
          access == .destructive ? theme.colors.textError : theme.colors.textSecondary)
      }
    } content: {
      if let summary, !summary.isEmpty {
        Text(verbatim: summary)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.textSecondary)
          .fixedSize(horizontal: false, vertical: true)
      }
      if let input, !input.isEmpty {
        Disclosure(isExpanded: $showsInput) {
          Scroller { CodeBlock(input, language: "json", labels: labels.code) }
            .frame(maxHeight: 280)
            .fixedSize(horizontal: false, vertical: true)
        } header: {
          Text(verbatim: labels.input)
            .typeStyle(theme.type.supporting)
            .foregroundStyle(theme.colors.textSecondary)
        }
      }
    } actions: {
      button(labels.deny, .deny, .ghost)
      button(labels.approve, .allow, .primary)
    }
  }

  private func button(_ label: String, _ answer: ApprovalAnswer, _ kind: ActionKind) -> some View {
    Button { onAnswer(answer) } label: { Text(verbatim: label) }
      .buttonStyle(TheoremButtonStyle(kind, isLoading: decided == answer))
      .disabled(decided != nil)
  }
}

/// How a person signs in to what a tool needs.
public enum AuthMethod: Sendable, Hashable {
  /// Opens the service's own page.
  case authorize
  /// The service has no page to open. Says so.
  case unavailable(String)
  /// Takes a key or a token.
  case secret(name: String, placeholder: String, note: String)
  /// Done, in these words.
  case provided(String)
}

/// Asks a person to sign in to a service, or for its key.
public struct AuthChallengeCard: View {
  private let title: String
  private let detail: String?
  private let resource: String?
  private let scopes: [String]
  private let method: AuthMethod
  private let actionLabel: String
  private let isWorking: Bool
  private let onAuthorize: () -> Void
  private let onSubmit: (String) -> Void
  @State private var secret = ""
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  /// `actionLabel` is the button's word: to authorize, or to submit. The key is given to
  /// `onSubmit` once, and is not kept.
  public init(
    title: String, detail: String? = nil, resource: String? = nil, scopes: [String] = [],
    method: AuthMethod, actionLabel: String, isWorking: Bool = false,
    onAuthorize: @escaping () -> Void = {}, onSubmit: @escaping (String) -> Void = { _ in }
  ) {
    self.title = title
    self.detail = detail
    self.resource = resource
    self.scopes = scopes
    self.method = method
    self.actionLabel = actionLabel
    self.isWorking = isWorking
    self.onAuthorize = onAuthorize
    self.onSubmit = onSubmit
  }

  public var body: some View {
    ActionCard(title: title) {
      if let detail, !detail.isEmpty { line(detail, theme.type.body) }
      if let resource, !resource.isEmpty { line(resource, theme.type.supporting) }
      if !scopes.isEmpty {
        FlowLayout(gap: theme.space(1), lineGap: theme.space(1)) {
          ForEach(Array(scopes.enumerated()), id: \.offset) { FileToken($0.element) }
        }
      }
      switch method {
      case .authorize: EmptyView()
      case .unavailable(let words): line(words, theme.type.body)
      case .provided(let words):
        HStack(spacing: theme.space(1.5)) {
          IconView(.success, size: 14).accessibilityHidden(true)
          Text(verbatim: words).typeStyle(theme.type.supporting)
        }
        .foregroundStyle(theme.colors.textSuccess)
      case .secret(let name, let placeholder, let note): field(name, placeholder, note)
      }
    } actions: {
      switch method {
      case .authorize:
        Button(action: onAuthorize) { Text(verbatim: actionLabel) }
          .buttonStyle(TheoremButtonStyle(.primary, isLoading: isWorking))
          .disabled(isWorking)
      case .secret:
        Button(action: submit) { Text(verbatim: actionLabel) }
          .buttonStyle(TheoremButtonStyle(.primary, isLoading: isWorking))
          .disabled(isWorking || trimmed.isEmpty)
      case .unavailable, .provided: EmptyView()
      }
    }
    .onDisappear { secret = "" }
  }

  private func line(_ words: String, _ type: TypeStyle) -> some View {
    Text(verbatim: words)
      .typeStyle(type)
      .foregroundStyle(theme.colors.textSecondary)
      .fixedSize(horizontal: false, vertical: true)
  }

  private func field(_ name: String, _ placeholder: String, _ note: String) -> some View {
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
            .onSubmit(submit)
            .accessibilityLabel(name)
            #if os(iOS)
              .textInputAutocapitalization(.never)
            #endif
        }
      }
      .typeStyle(theme.type.body)
      .padding(.horizontal, theme.space(3))
      .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .background(theme.colors.body, in: RoundedRectangle(cornerRadius: theme.radius.element))
      .overlay(
        RoundedRectangle(cornerRadius: theme.radius.element)
          .strokeBorder(theme.colors.borderControl))
      line(note, theme.type.supporting)
    }
  }

  private var trimmed: String { secret.trimmingCharacters(in: .whitespacesAndNewlines) }

  private func submit() {
    let key = trimmed
    guard !key.isEmpty, !isWorking else { return }
    secret = ""
    onSubmit(key)
  }
}

/// A person's answer to a request to sign in.
public enum SignInAnswer: Sendable, Hashable {
  case signIn, notNow
}

/// Asks a person to sign in, as two buttons with no card.
public struct SignInAsk: View {
  private let continueLabel: String
  private let notNowLabel: String
  private let answering: SignInAnswer?
  private let onAnswer: (SignInAnswer) -> Void
  @Environment(\.theoremTheme) private var theme

  /// `answering` is the answer on its way.
  public init(
    continueLabel: String, notNowLabel: String, answering: SignInAnswer? = nil,
    onAnswer: @escaping (SignInAnswer) -> Void
  ) {
    self.continueLabel = continueLabel
    self.notNowLabel = notNowLabel
    self.answering = answering
    self.onAnswer = onAnswer
  }

  public var body: some View {
    FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
      button(continueLabel, .signIn, .primary)
      button(notNowLabel, .notNow, .secondary)
    }
  }

  private func button(_ label: String, _ answer: SignInAnswer, _ kind: ActionKind) -> some View {
    Button { onAnswer(answer) } label: { Text(verbatim: label) }
      .buttonStyle(TheoremButtonStyle(kind, isLoading: answering == answer))
      .disabled(answering != nil)
  }
}

/// Says that a person signed in.
public struct SignedInLine: View {
  private let text: String
  @Environment(\.theoremTheme) private var theme

  public init(_ text: String) { self.text = text }

  public var body: some View {
    HStack(spacing: theme.space(1.5)) {
      IconView(.signedIn, size: 14).accessibilityHidden(true)
      Text(verbatim: text).typeStyle(theme.type.supporting)
    }
    .foregroundStyle(theme.colors.textSecondary)
  }
}
