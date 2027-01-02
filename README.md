# Theorem for Swift

Show a Theorem agent in an iPhone, iPad or Mac app. The agent runs on your server. The app shows what the agent's profile allows.

A **profile** is the definition of an agent: its models, its inputs, its tools, and its guardrails. A **host** is the server that runs profiles, with the handler of [`@theoremjs/web`](https://www.npmjs.com/package/@theoremjs/web).

```text
┌──────────────── your app ────────────────┐
│ TheoremUI    SwiftUI screens             │        ┌──── your server ────┐
│ Theorem      controllers, sound, camera  │  HTTP  │ the profile, keys,  │
│   └ client core (JavaScript, included)   │◄──────►│ tools, guardrails   │
│ TheoremWire  the types of the messages   │        └─────────────────────┘
└──────────────────────────────────────────┘
```

The **client core** is the same code that the web packages use. The package includes it and runs it in JavaScriptCore, the JavaScript engine of the system. The core uses no web view.

## Requirements

- iOS 17 or macOS 14, and Swift 6.
- A host of the same Theorem version as this package, or a later one that still [accepts this version](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#ship-an-app-apart-from-its-server).
- For voice, `NSMicrophoneUsageDescription` in the app's `Info.plist`. For photos and video from the camera, `NSCameraUsageDescription`. iOS closes an app that asks for either without its text.
- For a call that goes on in the background, the background mode `audio`.

## Install

Swift Package Manager installs the package from Theorem's repository. The package has the same versions as the npm packages, previews included. Use the version that your host uses.

In Xcode, select **File > Add Package Dependencies**, enter `https://github.com/masudl-hub/theoremai`, and select **Exact Version**. In a `Package.swift`, write:

```text
.package(url: "https://github.com/masudl-hub/theoremai", exact: "<version>")
```

Then add the products that you need. In a target, a product is `.product(name: "TheoremUI", package: "theoremai")`.

| Product | Content |
| --- | --- |
| `TheoremUI` | The screens, their parts, and the theme |
| `Theorem` | The controllers, for an interface of your own |
| `TheoremWire` | The types of the messages between the app and the host |

## Show a chat

```swift
struct ChatScreen: View {
  @State private var chat = ChatController(
    HostConnection(baseURL: URL(string: "https://app.example.com")!))

  var body: some View { TheoremChat(chat) }
}
```

The screen asks the host for the profile. It then shows a control only if the profile allows it. For example, it shows no attach button if the profile takes no files.

Keep the controller in a `@State`, or in an object that lives as long as the chat. The chat gets news from the host while a view shows it. A reply that runs goes on when the view goes away.

If the network drops while a reply runs, the chat shows a failure. While a view shows the chat, it tries to read the conversation again after 1, 2, 4 and 8 seconds, and then every 15 seconds. It shows the reply once the network is back. To show a reply that still runs then, your host must say so. See "Show a reply that runs elsewhere" in the README of `@theoremjs/web`.

### Send who the person is

Your host needs to know who sends a request. Give `HostConnection` a closure for the headers. It runs before each request, so it can renew a token.

```swift
@MainActor func connect(token: @escaping @Sendable () async throws -> String) -> HostConnection {
  HostConnection(baseURL: URL(string: "https://app.example.com")!) {
    ["authorization": "Bearer \(try await token())"]
  }
}
```

Make one `HostConnection` for each host, and give it to all controllers.

### Resume a chat

Save the latest **ref**, the text that names a conversation on the host. Give it to the next controller. The handler gets `nil` when the host can no longer open the ref.

```swift
@MainActor func resumedChat(_ host: HostConnection) -> ChatController {
  let settings = Client.ChatSettings(
    conversation: UserDefaults.standard.string(forKey: "conversation"))
  var handlers = ChatController.Handlers()
  handlers.onConversationChange = { ref in
    UserDefaults.standard.set(ref, forKey: "conversation")
  }
  return ChatController(host, settings: settings, handlers: handlers)
}
```

## Show a live call

A call needs the profile before it starts, so read it with `InterfaceController`.

```swift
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
```

`TheoremLive` does not end the call when it goes away. The example calls `close()` for that. To let the call go on while the person looks at another screen, keep the controller outside the view and show `LiveCallTile`.

The example shows only a spinner when the profile cannot be read. In your app, also show `profile.state.failure`, with a button that calls `profile.reload()`. The first request to a host on the local network can fail this way, because iOS asks the person for permission at that moment.

The call opens `/api/live/relay` on the host. For another path, set `connection` of the settings to a `Client.LiveOpening` with your `relayUrl`.

To let a call go on after the network drops, set `live.sessionResumption` to `true` in the profile. It is off by default, and a drop then ends the call. With it on, the call shows `reconnecting` and tries again. This works only after the provider gives a handle and the first reply ends or is interrupted. A drop before that ends the call.

## Show a decision, a search or a host's functions

Three more screens let a person try a profile that is not a chat. Give each one its controller.

| Screen | Controller |
| --- | --- |
| `TheoremDecision` | `DecisionController` |
| `TheoremEmbedding` | `EmbeddingController`, and `EmbeddingIndexController` for the documents |
| `TheoremHost` | `HostController` |

```swift
struct SearchConsole: View {
  @State private var search: EmbeddingController
  @State private var index: EmbeddingIndexController

  init(host: HostConnection) {
    _search = State(initialValue: EmbeddingController(host))
    _index = State(initialValue: EmbeddingIndexController(host))
  }

  var body: some View { TheoremEmbedding(search, index: index) }
}
```

When the profile records its runs, each screen has a button that opens the trace.

## Answer a tool in the app

Use `pageTools` when the model must do something in the app, such as open a screen. The profile declares the tool with `answeredBy: 'page'`.

```swift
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
```

## Let the person sign in to a tool

Some tools need the person to sign in to another service. The screens open the system's sign-in sheet. Give the scheme of the address that your server opens after it saves the sign-in.

```swift
struct SignedInChat: View {
  let chat: ChatController
  var body: some View {
    TheoremChat(chat).theoremSignInCallback(scheme: "myapp")
  }
}
```

Without a scheme the sheet opens, but the app cannot know that the person signed in. To open the page your own way, use `theoremSignIn`.

A sign-in opens only an `https` address, or an `http` address on this device (`localhost`, `127.0.0.1` or `[::1]`). With another address, the gate says that there is no sign-in page.

## Change the look and the words

A theme applies to every Theorem view inside the view that has it.

```swift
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
```

The package does not include the Figtree font of the web theme, and the default is the system font. To use Figtree, add the font to your app and set `family` as above.

If the spacing of your app has fewer steps than the theme, name the steps to replace. Each step is four points. This example draws each gap of 12 points as 8 points, and each gap of 20 points as 16 points:

```swift
struct CloserChat: View {
  let chat: ChatController
  private var theme: TheoremTheme {
    var theme = TheoremTheme.standard
    theme.spacingSteps = [3: 2, 5: 4]
    return theme
  }

  var body: some View { TheoremChat(chat).theoremTheme(theme) }
}
```

To match the code blocks to your cards, set `syntax.outline` and `syntax.inset` on the theme.

An app can replace each line of text, for each language. A line that you leave out keeps Theorem's words.

```swift
@MainActor func useOwnWords() throws {
  try TheoremLabels.shared.use(["en": [.chatGreeting: "How are your plants?"]])
}
```

## Draw a part of the transcript your own way

`ChatTranscriptSlots` has a slot for each part that your app can draw. A slot that you leave out keeps Theorem's view. This example replaces the line that shows when older messages do not load:

```swift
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
```

To put a view of your own under each reply, set `reply`.

If your app draws over the end of the messages, such as a bar with a blur, keep the last message clear of it. `ChatTranscriptLook` has the measures, and the slots draw the rest:

| To do this | Set |
| --- | --- |
| Keep room under the last message | `ChatTranscriptLook.roomAtEnd` |
| Raise the button that goes to the end | `ChatTranscriptLook.endButtonLift` |
| Draw what that button stands on | `ChatTranscriptSlots.endButtonGround` |
| Follow how far the messages have scrolled | `ChatTranscriptSlots.onScroll` |
| Choose the color of a failed message or call | `ChatTranscriptLook.failureColor` |
| Say why a turn failed in your own composer only | `ChatTranscriptLook.showsFailure` |

To fit the composer to your design, change these fields of `ComposerOptions`:

| To do this | Set |
| --- | --- |
| Make the round buttons larger for a finger | `pressSize` |
| Change the room inside the composer, or its corner | `padding`, `cornerRadius` |
| Draw a blur or a picture behind the composer | `ground` |
| Hide the button for files | `showsAttach` |
| Change what the pills stand on | `pillFill` |
| Let the messages scroll behind the pills | `pillsFloat` |

While a reply runs, the row composer shows a pill that says what the reply does and for how long: "Thinking" or "Working". Each of the three states has its own label: the model thinks, a tool runs, or neither. To draw the words yourself, set `ComposerOptions.pillWords`. It gets a `ComposerWorking` with the state, the time and the tools that run. To keep the pill at one width when its words change, set `ComposerOptions.workingWidth`.

A picture or video from a tool can have a `description`, which the tool gives on the server. VoiceOver reads it as the name of the file. Without one, the name is "Image" or "Video".

## Choose what a reply can load and open

A model writes the text of a reply, and text that the model read can change what it writes. So a reply does two things only when you or the person allow them:

- **Pictures in the text.** The address of a picture can carry words of the conversation to its host. Until the person taps it, the reply shows the picture's name and host. To load pictures from your own hosts at once, name the hosts. Pictures that a tool returns always load. A web address that does not name its host in the usual way, such as `https:example.com/a.png`, shows as words and never loads.
- **Links.** Web, mail and phone links open. A link with another scheme, such as `myapp:`, shows as plain text until you name the scheme.

```swift
struct TrustingChat: View {
  let chat: ChatController

  var body: some View {
    TheoremChat(chat)
      .theoremPictures(from: .only(["cdn.example.com"]))
      .theoremLinks(alsoOpen: ["myapp"])
  }
}
```

To load pictures from every host, as the web screens do, pass `.any`.

## Build your own interface

Use the controllers when you draw everything in the app. `state` changes on the main thread, and SwiftUI follows it.

```swift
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
```

| Controller | Use it for |
| --- | --- |
| `ChatController` | A chat |
| `LiveCallController` | A live call |
| `DecisionController` | A decision profile |
| `EmbeddingController`, `EmbeddingIndexController` | An embedding profile |
| `HostController` | A host's own functions |
| `InterfaceController` | The description of a profile |
| `HostRequests` | One request at a time, without state |

To use parts of the ready-made screens in a screen of your own, add `theoremSurface()` to the view around them.

## Save values as JSON

Some values hold JSON whose fields have an order, such as what a tool returned. `JSONDecoder` and `JSONEncoder` lose that order. To save such a value, use `OrderedJSON.encode` and `OrderedJSON.decode`.

A profile is not such a value. Its models and effort levels are Swift dictionaries, which have no order. Do not save a profile to give it to a chat later: the menus of the composer can then change their order. Let the chat ask the host.

## What differs from the web screens

- The composer does not open the keyboard by itself. To open it, set `ComposerOptions.isFocused`.
- Return adds a line to a message on an iPhone. On the web, Enter sends it.
- The week of a date question starts on the first day of the region of the locale. On the web, it starts on Sunday.
- On a phone, the captions of a call are a sheet that starts closed.
- On a narrow screen, a side panel is a sheet.
- An SVG picture is drawn once, at a fixed size, by a web view that is not on the screen. Its scripts do not run, and it does not move.
- A picture in the text of a reply waits for a tap. See [Choose what a reply can load and open](#choose-what-a-reply-can-load-and-open).
- A reply shows at most 8 quotes inside one another, and 16 levels of quotes and lists. Deeper text joins the last level.
- A request that is sent to another host keeps none of the headers that your app added. A request with a body is not sent on, and a WebSocket follows no redirect.
- The package does not keep the screen on during a call. To keep it on, turn off the idle timer of `UIApplication` while the call runs.
- When the app goes to the background, iOS gives a reply about 30 seconds to finish. To read the conversation again when the app returns, call `refresh()` of `ChatController`.

## Work on this package

| Command, from the repository root | What it does |
| --- | --- |
| `deno task swift:build` | Bundles the client core. Run it after a change in `swift/core/`, `web/src/client/` or `react/src/client/`. |
| `deno task swift-wire` | Writes the message types from the schemas |
| `deno task swift-client` | Writes the state types and the names of the lines of text |
| `deno task swift-theme` | Writes the theme values that equal the web theme's tokens today |
| `deno task swift-parity` | Compares what the web packages offer with `swift/parity.json` |
| `deno task swift-screens` | Prints each screen that changed since someone last compared it with its web screen |
| `deno task swift:core` | Runs the shared scenarios in JavaScriptCore on a Mac |

To use the package from this repository, build the client core first. Run this command from the root of the repository, and again after each change. Then add the `swift` folder to your app as a local package.

```bash
deno task swift:build
```

Run `swift test` in the `swift` folder for the tests of the package.

Two tests in `tests/scripts` check the theme against the web theme:

- `gen-swift-theme.test.ts` fails when `ThemeDefaults.swift` is stale.
  It also fails when the web theme lacks a token that the generator maps.
- `swift-theme.test.ts` fails when a Swift colour, radius, shadow, duration or desktop text style differs from the web theme.

After you change the web theme, run `deno task swift-theme` from the repo root. The generated file holds only the values that equal the web theme today. The other values stay hand-written in the theme structs.

If you change a screen, read [Keep the two screens the same](https://github.com/masudl-hub/theoremai/blob/main/CONTRIBUTING.md#keep-the-two-screens-the-same).

Before you change what the server sends, read [Keep installed apps working](https://github.com/masudl-hub/theoremai/blob/main/swift/old-app/README.md).
