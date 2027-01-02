import SwiftUI
import Theorem
import TheoremUI
import TheoremWire

// Each Swift block of `swift/README.md` is here word for word, so that it compiles.
// `tests/scripts/swift-readme.test.ts` compares the two.

struct ChatScreen: View {
  @State private var chat = ChatController(
    HostConnection(baseURL: URL(string: "https://app.example.com")!))

  var body: some View { TheoremChat(chat) }
}

@MainActor func connect(token: @escaping @Sendable () async throws -> String) -> HostConnection {
  HostConnection(baseURL: URL(string: "https://app.example.com")!) {
    ["authorization": "Bearer \(try await token())"]
  }
}

@MainActor func resumedChat(_ host: HostConnection) -> ChatController {
  let settings = Client.ChatSettings(
    conversation: UserDefaults.standard.string(forKey: "conversation"))
  var handlers = ChatController.Handlers()
  handlers.onConversationChange = { ref in
    UserDefaults.standard.set(ref, forKey: "conversation")
  }
  return ChatController(host, settings: settings, handlers: handlers)
}

struct CallScreen: View {
  let host: HostConnection
  @State private var profile: InterfaceController
  @State private var call: LiveCallController?

  init(host: HostConnection) {
    self.host = host
    _profile = State(initialValue: InterfaceController(host))
  }

  var body: some View {
    Group {
      if let call { TheoremLive(call) } else { ProgressView() }
    }
    .task { profile.follow() }
    .onChange(of: profile.state.iface, initial: true) { _, iface in
      guard call == nil, let iface else { return }
      call = LiveCallController(host, settings: Client.LiveCallSettings(iface: iface))
    }
    .onDisappear { call?.close() }
  }
}

struct SearchConsole: View {
  @State private var search: EmbeddingController
  @State private var index: EmbeddingIndexController

  init(host: HostConnection) {
    _search = State(initialValue: EmbeddingController(host))
    _index = State(initialValue: EmbeddingIndexController(host))
  }

  var body: some View { TheoremEmbedding(search, index: index) }
}

@MainActor func addTools(to chat: ChatController, open: @escaping @MainActor (String) -> Void) {
  chat.pageTools = [
    "open_plant": { call in
      guard let name = call.args["name"]?.string else {
        return .failed("no_name", "The call has no plant name.")
      }
      open(name)
      return .output(["opened": .string(name)])
    }
  ]
}

struct SignedInChat: View {
  let chat: ChatController
  var body: some View {
    TheoremChat(chat).theoremSignInCallback(scheme: "myapp")
  }
}

struct TrustingChat: View {
  let chat: ChatController

  var body: some View {
    TheoremChat(chat)
      .theoremPictures(from: .only(["cdn.example.com"]))
      .theoremLinks(alsoOpen: ["myapp"])
  }
}

struct OwnChat: View {
  let chat: ChatController

  var body: some View {
    VStack {
      ForEach(chat.state.rows, id: \.self) { row in
        switch row {
        case .user(let message): Text(message.copyText).bold()
        case .assistant(let reply): Text(reply.copyText)
        case .divider(let line): Text(line.label)
        case .unknown: EmptyView()
        }
      }
      TextField("Message", text: Binding(get: { chat.draftText }, set: { chat.draftText = $0 }))
        .onSubmit { Task { await chat.submit() } }
    }
    .task { await chat.followWhileShown() }
  }
}

struct ThemedChat: View {
  let chat: ChatController
  private var theme: TheoremTheme {
    var theme = TheoremTheme.standard
    theme.colors.accent = ThemeColor(0x2f7d33, 0x90ca90)
    theme.type.family = "Figtree"
    return theme
  }

  var body: some View { TheoremChat(chat).theoremTheme(theme) }
}

struct CloserChat: View {
  let chat: ChatController
  private var theme: TheoremTheme {
    var theme = TheoremTheme.standard
    theme.spacingSteps = [3: 2, 5: 4]
    return theme
  }

  var body: some View { TheoremChat(chat).theoremTheme(theme) }
}

struct OwnFailureChat: View {
  let chat: ChatController
  private var slots: ChatTranscriptSlots {
    var slots = ChatTranscriptSlots()
    slots.earlierFailed = { failure in
      AnyView(Button("Load the older messages again", action: failure.retry))
    }
    return slots
  }

  var body: some View { TheoremChat(chat, slots: slots) }
}

@MainActor func useOwnWords() throws {
  try TheoremLabels.shared.use(["en": [.chatGreeting: "How are your plants?"]])
}
