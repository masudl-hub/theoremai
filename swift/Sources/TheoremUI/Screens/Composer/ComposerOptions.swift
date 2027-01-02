import SwiftUI
import Theorem
import TheoremWire

/// Where the composer puts its controls.
public enum ComposerLayout: Sendable, Hashable {
  /// Attach over the field, and the controls and send under it.
  case stacked
  /// All on one line, until the text needs more than one.
  case row
}

/// A pill of the app's own over the row composer, after Theorem's.
public struct ComposerPill: Identifiable {
  public var id: String
  public var label: String
  public var icon: TheoremIcon?
  /// What a press does. A pill without it only shows.
  public var action: (@MainActor () -> Void)?

  public init(
    id: String, label: String, icon: TheoremIcon? = nil, action: (@MainActor () -> Void)? = nil
  ) {
    self.id = id
    self.label = label
    self.icon = icon
    self.action = action
  }
}

/// How the composer takes photos and videos from another device, such as a phone.
@MainActor public struct ComposerAnotherDevice {
  public var host: any AnotherDeviceCaptureHost
  public var look: QrLook
  /// The app's mark at the centre of the code.
  public var mark: AnyView?

  public init(_ host: any AnotherDeviceCaptureHost, look: QrLook = .dots, mark: AnyView? = nil) {
    self.host = host
    self.look = look
    self.mark = mark
  }
}

/// The words of one of Theorem's pills.
public enum ComposerPillWords: Sendable, Hashable {
  /// A reply runs.
  case working(ComposerWorking)
  /// A tool runs in the background. `tool` is its name.
  case background(String, tool: String)

  public var text: String {
    switch self {
    case .working(let working): working.text
    case .background(let text, _): text
    }
  }
}

/// What the pill of a running reply says, and what an app needs to say it another way.
public struct ComposerWorking: Sendable, Hashable {
  /// What the reply does now. A tool that runs comes before the model's thinking.
  public enum Doing: Sendable, Hashable { case thinking, tool, other }

  /// A tool that runs, with its label as a row of the chat says it.
  public struct Tool: Sendable, Hashable, Identifiable {
    public var id: String
    public var name: String
    public var label: String

    public init(id: String, name: String, label: String) {
      self.id = id
      self.name = name
      self.label = label
    }
  }

  public var text: String
  public var doing: Doing
  /// How long the reply has run, in seconds. Nil until its start is known.
  public var elapsed: TimeInterval?
  /// `elapsed` in words, such as "5s".
  public var duration: String?
  /// The tools that run, oldest first.
  public var tools: [Tool]

  public init(
    text: String, doing: Doing, elapsed: TimeInterval? = nil, duration: String? = nil,
    tools: [Tool] = []
  ) {
    self.text = text
    self.doing = doing
    self.elapsed = elapsed
    self.duration = duration
    self.tools = tools
  }
}

/// What the composer has to say: why it did not send, or a word from the app.
public struct ComposerStatus: Sendable, Hashable {
  public enum Kind: Sendable, Hashable { case warning, error }
  public var kind: Kind
  public var message: String

  public init(_ kind: Kind, _ message: String) {
    self.kind = kind
    self.message = message
  }
}

/// The composer's voice note, for an app that draws it.
public enum ComposerVoice {
  /// The microphone is on. `level` is how loud it is now, from 0 to 1: read it on each frame.
  case recording(since: Date, level: @MainActor () -> Double, stop: @MainActor () -> Void)
  /// A note waits to go with the message.
  case waiting(ClientFile, remove: @MainActor () -> Void)
}

/// How a chat's composer works and what the app draws of it. All of it can be left out.
///
/// ```swift
/// var options = ComposerOptions()
/// options.layout = .row
/// options.triggers = [ComposerTrigger("@") { await people(named: $0) }]
/// ```
@MainActor public struct ComposerOptions {
  /// The words in the empty field. They name the profile when left out.
  public var placeholder: String?
  /// Set it to true to put the keyboard in the field; the composer keeps it up to date.
  public var isFocused: Binding<Bool>?
  /// Lets the app write in the field.
  public var field: ComposerField?
  public var layout = ComposerLayout.stacked
  /// How wide and tall the round buttons are, before the person's text size.
  public var pressSize: CGFloat = 32
  /// The room between the composer's edge and what is in it. 12 when left out.
  public var padding: CGFloat?
  /// The composer's own corner. The theme's `radius.chat` when left out.
  public var cornerRadius: CGFloat?
  /// Draws what is behind the composer, such as a blur. It is cut to the composer's shape and keeps
  /// the theme's shadow. The theme's `popover` colour when left out.
  public var ground: (@MainActor () -> AnyView)?
  /// Whether the button for files shows. In the row layout, its change can be animated.
  public var showsAttach = true
  /// Characters that open a list of suggestions, such as `@`.
  public var triggers: [ComposerTrigger] = []
  /// Writes a ref as words. `TheoremChatComposer` uses the chat's own when this is left out.
  public var refWords: RefWords?
  /// Draws a ref in the field, in place of a pill with its words. It must have a size of its own.
  public var ref: (@MainActor (_ ref: Wire.PartRef, _ words: String) -> AnyView)?
  /// The app's own pills. The row layout shows them.
  public var pills: [ComposerPill] = []
  /// How a pill words a tool that runs. The app's `TheoremLabels` decide when this is left out.
  public var toolLabelCase: Client.ToolLabelCase?
  @MainActor var labelCase: Client.ToolLabelCase {
    toolLabelCase ?? TheoremLabels.shared.toolLabelCase
  }
  /// Takes the place of send while there is nothing to send, such as a button for a call.
  public var emptyAction: AnyView?
  /// Draws the status. `dismiss` clears it, where it is the composer's to clear.
  public var status:
    (@MainActor (_ status: ComposerStatus, _ dismiss: (@MainActor () -> Void)?) -> AnyView)?
  /// What the pills stand on. The theme's `popover` colour when left out.
  public var pillFill: ThemeColor?
  /// Whether the pills stand over what is behind them and take no room of their own, as over a
  /// conversation that scrolls under them. The row layout's pills take room when this is off.
  public var pillsFloat = false
  /// Draws the words of Theorem's pills.
  public var pillWords: (@MainActor (ComposerPillWords) -> AnyView)?
  /// One width for the words of the pill of a running reply, so that it stays still when they
  /// change. The pill is as wide as its words when this is left out.
  public var workingWidth: CGFloat?
  /// Draws the voice note. While the microphone is on it covers the composer.
  public var voice: (@MainActor (ComposerVoice) -> AnyView)?
  /// Takes the place of the menus for the model and the effort.
  public var generation: AnyView?
  /// One line under the composer.
  public var footnote: AnyView?
  /// The app's own status. It stops no message.
  public var notice: ComposerStatus?
  /// The `held` of the chat whose words the person hid. Messages stay held.
  public var hiddenHold: Client.ChatHeld?
  /// Whether a card of questions takes the composer's place. Without it the person answers in words.
  public var showsQuestions = true
  /// What the app draws of the card of questions.
  public var questions = AskSlots()
  /// The answers that a card of questions opens on, such as those kept from before.
  public var questionsDraft: Client.AskDraft?
  /// Told of each change to the answers, to keep them.
  public var onQuestionsDraftChange: ((Client.AskDraft) -> Void)?
  /// Photos and videos from another device, where the profile allows them.
  public var anotherDevice: ComposerAnotherDevice?

  public init() {}
}

/// What a composer shows.
@MainActor public struct ComposerContent {
  public var profile: Wire.ProfileInterfaceText
  public var draft = ComposerDraft()
  /// The files that go with the message.
  public var files: [ClientFile] = []
  /// The voice note that goes with the message.
  public var voice: [ClientFile] = []
  /// Messages that wait for their turn.
  public var messages: [Client.ComposerPendingMessage] = []
  public var issues: [Client.AttachmentValidationIssue] = []
  public var phase = Client.ComposerRunPhase.idle
  public var held: Client.ChatHeld?
  public var failure: Client.ClientFailure?
  /// The models, efforts and options that the person can choose from.
  public var pickers = Client.ComposerPickers(
    models: [], model: nil, efforts: [], effort: nil, options: [])
  public var backgroundJobs: [Client.RunningTool] = []
  /// When the reply started.
  public var workingSince: Date?
  /// The model thinks now.
  public var isThinking = false
  /// The tools that the reply waits for, oldest first.
  public var runningTools: [Client.RunningTool] = []
  /// The card of questions that waits for answers.
  public var asked: Client.AskAsked?

  public init(profile: Wire.ProfileInterfaceText) { self.profile = profile }
}

/// What a composer does. A control whose action is nil is not drawn.
@MainActor public struct ComposerActions {
  /// The person changed the text or its refs.
  public var draft: (ComposerDraft) -> Void
  /// Sends, or queues while a reply runs. Also called for a message that a hold keeps back.
  public var submit: () -> Void
  public var stop: () -> Void
  /// One of the other ways to send.
  public var menu: (Client.ComposerMenuAction) -> Void = { _ in }
  /// The files after a change, those that were there included.
  public var files: ([ClientFile]) -> Void = { _ in }
  /// The voice note after a change, or none.
  public var voice: ([ClientFile]) -> Void = { _ in }
  public var editMessage: ((_ id: String) -> Void)?
  public var queueMessage: ((_ id: String) -> Void)?
  public var sendMessage: ((Client.ComposerPendingMessage) -> Void)?
  public var moveMessage: ((_ id: String, _ up: Bool) -> Void)?
  public var removeMessage: ((_ id: String) -> Void)?
  public var generation: (_ model: String, _ effort: String?) -> Void = { _, _ in }
  public var option: (_ name: String, _ value: String) -> Void = { _, _ in }
  /// Answers the card of questions. It gives back what is wrong with the answers, or nothing.
  public var answer: (Client.AskSend) async -> [Client.AskIssue] = { _ in [] }

  public init(
    draft: @escaping (ComposerDraft) -> Void, submit: @escaping () -> Void,
    stop: @escaping () -> Void
  ) {
    self.draft = draft
    self.submit = submit
    self.stop = stop
  }
}
