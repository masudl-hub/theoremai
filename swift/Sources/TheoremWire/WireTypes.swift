// Written by `deno task swift-wire` from the schemas of the wire. Do not edit it.

/// The types of the wire.
public enum Wire {}

/// The wire an app built with these types speaks, and the header that carries it.
public enum WireVersion {
  public static let current = 1
  public static let oldestServed = 1
  public static let header = "x-theorem-wire"
}

extension Wire {
  public struct Abandon: Codable, Hashable, Sendable {
    public var callId: String
    public var operationId: String

    public init(
      callId: String,
      operationId: String
    ) {
      self.callId = callId
      self.operationId = operationId
    }
  }

  public enum Access: RawRepresentable, Codable, Hashable, Sendable {
    case readOnly
    case readWrite
    case destructive
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "read-only": self = .readOnly
      case "read-write": self = .readWrite
      case "destructive": self = .destructive
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .readOnly: "read-only"
      case .readWrite: "read-write"
      case .destructive: "destructive"
      case .unknown(let value): value
      }
    }
  }

  public enum Action: RawRepresentable, Codable, Hashable, Sendable {
    case allow
    case redact
    case flag
    case block
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "allow": self = .allow
      case "redact": self = .redact
      case "flag": self = .flag
      case "block": self = .block
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .allow: "allow"
      case .redact: "redact"
      case .flag: "flag"
      case .block: "block"
      case .unknown(let value): value
      }
    }
  }

  public enum ActivityHandling: RawRepresentable, Codable, Hashable, Sendable {
    case startofactivityinterrupts
    case nointerruption
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "START_OF_ACTIVITY_INTERRUPTS": self = .startofactivityinterrupts
      case "NO_INTERRUPTION": self = .nointerruption
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .startofactivityinterrupts: "START_OF_ACTIVITY_INTERRUPTS"
      case .nointerruption: "NO_INTERRUPTION"
      case .unknown(let value): value
      }
    }
  }

  public struct Allow: Codable, Hashable, Sendable {
    public var ungiven_images: UngivenImages
    public var ungiven_links: UngivenImages

    public init(
      ungiven_images: UngivenImages,
      ungiven_links: UngivenImages
    ) {
      self.ungiven_images = ungiven_images
      self.ungiven_links = ungiven_links
    }
  }

  public enum AllowContinue: RawRepresentable, Codable, Hashable, Sendable {
    case length
    case streamIncomplete
    case providerError
    case answerMissing
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "length": self = .length
      case "stream_incomplete": self = .streamIncomplete
      case "provider_error": self = .providerError
      case "answer_missing": self = .answerMissing
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .length: "length"
      case .streamIncomplete: "stream_incomplete"
      case .providerError: "provider_error"
      case .answerMissing: "answer_missing"
      case .unknown(let value): value
      }
    }
  }

  public struct Allows: Codable, Hashable, Sendable {
    public var agentDecides: Bool
    public var somethingElse: Bool
    public var skip: Bool

    public init(
      agentDecides: Bool,
      somethingElse: Bool,
      skip: Bool
    ) {
      self.agentDecides = agentDecides
      self.somethingElse = somethingElse
      self.skip = skip
    }
  }

  /// Told apart by `kind`.
  public enum Answer: Codable, Hashable, Sendable {
    case textarea(AnswerTextarea)
    case select(AnswerSelect)
    case scale(AnswerScale)
    case number(AnswerNumber)
    case date(AnswerDate)
    case ranking(AnswerSelect)
    case allocation(AnswerAllocation)
    case constraintList(AnswerConstraintList)
    case mediaUpload(AnswerMediaUpload)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "textarea": self = .textarea(try AnswerTextarea(from: decoder))
      case "select": self = .select(try AnswerSelect(from: decoder))
      case "scale": self = .scale(try AnswerScale(from: decoder))
      case "number": self = .number(try AnswerNumber(from: decoder))
      case "date": self = .date(try AnswerDate(from: decoder))
      case "ranking": self = .ranking(try AnswerSelect(from: decoder))
      case "allocation": self = .allocation(try AnswerAllocation(from: decoder))
      case "constraint_list": self = .constraintList(try AnswerConstraintList(from: decoder))
      case "media_upload": self = .mediaUpload(try AnswerMediaUpload(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .textarea(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("textarea", forKey: .key)
        try value.encode(to: encoder)
      case .select(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("select", forKey: .key)
        try value.encode(to: encoder)
      case .scale(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("scale", forKey: .key)
        try value.encode(to: encoder)
      case .number(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("number", forKey: .key)
        try value.encode(to: encoder)
      case .date(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("date", forKey: .key)
        try value.encode(to: encoder)
      case .ranking(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ranking", forKey: .key)
        try value.encode(to: encoder)
      case .allocation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("allocation", forKey: .key)
        try value.encode(to: encoder)
      case .constraintList(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("constraint_list", forKey: .key)
        try value.encode(to: encoder)
      case .mediaUpload(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media_upload", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var questionId: String? {
      switch self {
      case .textarea(let value): value.questionId
      case .select(let value): value.questionId
      case .scale(let value): value.questionId
      case .number(let value): value.questionId
      case .date(let value): value.questionId
      case .ranking(let value): value.questionId
      case .allocation(let value): value.questionId
      case .constraintList(let value): value.questionId
      case .mediaUpload(let value): value.questionId
      case .unknown(let value): value["questionId"]?.string
      }
    }
  }

  public struct AnswerAllocation: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: SelectMode
    public var value: [String: Int]?
    public var somethingElse: String?
    public var text: String?

    public init(
      questionId: String,
      mode: SelectMode,
      value: [String: Int]? = nil,
      somethingElse: String? = nil,
      text: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
      self.somethingElse = somethingElse
      self.text = text
    }
  }

  public struct AnswerConstraintList: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: SelectMode
    public var value: ConstraintListValue?
    public var somethingElse: String?
    public var text: String?

    public init(
      questionId: String,
      mode: SelectMode,
      value: ConstraintListValue? = nil,
      somethingElse: String? = nil,
      text: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
      self.somethingElse = somethingElse
      self.text = text
    }
  }

  public struct AnswerDate: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: SelectMode
    public var value: DateValue?
    public var somethingElse: String?
    public var text: String?

    public init(
      questionId: String,
      mode: SelectMode,
      value: DateValue? = nil,
      somethingElse: String? = nil,
      text: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
      self.somethingElse = somethingElse
      self.text = text
    }
  }

  public struct AnswerMediaUpload: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: TextareaMode
    public var value: [MediaUploadValue]?

    public init(
      questionId: String,
      mode: TextareaMode,
      value: [MediaUploadValue]? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
    }
  }

  public struct AnswerNumber: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: SelectMode
    public var value: Double?
    public var somethingElse: String?
    public var text: String?

    public init(
      questionId: String,
      mode: SelectMode,
      value: Double? = nil,
      somethingElse: String? = nil,
      text: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
      self.somethingElse = somethingElse
      self.text = text
    }
  }

  public struct AnswerScale: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: SelectMode
    public var value: Int?
    public var somethingElse: String?
    public var text: String?

    public init(
      questionId: String,
      mode: SelectMode,
      value: Int? = nil,
      somethingElse: String? = nil,
      text: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
      self.somethingElse = somethingElse
      self.text = text
    }
  }

  public struct AnswerSelect: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: SelectMode
    public var value: [String]?
    public var somethingElse: String?
    public var text: String?

    public init(
      questionId: String,
      mode: SelectMode,
      value: [String]? = nil,
      somethingElse: String? = nil,
      text: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
      self.somethingElse = somethingElse
      self.text = text
    }
  }

  public struct AnswerTextarea: Codable, Hashable, Sendable {
    public var questionId: String
    public var mode: TextareaMode
    public var value: String?

    public init(
      questionId: String,
      mode: TextareaMode,
      value: String? = nil
    ) {
      self.questionId = questionId
      self.mode = mode
      self.value = value
    }
  }

  public struct AnswersAnswered: Codable, Hashable, Sendable {
    public var callId: String
    public var answers: [Answer]

    public init(
      callId: String,
      answers: [Answer]
    ) {
      self.callId = callId
      self.answers = answers
    }
  }

  public struct AnswersSkipped: Codable, Hashable, Sendable {
    public var callId: String

    public init(
      callId: String
    ) {
      self.callId = callId
    }
  }

  public enum ApprovalKind: RawRepresentable, Codable, Hashable, Sendable {
    case confirmation
    case permission
    case page
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "confirmation": self = .confirmation
      case "permission": self = .permission
      case "page": self = .page
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .confirmation: "confirmation"
      case .permission: "permission"
      case .page: "page"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `status`.
  public enum AskResponse: Codable, Hashable, Sendable {
    case answered(AnswersAnswered)
    case skipped(AnswersSkipped)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "status" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "answered": self = .answered(try AnswersAnswered(from: decoder))
      case "skipped": self = .skipped(try AnswersSkipped(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .answered(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("answered", forKey: .key)
        try value.encode(to: encoder)
      case .skipped(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("skipped", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var callId: String? {
      switch self {
      case .answered(let value): value.callId
      case .skipped(let value): value.callId
      case .unknown(let value): value["callId"]?.string
      }
    }
  }

  public enum AtStepLimit: RawRepresentable, Codable, Hashable, Sendable {
    case stop
    case answer
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "stop": self = .stop
      case "answer": self = .answer
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .stop: "stop"
      case .answer: "answer"
      case .unknown(let value): value
      }
    }
  }

  public struct Attachment: Codable, Hashable, Sendable {
    public var name: String
    public var mimeType: String
    public var data: String

    public init(
      name: String,
      mimeType: String,
      data: String
    ) {
      self.name = name
      self.mimeType = mimeType
      self.data = data
    }
  }

  public struct Attachments: Codable, Hashable, Sendable {
    public var accept: [String]
    public var acceptAttr: String
    public var anotherDevice: Bool

    public init(
      accept: [String],
      acceptAttr: String,
      anotherDevice: Bool
    ) {
      self.accept = accept
      self.acceptAttr = acceptAttr
      self.anotherDevice = anotherDevice
    }
  }

  public enum AttemptReason: RawRepresentable, Codable, Hashable, Sendable {
    case validation
    case egress
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "validation": self = .validation
      case "egress": self = .egress
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .validation: "validation"
      case .egress: "egress"
      case .unknown(let value): value
      }
    }
  }

  public struct AuthChallenge: Codable, Hashable, Sendable {
    public var slot: String
    public var authType: AuthType
    public var service: String
    public var message: String
    public var authorizationUrl: String?
    public var state: String?
    public var issuer: String?
    public var resource: String?
    public var requiredScopes: [String]?

    public init(
      slot: String,
      authType: AuthType,
      service: String,
      message: String,
      authorizationUrl: String? = nil,
      state: String? = nil,
      issuer: String? = nil,
      resource: String? = nil,
      requiredScopes: [String]? = nil
    ) {
      self.slot = slot
      self.authType = authType
      self.service = service
      self.message = message
      self.authorizationUrl = authorizationUrl
      self.state = state
      self.issuer = issuer
      self.resource = resource
      self.requiredScopes = requiredScopes
    }
  }

  public enum AuthType: RawRepresentable, Codable, Hashable, Sendable {
    case bearer
    case apiKey
    case oauth2
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "bearer": self = .bearer
      case "api_key": self = .apiKey
      case "oauth2": self = .oauth2
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .bearer: "bearer"
      case .apiKey: "api_key"
      case .oauth2: "oauth2"
      case .unknown(let value): value
      }
    }
  }

  public struct AwaitingUserInput: Codable, Hashable, Sendable {
    public var status: String
    public var kind: String
    public var prompt: String
    public var card: Card
    public var allows: Allows

    public init(
      status: String = "awaiting_user_input",
      kind: String = "questions",
      prompt: String,
      card: Card,
      allows: Allows
    ) {
      self.status = status
      self.kind = kind
      self.prompt = prompt
      self.card = card
      self.allows = allows
    }
  }

  public enum Behavior: RawRepresentable, Codable, Hashable, Sendable {
    case blocking
    case nonblocking
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "BLOCKING": self = .blocking
      case "NON_BLOCKING": self = .nonblocking
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .blocking: "BLOCKING"
      case .nonblocking: "NON_BLOCKING"
      case .unknown(let value): value
      }
    }
  }

  public struct BlockedReply: Codable, Hashable, Sendable {
    public var onBlock: OnBlock
    public var maxRetries: Double

    public init(
      onBlock: OnBlock,
      maxRetries: Double
    ) {
      self.onBlock = onBlock
      self.maxRetries = maxRetries
    }
  }

  public enum Boundary: RawRepresentable, Codable, Hashable, Sendable {
    case user
    case attachment
    case voice
    case options
    case context
    case history
    case injected
    case system
    case repair
    case liveUser
    case toolArgumentsFunction
    case toolArgumentsHttp
    case toolArgumentsMcp
    case toolArgumentsAgent
    case toolOutputFunction
    case toolOutputHttp
    case toolOutputMcp
    case toolOutputAgent
    case toolFailureFunction
    case toolFailureHttp
    case toolFailureMcp
    case toolFailureAgent
    case toolShownFunction
    case toolShownHttp
    case toolShownMcp
    case toolShownAgent
    case reply
    case replyStructured
    case liveReply
    case thought
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "user": self = .user
      case "attachment": self = .attachment
      case "voice": self = .voice
      case "options": self = .options
      case "context": self = .context
      case "history": self = .history
      case "injected": self = .injected
      case "system": self = .system
      case "repair": self = .repair
      case "live_user": self = .liveUser
      case "tool_arguments_function": self = .toolArgumentsFunction
      case "tool_arguments_http": self = .toolArgumentsHttp
      case "tool_arguments_mcp": self = .toolArgumentsMcp
      case "tool_arguments_agent": self = .toolArgumentsAgent
      case "tool_output_function": self = .toolOutputFunction
      case "tool_output_http": self = .toolOutputHttp
      case "tool_output_mcp": self = .toolOutputMcp
      case "tool_output_agent": self = .toolOutputAgent
      case "tool_failure_function": self = .toolFailureFunction
      case "tool_failure_http": self = .toolFailureHttp
      case "tool_failure_mcp": self = .toolFailureMcp
      case "tool_failure_agent": self = .toolFailureAgent
      case "tool_shown_function": self = .toolShownFunction
      case "tool_shown_http": self = .toolShownHttp
      case "tool_shown_mcp": self = .toolShownMcp
      case "tool_shown_agent": self = .toolShownAgent
      case "reply": self = .reply
      case "reply_structured": self = .replyStructured
      case "live_reply": self = .liveReply
      case "thought": self = .thought
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .user: "user"
      case .attachment: "attachment"
      case .voice: "voice"
      case .options: "options"
      case .context: "context"
      case .history: "history"
      case .injected: "injected"
      case .system: "system"
      case .repair: "repair"
      case .liveUser: "live_user"
      case .toolArgumentsFunction: "tool_arguments_function"
      case .toolArgumentsHttp: "tool_arguments_http"
      case .toolArgumentsMcp: "tool_arguments_mcp"
      case .toolArgumentsAgent: "tool_arguments_agent"
      case .toolOutputFunction: "tool_output_function"
      case .toolOutputHttp: "tool_output_http"
      case .toolOutputMcp: "tool_output_mcp"
      case .toolOutputAgent: "tool_output_agent"
      case .toolFailureFunction: "tool_failure_function"
      case .toolFailureHttp: "tool_failure_http"
      case .toolFailureMcp: "tool_failure_mcp"
      case .toolFailureAgent: "tool_failure_agent"
      case .toolShownFunction: "tool_shown_function"
      case .toolShownHttp: "tool_shown_http"
      case .toolShownMcp: "tool_shown_mcp"
      case .toolShownAgent: "tool_shown_agent"
      case .reply: "reply"
      case .replyStructured: "reply_structured"
      case .liveReply: "live_reply"
      case .thought: "thought"
      case .unknown(let value): value
      }
    }
  }

  public struct ByModality: Codable, Hashable, Sendable {
    public var input: [String: Double]?
    public var output: [String: Double]?
    public var cached: [String: Double]?

    public init(
      input: [String: Double]? = nil,
      output: [String: Double]? = nil,
      cached: [String: Double]? = nil
    ) {
      self.input = input
      self.output = output
      self.cached = cached
    }
  }

  public struct Card: Codable, Hashable, Sendable {
    public var title: String
    public var prompt: String?
    public var submitLabel: String?
    public var questions: [Question]

    public init(
      title: String,
      prompt: String? = nil,
      submitLabel: String? = nil,
      questions: [Question]
    ) {
      self.title = title
      self.prompt = prompt
      self.submitLabel = submitLabel
      self.questions = questions
    }
  }

  public struct Cause: Codable, Hashable, Sendable {
    public var kind: String
    public var message: String

    public init(
      kind: String = "rewrite_unreadable",
      message: String
    ) {
      self.kind = kind
      self.message = message
    }
  }

  /// Told apart by `type`.
  public enum ChatLine: Codable, Hashable, Sendable {
    case providerCheckpoint(ChatLineProviderCheckpoint)
    case providerWarning(ChatLineProviderWarning)
    case text(UserTextPartText)
    case thought(UserTextPartText)
    case thinking
    case line(ChatLineLine)
    case custom(ChatLineCustom)
    case structured(ChatLineStructured)
    case structuredDraft(UserTextPartText)
    case attempt(ChatLineAttempt)
    case resend(ChatLineResend)
    case lateResults(ChatLineLateResults)
    case media(ChatLineMedia)
    case grounding(ChatLineGrounding)
    case citation(ChatLineCitation)
    case compaction(ChatLineCompaction)
    case evidence(ChatLineEvidence)
    case tokens(ChatLineTokens)
    case session(ChatLineSession)
    case guardrail(ChatLineGuardrail)
    case stage(ChatLineStage)
    case toolDraft(ChatLineToolDraft)
    case clientRenderableDraft(ChatLineClientRenderableDraft)
    case clientRenderable(ChatLineClientRenderable)
    case tool(ChatLineTool)
    case hookFailed(ChatLineHookFailed)
    case error(ChatLineError)
    case done(ChatLineDone)
    case conversation(ChatLineConversation)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "provider_checkpoint": self = .providerCheckpoint(try ChatLineProviderCheckpoint(from: decoder))
      case "provider_warning": self = .providerWarning(try ChatLineProviderWarning(from: decoder))
      case "text": self = .text(try UserTextPartText(from: decoder))
      case "thought": self = .thought(try UserTextPartText(from: decoder))
      case "thinking": self = .thinking
      case "line": self = .line(try ChatLineLine(from: decoder))
      case "custom": self = .custom(try ChatLineCustom(from: decoder))
      case "structured": self = .structured(try ChatLineStructured(from: decoder))
      case "structured_draft": self = .structuredDraft(try UserTextPartText(from: decoder))
      case "attempt": self = .attempt(try ChatLineAttempt(from: decoder))
      case "resend": self = .resend(try ChatLineResend(from: decoder))
      case "late_results": self = .lateResults(try ChatLineLateResults(from: decoder))
      case "media": self = .media(try ChatLineMedia(from: decoder))
      case "grounding": self = .grounding(try ChatLineGrounding(from: decoder))
      case "citation": self = .citation(try ChatLineCitation(from: decoder))
      case "compaction": self = .compaction(try ChatLineCompaction(from: decoder))
      case "evidence": self = .evidence(try ChatLineEvidence(from: decoder))
      case "tokens": self = .tokens(try ChatLineTokens(from: decoder))
      case "session": self = .session(try ChatLineSession(from: decoder))
      case "guardrail": self = .guardrail(try ChatLineGuardrail(from: decoder))
      case "stage": self = .stage(try ChatLineStage(from: decoder))
      case "tool_draft": self = .toolDraft(try ChatLineToolDraft(from: decoder))
      case "client_renderable_draft": self = .clientRenderableDraft(try ChatLineClientRenderableDraft(from: decoder))
      case "client_renderable": self = .clientRenderable(try ChatLineClientRenderable(from: decoder))
      case "tool": self = .tool(try ChatLineTool(from: decoder))
      case "hook_failed": self = .hookFailed(try ChatLineHookFailed(from: decoder))
      case "error": self = .error(try ChatLineError(from: decoder))
      case "done": self = .done(try ChatLineDone(from: decoder))
      case "conversation": self = .conversation(try ChatLineConversation(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .providerCheckpoint(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("provider_checkpoint", forKey: .key)
        try value.encode(to: encoder)
      case .providerWarning(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("provider_warning", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .thought(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("thought", forKey: .key)
        try value.encode(to: encoder)
      case .thinking:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("thinking", forKey: .key)
      case .line(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("line", forKey: .key)
        try value.encode(to: encoder)
      case .custom(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("custom", forKey: .key)
        try value.encode(to: encoder)
      case .structured(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("structured", forKey: .key)
        try value.encode(to: encoder)
      case .structuredDraft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("structured_draft", forKey: .key)
        try value.encode(to: encoder)
      case .attempt(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("attempt", forKey: .key)
        try value.encode(to: encoder)
      case .resend(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("resend", forKey: .key)
        try value.encode(to: encoder)
      case .lateResults(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("late_results", forKey: .key)
        try value.encode(to: encoder)
      case .media(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media", forKey: .key)
        try value.encode(to: encoder)
      case .grounding(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("grounding", forKey: .key)
        try value.encode(to: encoder)
      case .citation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("citation", forKey: .key)
        try value.encode(to: encoder)
      case .compaction(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("compaction", forKey: .key)
        try value.encode(to: encoder)
      case .evidence(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("evidence", forKey: .key)
        try value.encode(to: encoder)
      case .tokens(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tokens", forKey: .key)
        try value.encode(to: encoder)
      case .session(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("session", forKey: .key)
        try value.encode(to: encoder)
      case .guardrail(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("guardrail", forKey: .key)
        try value.encode(to: encoder)
      case .stage(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("stage", forKey: .key)
        try value.encode(to: encoder)
      case .toolDraft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool_draft", forKey: .key)
        try value.encode(to: encoder)
      case .clientRenderableDraft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("client_renderable_draft", forKey: .key)
        try value.encode(to: encoder)
      case .clientRenderable(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("client_renderable", forKey: .key)
        try value.encode(to: encoder)
      case .tool(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool", forKey: .key)
        try value.encode(to: encoder)
      case .hookFailed(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("hook_failed", forKey: .key)
        try value.encode(to: encoder)
      case .error(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("error", forKey: .key)
        try value.encode(to: encoder)
      case .done(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("done", forKey: .key)
        try value.encode(to: encoder)
      case .conversation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("conversation", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct ChatLineAttempt: Codable, Hashable, Sendable {
    public var attempt: Int
    public var reason: AttemptReason

    public init(
      attempt: Int,
      reason: AttemptReason
    ) {
      self.attempt = attempt
      self.reason = reason
    }
  }

  public struct ChatLineCitation: Codable, Hashable, Sendable {
    public var sources: [Source]
    public var callId: String?

    public init(
      sources: [Source],
      callId: String? = nil
    ) {
      self.sources = sources
      self.callId = callId
    }
  }

  public struct ChatLineClientRenderable: Codable, Hashable, Sendable {
    public var callId: String
    public var name: String
    public var replaces: String?
    public var content: JSONObject

    public init(
      callId: String,
      name: String,
      replaces: String? = nil,
      content: JSONObject
    ) {
      self.callId = callId
      self.name = name
      self.replaces = replaces
      self.content = content
    }
  }

  public struct ChatLineClientRenderableDraft: Codable, Hashable, Sendable {
    public var callId: String
    public var name: String
    public var replaces: String?
    public var field: String
    public var text: String

    public init(
      callId: String,
      name: String,
      replaces: String? = nil,
      field: String,
      text: String
    ) {
      self.callId = callId
      self.name = name
      self.replaces = replaces
      self.field = field
      self.text = text
    }
  }

  public struct ChatLineCompaction: Codable, Hashable, Sendable {
    public var timing: String
    public var meter: Meter
    public var tokensBefore: Double
    public var unknownMedia: Double
    public var messagesBefore: Double
    public var messagesAfter: Double
    public var outcome: Outcome
    public var history: [HistoryMessage]
    public var summary: String?
    public var failure: Failure?
    public var providerFailure: Failure?
    public var providerWarning: ProviderWarningWarning?
    public var droppedMedia: Double
    public var tokens: TokenUsage?
    public var providerState: ProviderState?

    public init(
      timing: String = "before",
      meter: Meter,
      tokensBefore: Double,
      unknownMedia: Double,
      messagesBefore: Double,
      messagesAfter: Double,
      outcome: Outcome,
      history: [HistoryMessage],
      summary: String? = nil,
      failure: Failure? = nil,
      providerFailure: Failure? = nil,
      providerWarning: ProviderWarningWarning? = nil,
      droppedMedia: Double,
      tokens: TokenUsage? = nil,
      providerState: ProviderState? = nil
    ) {
      self.timing = timing
      self.meter = meter
      self.tokensBefore = tokensBefore
      self.unknownMedia = unknownMedia
      self.messagesBefore = messagesBefore
      self.messagesAfter = messagesAfter
      self.outcome = outcome
      self.history = history
      self.summary = summary
      self.failure = failure
      self.providerFailure = providerFailure
      self.providerWarning = providerWarning
      self.droppedMedia = droppedMedia
      self.tokens = tokens
      self.providerState = providerState
    }
  }

  public struct ChatLineConversation: Codable, Hashable, Sendable {
    public var ref: String
    public var posted: Bool?
    public var landsAs: [String]?
    public var opened: [String]?

    public init(
      ref: String,
      posted: Bool? = nil,
      landsAs: [String]? = nil,
      opened: [String]? = nil
    ) {
      self.ref = ref
      self.posted = posted
      self.landsAs = landsAs
      self.opened = opened
    }
  }

  public struct ChatLineCustom: Codable, Hashable, Sendable {
    public var kind: String
    public var data: JSONObject

    public init(
      kind: String,
      data: JSONObject
    ) {
      self.kind = kind
      self.data = data
    }
  }

  public struct ChatLineDone: Codable, Hashable, Sendable {
    public var providerState: ProviderState?
    public var tokens: TokenUsage?
    public var traceparent: String?
    public var steps: Int?
    public var compaction: DoneCompaction?
    public var interrupted: Bool?
    public var interactionId: String?
    public var mediaRefused: MediaRefused?
    public var stop: Stop
    public var tools: ToolSnapshot?

    public init(
      providerState: ProviderState? = nil,
      tokens: TokenUsage? = nil,
      traceparent: String? = nil,
      steps: Int? = nil,
      compaction: DoneCompaction? = nil,
      interrupted: Bool? = nil,
      interactionId: String? = nil,
      mediaRefused: MediaRefused? = nil,
      stop: Stop,
      tools: ToolSnapshot? = nil
    ) {
      self.providerState = providerState
      self.tokens = tokens
      self.traceparent = traceparent
      self.steps = steps
      self.compaction = compaction
      self.interrupted = interrupted
      self.interactionId = interactionId
      self.mediaRefused = mediaRefused
      self.stop = stop
      self.tools = tools
    }
  }

  public struct ChatLineError: Codable, Hashable, Sendable {
    public var errorKind: FailureKind
    public var error: String?
    public var errorCopy: ErrorCopy?
    public var errorInternal: String?
    public var refusedMedia: [String]?

    public init(
      errorKind: FailureKind,
      error: String? = nil,
      errorCopy: ErrorCopy? = nil,
      errorInternal: String? = nil,
      refusedMedia: [String]? = nil
    ) {
      self.errorKind = errorKind
      self.error = error
      self.errorCopy = errorCopy
      self.errorInternal = errorInternal
      self.refusedMedia = refusedMedia
    }
  }

  public struct ChatLineEvidence: Codable, Hashable, Sendable {
    public var evidence: Evidence
    public var text: String?
    public var sessionResumptionHandle: String?

    public init(
      evidence: Evidence,
      text: String? = nil,
      sessionResumptionHandle: String? = nil
    ) {
      self.evidence = evidence
      self.text = text
      self.sessionResumptionHandle = sessionResumptionHandle
    }
  }

  public struct ChatLineGrounding: Codable, Hashable, Sendable {
    public var grounding: Grounding

    public init(
      grounding: Grounding
    ) {
      self.grounding = grounding
    }
  }

  public struct ChatLineGuardrail: Codable, Hashable, Sendable {
    public var guardrail: GuardrailEvent

    public init(
      guardrail: GuardrailEvent
    ) {
      self.guardrail = guardrail
    }
  }

  public struct ChatLineHookFailed: Codable, Hashable, Sendable {
    public var hook: Hook
    public var stage: StageStage?
    public var callId: String?
    public var errorKind: FailureKind
    public var errorInternal: String?

    public init(
      hook: Hook,
      stage: StageStage? = nil,
      callId: String? = nil,
      errorKind: FailureKind,
      errorInternal: String? = nil
    ) {
      self.hook = hook
      self.stage = stage
      self.callId = callId
      self.errorKind = errorKind
      self.errorInternal = errorInternal
    }
  }

  public struct ChatLineLateResults: Codable, Hashable, Sendable {
    public var text: String
    public var operationIds: [String]
    public var stage: LateResultsStage
    public var step: Int
    public var inReply: Bool

    public init(
      text: String,
      operationIds: [String],
      stage: LateResultsStage,
      step: Int,
      inReply: Bool
    ) {
      self.text = text
      self.operationIds = operationIds
      self.stage = stage
      self.step = step
      self.inReply = inReply
    }
  }

  public struct ChatLineLine: Codable, Hashable, Sendable {
    public var line: Line

    public init(
      line: Line
    ) {
      self.line = line
    }
  }

  public struct ChatLineMedia: Codable, Hashable, Sendable {
    public var media: LiveClientMessageVideo

    public init(
      media: LiveClientMessageVideo
    ) {
      self.media = media
    }
  }

  public struct ChatLineProviderCheckpoint: Codable, Hashable, Sendable {
    public var providerState: ProviderState
    public var history: [HistoryMessage]?

    public init(
      providerState: ProviderState,
      history: [HistoryMessage]? = nil
    ) {
      self.providerState = providerState
      self.history = history
    }
  }

  public struct ChatLineProviderWarning: Codable, Hashable, Sendable {
    public var warning: ProviderWarningWarning

    public init(
      warning: ProviderWarningWarning
    ) {
      self.warning = warning
    }
  }

  public struct ChatLineResend: Codable, Hashable, Sendable {
    public var stop: Stop
    public var reply: Reply
    public var notice: String?

    public init(
      stop: Stop,
      reply: Reply,
      notice: String? = nil
    ) {
      self.stop = stop
      self.reply = reply
      self.notice = notice
    }
  }

  public struct ChatLineSession: Codable, Hashable, Sendable {
    public var session: Session
    public var errorInternal: String?

    public init(
      session: Session,
      errorInternal: String? = nil
    ) {
      self.session = session
      self.errorInternal = errorInternal
    }
  }

  public struct ChatLineStage: Codable, Hashable, Sendable {
    public var stage: StageStage
    public var callId: String?
    public var toolName: String?
    public var callNotStarted: Bool?
    public var awaiting: Bool?
    public var gate: ToolGate?
    public var stop: Stop?
    public var stageWarnings: [StageWarning]?
    public var injected: [Injected]?
    public var released: Int?
    public var contextReplaced: Bool?
    public var tools: StageTools?
    public var wake: String?

    public init(
      stage: StageStage,
      callId: String? = nil,
      toolName: String? = nil,
      callNotStarted: Bool? = nil,
      awaiting: Bool? = nil,
      gate: ToolGate? = nil,
      stop: Stop? = nil,
      stageWarnings: [StageWarning]? = nil,
      injected: [Injected]? = nil,
      released: Int? = nil,
      contextReplaced: Bool? = nil,
      tools: StageTools? = nil,
      wake: String? = nil
    ) {
      self.stage = stage
      self.callId = callId
      self.toolName = toolName
      self.callNotStarted = callNotStarted
      self.awaiting = awaiting
      self.gate = gate
      self.stop = stop
      self.stageWarnings = stageWarnings
      self.injected = injected
      self.released = released
      self.contextReplaced = contextReplaced
      self.tools = tools
      self.wake = wake
    }
  }

  public struct ChatLineStructured: Codable, Hashable, Sendable {
    public var structured: JSONValue?
    public var removed: [Removed]?
    public var failed: [StructuredFailed]?

    public init(
      structured: JSONValue? = nil,
      removed: [Removed]? = nil,
      failed: [StructuredFailed]? = nil
    ) {
      self.structured = structured
      self.removed = removed
      self.failed = failed
    }

    private enum CodingKeys: String, CodingKey {
      case structured, removed, failed
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.structured = values.contains(.structured) ? try values.decode(JSONValue.self, forKey: .structured) : nil
      self.removed = try values.decodeIfPresent([Removed].self, forKey: .removed)
      self.failed = try values.decodeIfPresent([StructuredFailed].self, forKey: .failed)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(structured, forKey: .structured)
      try values.encodeIfPresent(removed, forKey: .removed)
      try values.encodeIfPresent(failed, forKey: .failed)
    }
  }

  public struct ChatLineTokens: Codable, Hashable, Sendable {
    public var tokens: TokenUsage
    public var interactionId: String?

    public init(
      tokens: TokenUsage,
      interactionId: String? = nil
    ) {
      self.tokens = tokens
      self.interactionId = interactionId
    }
  }

  public struct ChatLineTool: Codable, Hashable, Sendable {
    public var tool: ChatLineToolTool
    public var errorInternal: String?

    public init(
      tool: ChatLineToolTool,
      errorInternal: String? = nil
    ) {
      self.tool = tool
      self.errorInternal = errorInternal
    }
  }

  public struct ChatLineToolDraft: Codable, Hashable, Sendable {
    public var callId: String
    public var name: String
    public var text: String

    public init(
      callId: String,
      name: String,
      text: String
    ) {
      self.callId = callId
      self.name = name
      self.text = text
    }
  }

  /// Told apart by `phase`.
  public enum ChatLineToolTool: Codable, Hashable, Sendable {
    case running(ToolRunning)
    case dispatch(ToolDispatch)
    case progress(ToolProgress)
    case draft(ToolDraft)
    case warning(ToolWarning)
    case complete(ToolComplete)
    case gate(ToolToolGate)
    case background(ToolBackground)
    case error(ToolError)
    case cancel(ToolCancel)
    case request(ToolRequest)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "phase" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decodeIfPresent(String.self, forKey: .key) {
      case "running": self = .running(try ToolRunning(from: decoder))
      case "dispatch": self = .dispatch(try ToolDispatch(from: decoder))
      case "progress": self = .progress(try ToolProgress(from: decoder))
      case "draft": self = .draft(try ToolDraft(from: decoder))
      case "warning": self = .warning(try ToolWarning(from: decoder))
      case "complete": self = .complete(try ToolComplete(from: decoder))
      case "gate": self = .gate(try ToolToolGate(from: decoder))
      case "background": self = .background(try ToolBackground(from: decoder))
      case "error": self = .error(try ToolError(from: decoder))
      case "cancel": self = .cancel(try ToolCancel(from: decoder))
      case nil: self = .request(try ToolRequest(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .running(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("running", forKey: .key)
        try value.encode(to: encoder)
      case .dispatch(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("dispatch", forKey: .key)
        try value.encode(to: encoder)
      case .progress(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("progress", forKey: .key)
        try value.encode(to: encoder)
      case .draft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("draft", forKey: .key)
        try value.encode(to: encoder)
      case .warning(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("warning", forKey: .key)
        try value.encode(to: encoder)
      case .complete(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("complete", forKey: .key)
        try value.encode(to: encoder)
      case .gate(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("gate", forKey: .key)
        try value.encode(to: encoder)
      case .background(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("background", forKey: .key)
        try value.encode(to: encoder)
      case .error(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("error", forKey: .key)
        try value.encode(to: encoder)
      case .cancel(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("cancel", forKey: .key)
        try value.encode(to: encoder)
      case .request(let value):
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var name: String? {
      switch self {
      case .running(let value): value.name
      case .dispatch(let value): value.name
      case .progress(let value): value.name
      case .draft(let value): value.name
      case .warning(let value): value.name
      case .complete(let value): value.name
      case .gate(let value): value.name
      case .background(let value): value.name
      case .error(let value): value.name
      case .cancel(let value): value.name
      case .request(let value): value.name
      case .unknown(let value): value["name"]?.string
      }
    }

    public var callId: String? {
      switch self {
      case .running(let value): value.callId
      case .dispatch(let value): value.callId
      case .progress(let value): value.callId
      case .draft(let value): value.callId
      case .warning(let value): value.callId
      case .complete(let value): value.callId
      case .gate(let value): value.callId
      case .background(let value): value.callId
      case .error(let value): value.callId
      case .cancel(let value): value.callId
      case .request(let value): value.callId
      case .unknown(let value): value["callId"]?.string
      }
    }

    public var operationId: String? {
      switch self {
      case .running(let value): value.operationId
      case .dispatch(let value): value.operationId
      case .progress(let value): value.operationId
      case .draft(let value): value.operationId
      case .warning(let value): value.operationId
      case .complete(let value): value.operationId
      case .gate(let value): value.operationId
      case .background(let value): value.operationId
      case .error(let value): value.operationId
      case .cancel(let value): value.operationId
      case .request(let value): value.operationId
      case .unknown(let value): value["operationId"]?.string
      }
    }
  }

  public struct Choice: Codable, Hashable, Sendable {
    public var value: String
    public var description: String?

    public init(
      value: String,
      description: String? = nil
    ) {
      self.value = value
      self.description = description
    }
  }

  /// Told apart by `type`.
  public enum CompletePart: Codable, Hashable, Sendable {
    case text(CompletePartText)
    case file(CompletePartFile)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try CompletePartText(from: decoder))
      case "image", "audio", "video", "document": self = .file(try CompletePartFile(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .file(let value):
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct CompletePartFile: Codable, Hashable, Sendable {
    public var type: UserFileType
    public var mimeType: String
    public var data: String?
    public var sent: Bool?
    public var metadata: JSONObject?
    public var uri: String?
    public var description: String?

    public init(
      type: UserFileType,
      mimeType: String,
      data: String? = nil,
      sent: Bool? = nil,
      metadata: JSONObject? = nil,
      uri: String? = nil,
      description: String? = nil
    ) {
      self.type = type
      self.mimeType = mimeType
      self.data = data
      self.sent = sent
      self.metadata = metadata
      self.uri = uri
      self.description = description
    }
  }

  public struct CompletePartText: Codable, Hashable, Sendable {
    public var text: String
    public var caption: Bool?

    public init(
      text: String,
      caption: Bool? = nil
    ) {
      self.text = text
      self.caption = caption
    }
  }

  public struct ConstraintListValue: Codable, Hashable, Sendable {
    public var hard: [String]
    public var soft: [String]

    public init(
      hard: [String],
      soft: [String]
    ) {
      self.hard = hard
      self.soft = soft
    }
  }

  public struct ContentOf: Codable, Hashable, Sendable {
    public var only: [String]?
    public var except: [String]?

    public init(
      only: [String]? = nil,
      except: [String]? = nil
    ) {
      self.only = only
      self.except = except
    }
  }

  public struct Context: Codable, Hashable, Sendable {
    public var from: [ContextFrom]
    public var maxChars: Double

    public init(
      from: [ContextFrom],
      maxChars: Double
    ) {
      self.from = from
      self.maxChars = maxChars
    }
  }

  public struct ContextCompression: Codable, Hashable, Sendable {
    public var triggerTokens: Double?
    public var slidingWindow: SlidingWindow

    public init(
      triggerTokens: Double? = nil,
      slidingWindow: SlidingWindow
    ) {
      self.triggerTokens = triggerTokens
      self.slidingWindow = slidingWindow
    }
  }

  public enum ContextFrom: RawRepresentable, Codable, Hashable, Sendable {
    case client
    case server
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "client": self = .client
      case "server": self = .server
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .client: "client"
      case .server: "server"
      case .unknown(let value): value
      }
    }
  }

  public struct ConversationRequest: Codable, Hashable, Sendable {
    public var conversation: String
    public var before: String?

    public init(
      conversation: String,
      before: String? = nil
    ) {
      self.conversation = conversation
      self.before = before
    }
  }

  public struct ConversationView: Codable, Hashable, Sendable {
    public var transcript: [TranscriptBlock]
    public var earlier: String?
    public var paused: Paused?
    public var running: Running?
    public var notify: Notify?
    public var follow: Bool?
    public var wake: Bool?
    public var waiting: [Waiting]?

    public init(
      transcript: [TranscriptBlock],
      earlier: String? = nil,
      paused: Paused? = nil,
      running: Running? = nil,
      notify: Notify? = nil,
      follow: Bool? = nil,
      wake: Bool? = nil,
      waiting: [Waiting]? = nil
    ) {
      self.transcript = transcript
      self.earlier = earlier
      self.paused = paused
      self.running = running
      self.notify = notify
      self.follow = follow
      self.wake = wake
      self.waiting = waiting
    }
  }

  public struct Cost: Codable, Hashable, Sendable {
    public var usd: Double
    public var upstreamUsd: Double?
    public var partial: Bool?
    public var estimated: Bool?

    public init(
      usd: Double,
      upstreamUsd: Double? = nil,
      partial: Bool? = nil,
      estimated: Bool? = nil
    ) {
      self.usd = usd
      self.upstreamUsd = upstreamUsd
      self.partial = partial
      self.estimated = estimated
    }
  }

  public struct DateValue: Codable, Hashable, Sendable {
    public var start: String
    public var end: String

    public init(
      start: String,
      end: String
    ) {
      self.start = start
      self.end = end
    }
  }

  public struct Detached: Codable, Hashable, Sendable {
    public var at: Double
    public var readBack: String?

    public init(
      at: Double,
      readBack: String? = nil
    ) {
      self.at = at
      self.readBack = readBack
    }
  }

  public struct Detect: Codable, Hashable, Sendable {
    public var ids: Ids
    public var financial: Ids
    public var network: Ids
    public var credentials: Ids
    public var email: Ids
    public var phone: Ids
    public var bank_account: Ids
    public var injection: Ids
    public var canary_leak: Ids
    public var prompt_leak: Ids
    public var marker_leak: Ids
    public var ungiven_images: Ids
    public var ungiven_links: Ids
    public var tool_leak: Ids

    public init(
      ids: Ids,
      financial: Ids,
      network: Ids,
      credentials: Ids,
      email: Ids,
      phone: Ids,
      bank_account: Ids,
      injection: Ids,
      canary_leak: Ids,
      prompt_leak: Ids,
      marker_leak: Ids,
      ungiven_images: Ids,
      ungiven_links: Ids,
      tool_leak: Ids
    ) {
      self.ids = ids
      self.financial = financial
      self.network = network
      self.credentials = credentials
      self.email = email
      self.phone = phone
      self.bank_account = bank_account
      self.injection = injection
      self.canary_leak = canary_leak
      self.prompt_leak = prompt_leak
      self.marker_leak = marker_leak
      self.ungiven_images = ungiven_images
      self.ungiven_links = ungiven_links
      self.tool_leak = tool_leak
    }
  }

  public struct DoneCompaction: Codable, Hashable, Sendable {
    public var needed: Bool
    public var meter: Meter
    public var tokens: Double
    public var unknownMedia: Double
    public var promptTokens: Double?
    public var promptTokensEstimated: Bool?
    public var history: [HistoryMessage]

    public init(
      needed: Bool,
      meter: Meter,
      tokens: Double,
      unknownMedia: Double,
      promptTokens: Double? = nil,
      promptTokensEstimated: Bool? = nil,
      history: [HistoryMessage]
    ) {
      self.needed = needed
      self.meter = meter
      self.tokens = tokens
      self.unknownMedia = unknownMedia
      self.promptTokens = promptTokens
      self.promptTokensEstimated = promptTokensEstimated
      self.history = history
    }
  }

  public struct Dropped: Codable, Hashable, Sendable {
    public var mimeType: String
    public var from: DroppedFrom

    public init(
      mimeType: String,
      from: DroppedFrom
    ) {
      self.mimeType = mimeType
      self.from = from
    }
  }

  public enum DroppedFrom: RawRepresentable, Codable, Hashable, Sendable {
    case input
    case history
    case tool
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "input": self = .input
      case "history": self = .history
      case "tool": self = .tool
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .input: "input"
      case .history: "history"
      case .tool: "tool"
      case .unknown(let value): value
      }
    }
  }

  public struct EarlierPage: Codable, Hashable, Sendable {
    public var transcript: [TranscriptBlock]
    public var earlier: String?

    public init(
      transcript: [TranscriptBlock],
      earlier: String? = nil
    ) {
      self.transcript = transcript
      self.earlier = earlier
    }
  }

  public struct Edited: Codable, Hashable, Sendable {
    public var from: JSONObject
    public var to: JSONObject

    public init(
      from: JSONObject,
      to: JSONObject
    ) {
      self.from = from
      self.to = to
    }
  }

  public enum Effort: RawRepresentable, Codable, Hashable, Sendable {
    case none_
    case minimal
    case low
    case medium
    case high
    case xhigh
    case max
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "none": self = .none_
      case "minimal": self = .minimal
      case "low": self = .low
      case "medium": self = .medium
      case "high": self = .high
      case "xhigh": self = .xhigh
      case "max": self = .max
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .none_: "none"
      case .minimal: "minimal"
      case .low: "low"
      case .medium: "medium"
      case .high: "high"
      case .xhigh: "xhigh"
      case .max: "max"
      case .unknown(let value): value
      }
    }
  }

  public enum EndSensitivity: RawRepresentable, Codable, Hashable, Sendable {
    case endsensitivitylow
    case endsensitivityhigh
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "END_SENSITIVITY_LOW": self = .endsensitivitylow
      case "END_SENSITIVITY_HIGH": self = .endsensitivityhigh
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .endsensitivitylow: "END_SENSITIVITY_LOW"
      case .endsensitivityhigh: "END_SENSITIVITY_HIGH"
      case .unknown(let value): value
      }
    }
  }

  public struct Ended: Codable, Hashable, Sendable {
    public var cause: String
    public var code: Double
    public var closedAfterMs: Double
    public var errorKind: FailureKind?

    public init(
      cause: String = "go_away",
      code: Double,
      closedAfterMs: Double,
      errorKind: FailureKind? = nil
    ) {
      self.cause = cause
      self.code = code
      self.closedAfterMs = closedAfterMs
      self.errorKind = errorKind
    }
  }

  public enum ErrorCopy: Codable, Hashable, Sendable {
    case list([ErrorCopyList])
    case object(ErrorCopyList)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode([ErrorCopyList].self) { self = .list(read); return }
      if let read = try? value.decode(ErrorCopyList.self) { self = .object(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .list(let read): try value.encode(read)
      case .object(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct ErrorCopyList: Codable, Hashable, Sendable {
    public var key: String
    public var params: [String: Param]?

    public init(
      key: String,
      params: [String: Param]? = nil
    ) {
      self.key = key
      self.params = params
    }
  }

  public enum Estimated: RawRepresentable, Codable, Hashable, Sendable {
    case input
    case output
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "input": self = .input
      case "output": self = .output
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .input: "input"
      case .output: "output"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `kind`.
  public enum Evidence: Codable, Hashable, Sendable {
    case codeExecutionCall(EvidenceCodeExecutionCall)
    case codeExecutionResult(EvidenceCodeExecutionResult)
    case transcription(EvidenceTranscription)
    case signal(EvidenceSignal)
    case sessionResumption(EvidenceSessionResumption)
    case providerStep(EvidenceProviderStep)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "code_execution_call": self = .codeExecutionCall(try EvidenceCodeExecutionCall(from: decoder))
      case "code_execution_result": self = .codeExecutionResult(try EvidenceCodeExecutionResult(from: decoder))
      case "input_transcription", "output_transcription": self = .transcription(try EvidenceTranscription(from: decoder))
      case "voice_activity", "url_context": self = .signal(try EvidenceSignal(from: decoder))
      case "session_resumption": self = .sessionResumption(try EvidenceSessionResumption(from: decoder))
      case "provider_step": self = .providerStep(try EvidenceProviderStep(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .codeExecutionCall(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("code_execution_call", forKey: .key)
        try value.encode(to: encoder)
      case .codeExecutionResult(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("code_execution_result", forKey: .key)
        try value.encode(to: encoder)
      case .transcription(let value):
        try value.encode(to: encoder)
      case .signal(let value):
        try value.encode(to: encoder)
      case .sessionResumption(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("session_resumption", forKey: .key)
        try value.encode(to: encoder)
      case .providerStep(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("provider_step", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var provider: String? {
      switch self {
      case .codeExecutionCall(let value): value.provider
      case .codeExecutionResult(let value): value.provider
      case .transcription(let value): value.provider
      case .signal(let value): value.provider
      case .sessionResumption(let value): value.provider
      case .providerStep(let value): value.provider
      case .unknown(let value): value["provider"]?.string
      }
    }

    public var raw: JSONObject? {
      switch self {
      case .codeExecutionCall(let value): value.raw
      case .codeExecutionResult(let value): value.raw
      case .transcription(let value): value.raw
      case .signal(let value): value.raw
      case .sessionResumption(let value): value.raw
      case .providerStep(let value): value.raw
      case .unknown: nil
      }
    }

    public var partial: Bool? {
      switch self {
      case .codeExecutionCall(let value): value.partial
      case .codeExecutionResult(let value): value.partial
      case .transcription(let value): value.partial
      case .signal(let value): value.partial
      case .sessionResumption(let value): value.partial
      case .providerStep(let value): value.partial
      case .unknown: nil
      }
    }
  }

  public struct EvidenceCodeExecutionCall: Codable, Hashable, Sendable {
    public var provider: String
    public var raw: JSONObject?
    public var partial: Bool?
    public var code: String
    public var language: String?
    public var id: String

    public init(
      provider: String,
      raw: JSONObject? = nil,
      partial: Bool? = nil,
      code: String,
      language: String? = nil,
      id: String
    ) {
      self.provider = provider
      self.raw = raw
      self.partial = partial
      self.code = code
      self.language = language
      self.id = id
    }
  }

  public struct EvidenceCodeExecutionResult: Codable, Hashable, Sendable {
    public var provider: String
    public var raw: JSONObject?
    public var partial: Bool?
    public var result: String?
    public var isError: Bool?
    public var callId: String?

    public init(
      provider: String,
      raw: JSONObject? = nil,
      partial: Bool? = nil,
      result: String? = nil,
      isError: Bool? = nil,
      callId: String? = nil
    ) {
      self.provider = provider
      self.raw = raw
      self.partial = partial
      self.result = result
      self.isError = isError
      self.callId = callId
    }
  }

  public struct EvidenceProviderStep: Codable, Hashable, Sendable {
    public var provider: String
    public var raw: JSONObject?
    public var partial: Bool?
    public var step: String

    public init(
      provider: String,
      raw: JSONObject? = nil,
      partial: Bool? = nil,
      step: String
    ) {
      self.provider = provider
      self.raw = raw
      self.partial = partial
      self.step = step
    }
  }

  public struct EvidenceSessionResumption: Codable, Hashable, Sendable {
    public var provider: String
    public var raw: JSONObject?
    public var partial: Bool?
    public var resumable: Bool

    public init(
      provider: String,
      raw: JSONObject? = nil,
      partial: Bool? = nil,
      resumable: Bool
    ) {
      self.provider = provider
      self.raw = raw
      self.partial = partial
      self.resumable = resumable
    }
  }

  public struct EvidenceSignal: Codable, Hashable, Sendable {
    public var provider: String
    public var raw: JSONObject?
    public var partial: Bool?
    public var kind: SignalKind

    public init(
      provider: String,
      raw: JSONObject? = nil,
      partial: Bool? = nil,
      kind: SignalKind
    ) {
      self.provider = provider
      self.raw = raw
      self.partial = partial
      self.kind = kind
    }
  }

  public struct EvidenceTranscription: Codable, Hashable, Sendable {
    public var provider: String
    public var raw: JSONObject?
    public var partial: Bool?
    public var kind: TranscriptionKind
    public var interim: Bool?

    public init(
      provider: String,
      raw: JSONObject? = nil,
      partial: Bool? = nil,
      kind: TranscriptionKind,
      interim: Bool? = nil
    ) {
      self.provider = provider
      self.raw = raw
      self.partial = partial
      self.kind = kind
      self.interim = interim
    }
  }

  public enum ExecuteToolDecision: RawRepresentable, Codable, Hashable, Sendable {
    case approve
    case deny
    case abandon
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "approve": self = .approve
      case "deny": self = .deny
      case "abandon": self = .abandon
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .approve: "approve"
      case .deny: "deny"
      case .abandon: "abandon"
      case .unknown(let value): value
      }
    }
  }

  public enum ExecuteToolResultStatus: RawRepresentable, Codable, Hashable, Sendable {
    case dispatched
    case settled
    case gated
    case refused
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "dispatched": self = .dispatched
      case "settled": self = .settled
      case "gated": self = .gated
      case "refused": self = .refused
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .dispatched: "dispatched"
      case .settled: "settled"
      case .gated: "gated"
      case .refused: "refused"
      case .unknown(let value): value
      }
    }
  }

  public struct Failure: Codable, Hashable, Sendable {
    public var stop: StopKind?
    public var error: FailureKind?
    public var errorInternal: String?
    public var empty: Bool?
    public var unreadable: Bool?
    public var notAsked: Bool?

    public init(
      stop: StopKind? = nil,
      error: FailureKind? = nil,
      errorInternal: String? = nil,
      empty: Bool? = nil,
      unreadable: Bool? = nil,
      notAsked: Bool? = nil
    ) {
      self.stop = stop
      self.error = error
      self.errorInternal = errorInternal
      self.empty = empty
      self.unreadable = unreadable
      self.notAsked = notAsked
    }
  }

  public enum FailureKind: RawRepresentable, Codable, Hashable, Sendable {
    case config
    case request
    case conflict
    case notFound
    case input
    case action
    case auth
    case rateLimit
    case busy
    case unsupported
    case unavailable
    case badResponse
    case network
    case timeout
    case safety
    case blocked
    case declined
    case failed
    case cancelled
    case `internal`
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "config": self = .config
      case "request": self = .request
      case "conflict": self = .conflict
      case "not_found": self = .notFound
      case "input": self = .input
      case "action": self = .action
      case "auth": self = .auth
      case "rate_limit": self = .rateLimit
      case "busy": self = .busy
      case "unsupported": self = .unsupported
      case "unavailable": self = .unavailable
      case "bad_response": self = .badResponse
      case "network": self = .network
      case "timeout": self = .timeout
      case "safety": self = .safety
      case "blocked": self = .blocked
      case "declined": self = .declined
      case "failed": self = .failed
      case "cancelled": self = .cancelled
      case "internal": self = .internal
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .config: "config"
      case .request: "request"
      case .conflict: "conflict"
      case .notFound: "not_found"
      case .input: "input"
      case .action: "action"
      case .auth: "auth"
      case .rateLimit: "rate_limit"
      case .busy: "busy"
      case .unsupported: "unsupported"
      case .unavailable: "unavailable"
      case .badResponse: "bad_response"
      case .network: "network"
      case .timeout: "timeout"
      case .safety: "safety"
      case .blocked: "blocked"
      case .declined: "declined"
      case .failed: "failed"
      case .cancelled: "cancelled"
      case .internal: "internal"
      case .unknown(let value): value
      }
    }
  }

  public struct FollowRequest: Codable, Hashable, Sendable {
    public var conversation: String

    public init(
      conversation: String
    ) {
      self.conversation = conversation
    }
  }

  public enum Format: RawRepresentable, Codable, Hashable, Sendable {
    case pcm
    case mp3
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "pcm": self = .pcm
      case "mp3": self = .mp3
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .pcm: "pcm"
      case .mp3: "mp3"
      case .unknown(let value): value
      }
    }
  }

  public struct Function: Codable, Hashable, Sendable {
    public var name: String
    public var arguments: String

    public init(
      name: String,
      arguments: String
    ) {
      self.name = name
      self.arguments = arguments
    }
  }

  public struct GateApproval: Codable, Hashable, Sendable {
    public var preparedArguments: JSONObject?
    public var tool: String
    public var permission: Permission?
    public var summary: String?
    public var request: String?
    public var access: Access?
    public var kind: ApprovalKind

    public init(
      preparedArguments: JSONObject? = nil,
      tool: String,
      permission: Permission? = nil,
      summary: String? = nil,
      request: String? = nil,
      access: Access? = nil,
      kind: ApprovalKind
    ) {
      self.preparedArguments = preparedArguments
      self.tool = tool
      self.permission = permission
      self.summary = summary
      self.request = request
      self.access = access
      self.kind = kind
    }
  }

  public struct GateAuth: Codable, Hashable, Sendable {
    public var preparedArguments: JSONObject?
    public var tool: String
    public var permission: Permission?
    public var summary: String?
    public var request: String?
    public var access: Access?
    public var authChallenge: AuthChallenge

    public init(
      preparedArguments: JSONObject? = nil,
      tool: String,
      permission: Permission? = nil,
      summary: String? = nil,
      request: String? = nil,
      access: Access? = nil,
      authChallenge: AuthChallenge
    ) {
      self.preparedArguments = preparedArguments
      self.tool = tool
      self.permission = permission
      self.summary = summary
      self.request = request
      self.access = access
      self.authChallenge = authChallenge
    }
  }

  public enum GateKind: RawRepresentable, Codable, Hashable, Sendable {
    case confirmation
    case permission
    case auth
    case page
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "confirmation": self = .confirmation
      case "permission": self = .permission
      case "auth": self = .auth
      case "page": self = .page
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .confirmation: "confirmation"
      case .permission: "permission"
      case .auth: "auth"
      case .page: "page"
      case .unknown(let value): value
      }
    }
  }

  public struct Grounding: Codable, Hashable, Sendable {
    public var metadata: JSONObject?
    public var chunks: [JSONValue]?
    public var searchHtml: String?

    public init(
      metadata: JSONObject? = nil,
      chunks: [JSONValue]? = nil,
      searchHtml: String? = nil
    ) {
      self.metadata = metadata
      self.chunks = chunks
      self.searchHtml = searchHtml
    }
  }

  public struct GuardrailEvent: Codable, Hashable, Sendable {
    public var stage: GuardrailStage
    public var boundary: Boundary?
    public var trust: Trust
    public var action: Action
    public var hits: [Hit]
    public var provenance: Provenance?
    public var injectId: String?
    public var errorInternal: String?
    public var errorSummary: String?

    public init(
      stage: GuardrailStage,
      boundary: Boundary? = nil,
      trust: Trust,
      action: Action,
      hits: [Hit],
      provenance: Provenance? = nil,
      injectId: String? = nil,
      errorInternal: String? = nil,
      errorSummary: String? = nil
    ) {
      self.stage = stage
      self.boundary = boundary
      self.trust = trust
      self.action = action
      self.hits = hits
      self.provenance = provenance
      self.injectId = injectId
      self.errorInternal = errorInternal
      self.errorSummary = errorSummary
    }
  }

  public enum GuardrailStage: RawRepresentable, Codable, Hashable, Sendable {
    case input
    case history
    case system
    case attachment
    case toolCall
    case toolResult
    case outputDelta
    case outputFinal
    case thought
    case network
    case liveInbound
    case liveOutbound
    case trace
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "input": self = .input
      case "history": self = .history
      case "system": self = .system
      case "attachment": self = .attachment
      case "tool_call": self = .toolCall
      case "tool_result": self = .toolResult
      case "output_delta": self = .outputDelta
      case "output_final": self = .outputFinal
      case "thought": self = .thought
      case "network": self = .network
      case "live_inbound": self = .liveInbound
      case "live_outbound": self = .liveOutbound
      case "trace": self = .trace
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .input: "input"
      case .history: "history"
      case .system: "system"
      case .attachment: "attachment"
      case .toolCall: "tool_call"
      case .toolResult: "tool_result"
      case .outputDelta: "output_delta"
      case .outputFinal: "output_final"
      case .thought: "thought"
      case .network: "network"
      case .liveInbound: "live_inbound"
      case .liveOutbound: "live_outbound"
      case .trace: "trace"
      case .unknown(let value): value
      }
    }
  }

  public struct Guardrails: Codable, Hashable, Sendable {
    public var quota: Quota?
    public var detect: Detect
    public var patterns: [String: Pattern]?
    public var host: [Host]?
    public var allow: Allow
    public var blockedReply: BlockedReply

    public init(
      quota: Quota? = nil,
      detect: Detect,
      patterns: [String: Pattern]? = nil,
      host: [Host]? = nil,
      allow: Allow,
      blockedReply: BlockedReply
    ) {
      self.quota = quota
      self.detect = detect
      self.patterns = patterns
      self.host = host
      self.allow = allow
      self.blockedReply = blockedReply
    }
  }

  public enum History: RawRepresentable, Codable, Hashable, Sendable {
    case host
    case stateless
    case provider
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "host": self = .host
      case "stateless": self = .stateless
      case "provider": self = .provider
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .host: "host"
      case .stateless: "stateless"
      case .provider: "provider"
      case .unknown(let value): value
      }
    }
  }

  public struct HistoryMessage: Codable, Hashable, Sendable {
    public var role: HistoryMessageRole
    public var content: String?
    public var parts: [HistoryMessagePart]?
    public var tool_calls: [ToolCall]?
    public var reasoning: [Reasoning]?
    public var tool_call_id: String?
    public var name: String?
    public var metadata: JSONObject?
    public var from: String?

    public init(
      role: HistoryMessageRole,
      content: String? = nil,
      parts: [HistoryMessagePart]? = nil,
      tool_calls: [ToolCall]? = nil,
      reasoning: [Reasoning]? = nil,
      tool_call_id: String? = nil,
      name: String? = nil,
      metadata: JSONObject? = nil,
      from: String? = nil
    ) {
      self.role = role
      self.content = content
      self.parts = parts
      self.tool_calls = tool_calls
      self.reasoning = reasoning
      self.tool_call_id = tool_call_id
      self.name = name
      self.metadata = metadata
      self.from = from
    }
  }

  /// Told apart by `type`.
  public enum HistoryMessagePart: Codable, Hashable, Sendable {
    case text(CompletePartText)
    case file(HistoryMessagePartFile)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try CompletePartText(from: decoder))
      case "image", "audio", "video", "document": self = .file(try HistoryMessagePartFile(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .file(let value):
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct HistoryMessagePartFile: Codable, Hashable, Sendable {
    public var type: UserFileType
    public var mimeType: String
    public var data: String?
    public var uri: String?

    public init(
      type: UserFileType,
      mimeType: String,
      data: String? = nil,
      uri: String? = nil
    ) {
      self.type = type
      self.mimeType = mimeType
      self.data = data
      self.uri = uri
    }
  }

  public enum HistoryMessageRole: RawRepresentable, Codable, Hashable, Sendable {
    case system
    case user
    case assistant
    case tool
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "system": self = .system
      case "user": self = .user
      case "assistant": self = .assistant
      case "tool": self = .tool
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .system: "system"
      case .user: "user"
      case .assistant: "assistant"
      case .tool: "tool"
      case .unknown(let value): value
      }
    }
  }

  public struct Hit: Codable, Hashable, Sendable {
    public var rule: String
    public var severity: HitSeverity
    public var span: HitSpan?
    public var match: String?
    public var label: String?
    public var doc: String?
    public var pattern: String?
    public var signal: String?

    public init(
      rule: String,
      severity: HitSeverity,
      span: HitSpan? = nil,
      match: String? = nil,
      label: String? = nil,
      doc: String? = nil,
      pattern: String? = nil,
      signal: String? = nil
    ) {
      self.rule = rule
      self.severity = severity
      self.span = span
      self.match = match
      self.label = label
      self.doc = doc
      self.pattern = pattern
      self.signal = signal
    }
  }

  public enum HitSeverity: RawRepresentable, Codable, Hashable, Sendable {
    case info
    case low
    case medium
    case high
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "info": self = .info
      case "low": self = .low
      case "medium": self = .medium
      case "high": self = .high
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .info: "info"
      case .low: "low"
      case .medium: "medium"
      case .high: "high"
      case .unknown(let value): value
      }
    }
  }

  public struct HitSpan: Codable, Hashable, Sendable {
    public var start: Double
    public var end: Double

    public init(
      start: Double,
      end: Double
    ) {
      self.start = start
      self.end = end
    }
  }

  public enum Hook: RawRepresentable, Codable, Hashable, Sendable {
    case execution
    case background
    case onStage
    case lateResults
    case onEvent
    case onAgentCall
    case toolsPreTool
    case toolsT1Policy
    case credentials
    case outputsValidation
    case compactionTrigger
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "execution": self = .execution
      case "background": self = .background
      case "onStage": self = .onStage
      case "lateResults": self = .lateResults
      case "onEvent": self = .onEvent
      case "onAgentCall": self = .onAgentCall
      case "tools.preTool": self = .toolsPreTool
      case "tools.t1Policy": self = .toolsT1Policy
      case "credentials": self = .credentials
      case "outputs.validation": self = .outputsValidation
      case "compaction.trigger": self = .compactionTrigger
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .execution: "execution"
      case .background: "background"
      case .onStage: "onStage"
      case .lateResults: "lateResults"
      case .onEvent: "onEvent"
      case .onAgentCall: "onAgentCall"
      case .toolsPreTool: "tools.preTool"
      case .toolsT1Policy: "tools.t1Policy"
      case .credentials: "credentials"
      case .outputsValidation: "outputs.validation"
      case .compactionTrigger: "compaction.trigger"
      case .unknown(let value): value
      }
    }
  }

  public struct Host: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var actions: Ids
    public var names: [String]
    public var find: Bool
    public var contentOf: ContentOf?

    public init(
      id: String,
      label: String,
      actions: Ids,
      names: [String],
      find: Bool,
      contentOf: ContentOf? = nil
    ) {
      self.id = id
      self.label = label
      self.actions = actions
      self.names = names
      self.find = find
      self.contentOf = contentOf
    }
  }

  public struct HostErrorBody: Codable, Hashable, Sendable {
    public var error: String?
    public var errorKind: FailureKind?
    public var errorCopy: ErrorCopy?
    public var errorInternal: String?

    public init(
      error: String? = nil,
      errorKind: FailureKind? = nil,
      errorCopy: ErrorCopy? = nil,
      errorInternal: String? = nil
    ) {
      self.error = error
      self.errorKind = errorKind
      self.errorCopy = errorCopy
      self.errorInternal = errorInternal
    }
  }

  public struct IdentityOption: Codable, Hashable, Sendable {
    public var label: String?
    public var choices: [Choice]

    public init(
      label: String? = nil,
      choices: [Choice]
    ) {
      self.label = label
      self.choices = choices
    }
  }

  public struct Ids: Codable, Hashable, Sendable {
    public var user: User
    public var attachment: User
    public var voice: User
    public var options: User
    public var context: User
    public var history: User
    public var injected: User
    public var system: User
    public var repair: User
    public var live_user: User
    public var tool_arguments_function: User
    public var tool_arguments_http: User
    public var tool_arguments_mcp: User
    public var tool_arguments_agent: User
    public var tool_output_function: User
    public var tool_output_http: User
    public var tool_output_mcp: User
    public var tool_output_agent: User
    public var tool_failure_function: User
    public var tool_failure_http: User
    public var tool_failure_mcp: User
    public var tool_failure_agent: User
    public var tool_shown_function: User
    public var tool_shown_http: User
    public var tool_shown_mcp: User
    public var tool_shown_agent: User
    public var reply: User
    public var reply_structured: User
    public var live_reply: User
    public var thought: User

    public init(
      user: User,
      attachment: User,
      voice: User,
      options: User,
      context: User,
      history: User,
      injected: User,
      system: User,
      repair: User,
      live_user: User,
      tool_arguments_function: User,
      tool_arguments_http: User,
      tool_arguments_mcp: User,
      tool_arguments_agent: User,
      tool_output_function: User,
      tool_output_http: User,
      tool_output_mcp: User,
      tool_output_agent: User,
      tool_failure_function: User,
      tool_failure_http: User,
      tool_failure_mcp: User,
      tool_failure_agent: User,
      tool_shown_function: User,
      tool_shown_http: User,
      tool_shown_mcp: User,
      tool_shown_agent: User,
      reply: User,
      reply_structured: User,
      live_reply: User,
      thought: User
    ) {
      self.user = user
      self.attachment = attachment
      self.voice = voice
      self.options = options
      self.context = context
      self.history = history
      self.injected = injected
      self.system = system
      self.repair = repair
      self.live_user = live_user
      self.tool_arguments_function = tool_arguments_function
      self.tool_arguments_http = tool_arguments_http
      self.tool_arguments_mcp = tool_arguments_mcp
      self.tool_arguments_agent = tool_arguments_agent
      self.tool_output_function = tool_output_function
      self.tool_output_http = tool_output_http
      self.tool_output_mcp = tool_output_mcp
      self.tool_output_agent = tool_output_agent
      self.tool_failure_function = tool_failure_function
      self.tool_failure_http = tool_failure_http
      self.tool_failure_mcp = tool_failure_mcp
      self.tool_failure_agent = tool_failure_agent
      self.tool_shown_function = tool_shown_function
      self.tool_shown_http = tool_shown_http
      self.tool_shown_mcp = tool_shown_mcp
      self.tool_shown_agent = tool_shown_agent
      self.reply = reply
      self.reply_structured = reply_structured
      self.live_reply = live_reply
      self.thought = thought
    }
  }

  public struct ImageImage: Codable, Hashable, Sendable {
    public var aspectRatio: String?
    public var resolution: String?
    public var mimeType: String?
    public var quality: String?
    public var background: String?
    public var n: Int?
    public var seed: Int?
    public var outputCompression: Int?
    public var references: [Reference]?
    public var includeText: Bool?

    public init(
      aspectRatio: String? = nil,
      resolution: String? = nil,
      mimeType: String? = nil,
      quality: String? = nil,
      background: String? = nil,
      n: Int? = nil,
      seed: Int? = nil,
      outputCompression: Int? = nil,
      references: [Reference]? = nil,
      includeText: Bool? = nil
    ) {
      self.aspectRatio = aspectRatio
      self.resolution = resolution
      self.mimeType = mimeType
      self.quality = quality
      self.background = background
      self.n = n
      self.seed = seed
      self.outputCompression = outputCompression
      self.references = references
      self.includeText = includeText
    }
  }

  public struct ImageTurnBehaviour: Codable, Hashable, Sendable {
    public var resumption: Resumption?

    public init(
      resumption: Resumption? = nil
    ) {
      self.resumption = resumption
    }
  }

  public struct Include: Codable, Hashable, Sendable {
    public var upstreamLog: Bool
    public var outboundWire: Bool
    public var evidenceRaw: Bool
    public var usage: Bool
    public var guardrailDecisions: Bool
    public var guardrailMatchPreview: Bool

    public init(
      upstreamLog: Bool,
      outboundWire: Bool,
      evidenceRaw: Bool,
      usage: Bool,
      guardrailDecisions: Bool,
      guardrailMatchPreview: Bool
    ) {
      self.upstreamLog = upstreamLog
      self.outboundWire = outboundWire
      self.evidenceRaw = evidenceRaw
      self.usage = usage
      self.guardrailDecisions = guardrailDecisions
      self.guardrailMatchPreview = guardrailMatchPreview
    }
  }

  public struct Ingress: Codable, Hashable, Sendable {
    public var audio: Bool?
    public var video: Bool?
    public var text: Bool?

    public init(
      audio: Bool? = nil,
      video: Bool? = nil,
      text: Bool? = nil
    ) {
      self.audio = audio
      self.video = video
      self.text = text
    }
  }

  public struct Injected: Codable, Hashable, Sendable {
    public var id: String
    public var messages: [HistoryMessage]
    public var host: JSONObject?
    public var userParts: [UserPart]?
    public var answers: AskResponse?

    public init(
      id: String,
      messages: [HistoryMessage],
      host: JSONObject? = nil,
      userParts: [UserPart]? = nil,
      answers: AskResponse? = nil
    ) {
      self.id = id
      self.messages = messages
      self.host = host
      self.userParts = userParts
      self.answers = answers
    }
  }

  public struct InvokeRequest: Codable, Hashable, Sendable {
    public var gateId: String
    public var operationId: String
    public var decision: InvokeRequestDecision
    public var input: JSONValue?
    public var secret: String?
    public var page: InvokeRequestPage?
    public var conversation: String?
    public var turnId: String?
    public var replay: InvokeRequestReplay?

    public init(
      gateId: String,
      operationId: String,
      decision: InvokeRequestDecision,
      input: JSONValue? = nil,
      secret: String? = nil,
      page: InvokeRequestPage? = nil,
      conversation: String? = nil,
      turnId: String? = nil,
      replay: InvokeRequestReplay? = nil
    ) {
      self.gateId = gateId
      self.operationId = operationId
      self.decision = decision
      self.input = input
      self.secret = secret
      self.page = page
      self.conversation = conversation
      self.turnId = turnId
      self.replay = replay
    }

    private enum CodingKeys: String, CodingKey {
      case gateId, operationId, decision, input, secret, page, conversation, turnId, replay
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.gateId = try values.decode(String.self, forKey: .gateId)
      self.operationId = try values.decode(String.self, forKey: .operationId)
      self.decision = try values.decode(InvokeRequestDecision.self, forKey: .decision)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
      self.secret = try values.decodeIfPresent(String.self, forKey: .secret)
      self.page = try values.decodeIfPresent(InvokeRequestPage.self, forKey: .page)
      self.conversation = try values.decodeIfPresent(String.self, forKey: .conversation)
      self.turnId = try values.decodeIfPresent(String.self, forKey: .turnId)
      self.replay = try values.decodeIfPresent(InvokeRequestReplay.self, forKey: .replay)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(gateId, forKey: .gateId)
      try values.encode(operationId, forKey: .operationId)
      try values.encode(decision, forKey: .decision)
      try values.encodeIfPresent(input, forKey: .input)
      try values.encodeIfPresent(secret, forKey: .secret)
      try values.encodeIfPresent(page, forKey: .page)
      try values.encodeIfPresent(conversation, forKey: .conversation)
      try values.encodeIfPresent(turnId, forKey: .turnId)
      try values.encodeIfPresent(replay, forKey: .replay)
    }
  }

  public enum InvokeRequestDecision: RawRepresentable, Codable, Hashable, Sendable {
    case approve
    case deny
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "approve": self = .approve
      case "deny": self = .deny
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .approve: "approve"
      case .deny: "deny"
      case .unknown(let value): value
      }
    }
  }

  public struct InvokeRequestPage: Codable, Hashable, Sendable {
    public var unanswered: Bool?
    public var failed: PageFailed?
    public var output: JSONValue?

    public init(
      unanswered: Bool? = nil,
      failed: PageFailed? = nil,
      output: JSONValue? = nil
    ) {
      self.unanswered = unanswered
      self.failed = failed
      self.output = output
    }

    private enum CodingKeys: String, CodingKey {
      case unanswered, failed, output
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.unanswered = try values.decodeIfPresent(Bool.self, forKey: .unanswered)
      self.failed = try values.decodeIfPresent(PageFailed.self, forKey: .failed)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(unanswered, forKey: .unanswered)
      try values.encodeIfPresent(failed, forKey: .failed)
      try values.encodeIfPresent(output, forKey: .output)
    }
  }

  public struct InvokeRequestReplay: Codable, Hashable, Sendable {
    public var gateKind: GateKind?
    public var sessionPermissions: [String]?
    public var name: String?
    public var input: JSONValue?
    public var snapshot: ToolSnapshot?
    public var promoted: [String]?
    public var model: String?
    public var effort: String?

    public init(
      gateKind: GateKind? = nil,
      sessionPermissions: [String]? = nil,
      name: String? = nil,
      input: JSONValue? = nil,
      snapshot: ToolSnapshot? = nil,
      promoted: [String]? = nil,
      model: String? = nil,
      effort: String? = nil
    ) {
      self.gateKind = gateKind
      self.sessionPermissions = sessionPermissions
      self.name = name
      self.input = input
      self.snapshot = snapshot
      self.promoted = promoted
      self.model = model
      self.effort = effort
    }

    private enum CodingKeys: String, CodingKey {
      case gateKind, sessionPermissions, name, input, snapshot, promoted, model, effort
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.gateKind = try values.decodeIfPresent(GateKind.self, forKey: .gateKind)
      self.sessionPermissions = try values.decodeIfPresent([String].self, forKey: .sessionPermissions)
      self.name = try values.decodeIfPresent(String.self, forKey: .name)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
      self.snapshot = try values.decodeIfPresent(ToolSnapshot.self, forKey: .snapshot)
      self.promoted = try values.decodeIfPresent([String].self, forKey: .promoted)
      self.model = try values.decodeIfPresent(String.self, forKey: .model)
      self.effort = try values.decodeIfPresent(String.self, forKey: .effort)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(gateKind, forKey: .gateKind)
      try values.encodeIfPresent(sessionPermissions, forKey: .sessionPermissions)
      try values.encodeIfPresent(name, forKey: .name)
      try values.encodeIfPresent(input, forKey: .input)
      try values.encodeIfPresent(snapshot, forKey: .snapshot)
      try values.encodeIfPresent(promoted, forKey: .promoted)
      try values.encodeIfPresent(model, forKey: .model)
      try values.encodeIfPresent(effort, forKey: .effort)
    }
  }

  public enum LateResultsStage: RawRepresentable, Codable, Hashable, Sendable {
    case preTurn
    case postTool
    case beforeEnd
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "pre_turn": self = .preTurn
      case "post_tool": self = .postTool
      case "before_end": self = .beforeEnd
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .preTurn: "pre_turn"
      case .postTool: "post_tool"
      case .beforeEnd: "before_end"
      case .unknown(let value): value
      }
    }
  }

  public struct Limits: Codable, Hashable, Sendable {
    public var operationTimeoutMs: Double?
    public var connectTimeoutMs: Double?
    public var liveStepTimeoutMs: Double?
    public var maxWireRecordBytes: Double?
    public var maxWireResponseBytes: Double?
    public var maxEventBytes: Double?
    public var maxStepBytes: Double?
    public var maxStepEvents: Double?
    public var maxPendingToolCalls: Double?

    public init(
      operationTimeoutMs: Double? = nil,
      connectTimeoutMs: Double? = nil,
      liveStepTimeoutMs: Double? = nil,
      maxWireRecordBytes: Double? = nil,
      maxWireResponseBytes: Double? = nil,
      maxEventBytes: Double? = nil,
      maxStepBytes: Double? = nil,
      maxStepEvents: Double? = nil,
      maxPendingToolCalls: Double? = nil
    ) {
      self.operationTimeoutMs = operationTimeoutMs
      self.connectTimeoutMs = connectTimeoutMs
      self.liveStepTimeoutMs = liveStepTimeoutMs
      self.maxWireRecordBytes = maxWireRecordBytes
      self.maxWireResponseBytes = maxWireResponseBytes
      self.maxEventBytes = maxEventBytes
      self.maxStepBytes = maxStepBytes
      self.maxStepEvents = maxStepEvents
      self.maxPendingToolCalls = maxPendingToolCalls
    }
  }

  public struct Line: Codable, Hashable, Sendable {
    public var id: String
    public var role: LineRole

    public init(
      id: String,
      role: LineRole
    ) {
      self.id = id
      self.role = role
    }
  }

  public enum LineRole: RawRepresentable, Codable, Hashable, Sendable {
    case user
    case assistant
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "user": self = .user
      case "assistant": self = .assistant
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .user: "user"
      case .assistant: "assistant"
      case .unknown(let value): value
      }
    }
  }

  public struct Link: Codable, Hashable, Sendable {
    public var traceId: String
    public var spanId: String
    public var attributes: JSONObject

    public init(
      traceId: String,
      spanId: String,
      attributes: JSONObject
    ) {
      self.traceId = traceId
      self.spanId = spanId
      self.attributes = attributes
    }
  }

  public enum ListList: Codable, Hashable, Sendable {
    case text(String)
    case object(ListObject)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode(ListObject.self) { self = .object(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .object(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct ListObject: Codable, Hashable, Sendable {
    public var `private`: String

    public init(
      `private`: String
    ) {
      self.private = `private`
    }
  }

  /// Told apart by `type`.
  public enum LiveClientMessage: Codable, Hashable, Sendable {
    case audio(LiveClientMessageAudio)
    case video(LiveClientMessageVideo)
    case text(UserTextPartText)
    case context(LiveClientMessageContext)
    case executeTool(LiveClientMessageExecuteTool)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "audio": self = .audio(try LiveClientMessageAudio(from: decoder))
      case "video": self = .video(try LiveClientMessageVideo(from: decoder))
      case "text": self = .text(try UserTextPartText(from: decoder))
      case "context": self = .context(try LiveClientMessageContext(from: decoder))
      case "executeTool": self = .executeTool(try LiveClientMessageExecuteTool(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .audio(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("audio", forKey: .key)
        try value.encode(to: encoder)
      case .video(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("video", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .context(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("context", forKey: .key)
        try value.encode(to: encoder)
      case .executeTool(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("executeTool", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct LiveClientMessageAudio: Codable, Hashable, Sendable {
    public var data: String

    public init(
      data: String
    ) {
      self.data = data
    }
  }

  public struct LiveClientMessageContext: Codable, Hashable, Sendable {
    public var context: JSONValue?

    public init(
      context: JSONValue? = nil
    ) {
      self.context = context
    }

    private enum CodingKeys: String, CodingKey {
      case context
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(context, forKey: .context)
    }
  }

  public struct LiveClientMessageExecuteTool: Codable, Hashable, Sendable {
    public var callId: String
    public var operationId: String
    public var decision: ExecuteToolDecision?
    public var input: JSONValue?
    public var secret: String?
    public var output: JSONValue?
    public var grantId: String?
    public var failed: PageFailed?
    public var unanswered: Bool?

    public init(
      callId: String,
      operationId: String,
      decision: ExecuteToolDecision? = nil,
      input: JSONValue? = nil,
      secret: String? = nil,
      output: JSONValue? = nil,
      grantId: String? = nil,
      failed: PageFailed? = nil,
      unanswered: Bool? = nil
    ) {
      self.callId = callId
      self.operationId = operationId
      self.decision = decision
      self.input = input
      self.secret = secret
      self.output = output
      self.grantId = grantId
      self.failed = failed
      self.unanswered = unanswered
    }

    private enum CodingKeys: String, CodingKey {
      case callId, operationId, decision, input, secret, output, grantId, failed, unanswered
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.operationId = try values.decode(String.self, forKey: .operationId)
      self.decision = try values.decodeIfPresent(ExecuteToolDecision.self, forKey: .decision)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
      self.secret = try values.decodeIfPresent(String.self, forKey: .secret)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.grantId = try values.decodeIfPresent(String.self, forKey: .grantId)
      self.failed = try values.decodeIfPresent(PageFailed.self, forKey: .failed)
      self.unanswered = try values.decodeIfPresent(Bool.self, forKey: .unanswered)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(callId, forKey: .callId)
      try values.encode(operationId, forKey: .operationId)
      try values.encodeIfPresent(decision, forKey: .decision)
      try values.encodeIfPresent(input, forKey: .input)
      try values.encodeIfPresent(secret, forKey: .secret)
      try values.encodeIfPresent(output, forKey: .output)
      try values.encodeIfPresent(grantId, forKey: .grantId)
      try values.encodeIfPresent(failed, forKey: .failed)
      try values.encodeIfPresent(unanswered, forKey: .unanswered)
    }
  }

  public struct LiveClientMessageVideo: Codable, Hashable, Sendable {
    public var data: String
    public var mimeType: String

    public init(
      data: String,
      mimeType: String
    ) {
      self.data = data
      self.mimeType = mimeType
    }
  }

  public struct LiveInputs: Codable, Hashable, Sendable {
    public var options: [String: IdentityOption]?
    public var context: Context?

    public init(
      options: [String: IdentityOption]? = nil,
      context: Context? = nil
    ) {
      self.options = options
      self.context = context
    }
  }

  public struct LiveLive: Codable, Hashable, Sendable {
    public var ingress: Ingress?
    public var voice: String?
    public var vad: Vad?
    public var sessionResumption: Bool?
    public var contextCompression: ContextCompression?
    public var transcription: Transcription?

    public init(
      ingress: Ingress? = nil,
      voice: String? = nil,
      vad: Vad? = nil,
      sessionResumption: Bool? = nil,
      contextCompression: ContextCompression? = nil,
      transcription: Transcription? = nil
    ) {
      self.ingress = ingress
      self.voice = voice
      self.vad = vad
      self.sessionResumption = sessionResumption
      self.contextCompression = contextCompression
      self.transcription = transcription
    }
  }

  public struct LiveOpenMessage: Codable, Hashable, Sendable {
    public var type: String
    public var wire: Double?
    public var history: [HistoryMessage]?
    public var options: [String: String]?
    public var context: JSONValue?
    public var stated: Stated?
    public var model: String?
    public var effort: String?
    public var resume: Resume?
    public var host: JSONObject?

    public init(
      type: String = "open",
      wire: Double? = nil,
      history: [HistoryMessage]? = nil,
      options: [String: String]? = nil,
      context: JSONValue? = nil,
      stated: Stated? = nil,
      model: String? = nil,
      effort: String? = nil,
      resume: Resume? = nil,
      host: JSONObject? = nil
    ) {
      self.type = type
      self.wire = wire
      self.history = history
      self.options = options
      self.context = context
      self.stated = stated
      self.model = model
      self.effort = effort
      self.resume = resume
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case type, wire, history, options, context, stated, model, effort, resume, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.type = try values.decode(String.self, forKey: .type)
      self.wire = try values.decodeIfPresent(Double.self, forKey: .wire)
      self.history = try values.decodeIfPresent([HistoryMessage].self, forKey: .history)
      self.options = try values.decodeIfPresent([String: String].self, forKey: .options)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
      self.stated = try values.decodeIfPresent(Stated.self, forKey: .stated)
      self.model = try values.decodeIfPresent(String.self, forKey: .model)
      self.effort = try values.decodeIfPresent(String.self, forKey: .effort)
      self.resume = try values.decodeIfPresent(Resume.self, forKey: .resume)
      self.host = try values.decodeIfPresent(JSONObject.self, forKey: .host)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(type, forKey: .type)
      try values.encodeIfPresent(wire, forKey: .wire)
      try values.encodeIfPresent(history, forKey: .history)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
      try values.encodeIfPresent(stated, forKey: .stated)
      try values.encodeIfPresent(model, forKey: .model)
      try values.encodeIfPresent(effort, forKey: .effort)
      try values.encodeIfPresent(resume, forKey: .resume)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  /// Told apart by `type`.
  public enum LiveServerEnvelope: Codable, Hashable, Sendable {
    case ready(LiveServerEnvelopeReady)
    case host(LiveServerEnvelopeHost)
    case events(LiveServerEnvelopeEvents)
    case trace(LiveServerEnvelopeTrace)
    case error(HostErrorBody)
    case executeToolResult(LiveServerEnvelopeExecuteToolResult)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "ready": self = .ready(try LiveServerEnvelopeReady(from: decoder))
      case "host": self = .host(try LiveServerEnvelopeHost(from: decoder))
      case "events": self = .events(try LiveServerEnvelopeEvents(from: decoder))
      case "trace": self = .trace(try LiveServerEnvelopeTrace(from: decoder))
      case "error": self = .error(try HostErrorBody(from: decoder))
      case "executeToolResult": self = .executeToolResult(try LiveServerEnvelopeExecuteToolResult(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .ready(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ready", forKey: .key)
        try value.encode(to: encoder)
      case .host(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("host", forKey: .key)
        try value.encode(to: encoder)
      case .events(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("events", forKey: .key)
        try value.encode(to: encoder)
      case .trace(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("trace", forKey: .key)
        try value.encode(to: encoder)
      case .error(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("error", forKey: .key)
        try value.encode(to: encoder)
      case .executeToolResult(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("executeToolResult", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct LiveServerEnvelopeEvents: Codable, Hashable, Sendable {
    public var events: [JSONValue]

    public init(
      events: [JSONValue]
    ) {
      self.events = events
    }
  }

  public struct LiveServerEnvelopeExecuteToolResult: Codable, Hashable, Sendable {
    public var callId: String
    public var operationId: String
    public var status: ExecuteToolResultStatus
    public var grantId: String?
    public var arguments: JSONObject?
    public var gate: ToolGate?
    public var body: HostErrorBody?

    public init(
      callId: String,
      operationId: String,
      status: ExecuteToolResultStatus,
      grantId: String? = nil,
      arguments: JSONObject? = nil,
      gate: ToolGate? = nil,
      body: HostErrorBody? = nil
    ) {
      self.callId = callId
      self.operationId = operationId
      self.status = status
      self.grantId = grantId
      self.arguments = arguments
      self.gate = gate
      self.body = body
    }
  }

  public struct LiveServerEnvelopeHost: Codable, Hashable, Sendable {
    public var message: JSONValue?

    public init(
      message: JSONValue? = nil
    ) {
      self.message = message
    }

    private enum CodingKeys: String, CodingKey {
      case message
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.message = values.contains(.message) ? try values.decode(JSONValue.self, forKey: .message) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(message, forKey: .message)
    }
  }

  public struct LiveServerEnvelopeReady: Codable, Hashable, Sendable {
    public var profile: String?
    public var sessionId: String?
    public var startsToolCalls: StartsToolCalls?

    public init(
      profile: String? = nil,
      sessionId: String? = nil,
      startsToolCalls: StartsToolCalls? = nil
    ) {
      self.profile = profile
      self.sessionId = sessionId
      self.startsToolCalls = startsToolCalls
    }
  }

  public struct LiveServerEnvelopeTrace: Codable, Hashable, Sendable {
    public var record: TraceRecord

    public init(
      record: TraceRecord
    ) {
      self.record = record
    }
  }

  public struct LiveTools: Codable, Hashable, Sendable {
    public var allow: [String]
    public var page: [String]

    public init(
      allow: [String],
      page: [String]
    ) {
      self.allow = allow
      self.page = page
    }
  }

  public struct LiveTurnBehaviour: Codable, Hashable, Sendable {
    public var allowSteering: Bool?

    public init(
      allowSteering: Bool? = nil
    ) {
      self.allowSteering = allowSteering
    }
  }

  public struct LoadedTool: Codable, Hashable, Sendable {
    public var type: String
    public var name: String
    public var description: String
    public var parameters: JSONObject
    public var live: LoadedToolLive?

    public init(
      type: String = "function",
      name: String,
      description: String,
      parameters: JSONObject,
      live: LoadedToolLive? = nil
    ) {
      self.type = type
      self.name = name
      self.description = description
      self.parameters = parameters
      self.live = live
    }
  }

  public struct LoadedToolLive: Codable, Hashable, Sendable {
    public var behavior: Behavior?
    public var scheduling: Scheduling?

    public init(
      behavior: Behavior? = nil,
      scheduling: Scheduling? = nil
    ) {
      self.behavior = behavior
      self.scheduling = scheduling
    }
  }

  public struct MediaRefused: Codable, Hashable, Sendable {
    public var dropped: [Dropped]
    public var said: String

    public init(
      dropped: [Dropped],
      said: String
    ) {
      self.dropped = dropped
      self.said = said
    }
  }

  public struct MediaUploadValue: Codable, Hashable, Sendable {
    public var attachment: Int
    public var slotId: String?

    public init(
      attachment: Int,
      slotId: String? = nil
    ) {
      self.attachment = attachment
      self.slotId = slotId
    }
  }

  public enum Meter: RawRepresentable, Codable, Hashable, Sendable {
    case history
    case input
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "history": self = .history
      case "input": self = .input
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .history: "history"
      case .input: "input"
      case .unknown(let value): value
      }
    }
  }

  public struct Model: Codable, Hashable, Sendable {
    public var `protocol`: String
    public var provider: String
    public var apiId: String
    public var options: JSONObject?
    public var keySlot: String?
    public var fallbackKeySlot: String?
    public var efforts: [String: Effort]?
    public var defaultEffort: String?
    public var allowEffortSelect: Bool?
    public var summaries: Bool?
    public var maxOutputTokens: Double?
    public var temperature: Double?
    public var builtInTools: [String]?
    public var compaction: ModelCompaction?
    public var limits: Limits?

    public init(
      `protocol`: String,
      provider: String,
      apiId: String,
      options: JSONObject? = nil,
      keySlot: String? = nil,
      fallbackKeySlot: String? = nil,
      efforts: [String: Effort]? = nil,
      defaultEffort: String? = nil,
      allowEffortSelect: Bool? = nil,
      summaries: Bool? = nil,
      maxOutputTokens: Double? = nil,
      temperature: Double? = nil,
      builtInTools: [String]? = nil,
      compaction: ModelCompaction? = nil,
      limits: Limits? = nil
    ) {
      self.protocol = `protocol`
      self.provider = provider
      self.apiId = apiId
      self.options = options
      self.keySlot = keySlot
      self.fallbackKeySlot = fallbackKeySlot
      self.efforts = efforts
      self.defaultEffort = defaultEffort
      self.allowEffortSelect = allowEffortSelect
      self.summaries = summaries
      self.maxOutputTokens = maxOutputTokens
      self.temperature = temperature
      self.builtInTools = builtInTools
      self.compaction = compaction
      self.limits = limits
    }
  }

  public struct ModelCompaction: Codable, Hashable, Sendable {
    public var maxTokens: Double
    public var compactAt: Double
    public var previousExchanges: Double
    public var profile: String?
    public var timing: Timing
    public var meter: Meter?
    public var writer: Writer?

    public init(
      maxTokens: Double,
      compactAt: Double,
      previousExchanges: Double,
      profile: String? = nil,
      timing: Timing,
      meter: Meter? = nil,
      writer: Writer? = nil
    ) {
      self.maxTokens = maxTokens
      self.compactAt = compactAt
      self.previousExchanges = previousExchanges
      self.profile = profile
      self.timing = timing
      self.meter = meter
      self.writer = writer
    }
  }

  public struct Notify: Codable, Hashable, Sendable {
    public var retryMs: Double?
    public var since: String?

    public init(
      retryMs: Double? = nil,
      since: String? = nil
    ) {
      self.retryMs = retryMs
      self.since = since
    }
  }

  public struct NotifyLine: Codable, Hashable, Sendable {
    public var type: String

    public init(
      type: String = "changed"
    ) {
      self.type = type
    }
  }

  public struct NotifyRequest: Codable, Hashable, Sendable {
    public var since: String?

    public init(
      since: String? = nil
    ) {
      self.since = since
    }
  }

  public struct Observability: Codable, Hashable, Sendable {
    public var record: Bool
    public var writeTo: WriteTo?
    public var sampleRate: Double
    public var include: Include
    public var scrub: Scrub
    public var resource: JSONObject
    public var retainForDays: Double
    public var rotateAfterMiB: Double
    public var hasOnWriteError: Bool

    public init(
      record: Bool,
      writeTo: WriteTo? = nil,
      sampleRate: Double,
      include: Include,
      scrub: Scrub,
      resource: JSONObject,
      retainForDays: Double,
      rotateAfterMiB: Double,
      hasOnWriteError: Bool
    ) {
      self.record = record
      self.writeTo = writeTo
      self.sampleRate = sampleRate
      self.include = include
      self.scrub = scrub
      self.resource = resource
      self.retainForDays = retainForDays
      self.rotateAfterMiB = rotateAfterMiB
      self.hasOnWriteError = hasOnWriteError
    }
  }

  public enum OnBlock: RawRepresentable, Codable, Hashable, Sendable {
    case retry
    case refuse
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "retry": self = .retry
      case "refuse": self = .refuse
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .retry: "retry"
      case .refuse: "refuse"
      case .unknown(let value): value
      }
    }
  }

  public struct OptionImage: Codable, Hashable, Sendable {
    public var uri: String
    public var mimeType: String
    public var alt: String?

    public init(
      uri: String,
      mimeType: String,
      alt: String? = nil
    ) {
      self.uri = uri
      self.mimeType = mimeType
      self.alt = alt
    }
  }

  public enum Outcome: RawRepresentable, Codable, Hashable, Sendable {
    case compacted
    case deferred
    case dropped
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "compacted": self = .compacted
      case "deferred": self = .deferred
      case "dropped": self = .dropped
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .compacted: "compacted"
      case .deferred: "deferred"
      case .dropped: "dropped"
      case .unknown(let value): value
      }
    }
  }

  public struct Outputs: Codable, Hashable, Sendable {
    public var structured: Structured?
    public var streaming: Streaming?

    public init(
      structured: Structured? = nil,
      streaming: Streaming? = nil
    ) {
      self.structured = structured
      self.streaming = streaming
    }
  }

  public struct PageFailed: Codable, Hashable, Sendable {
    public var code: String
    public var message: String?
    public var details: JSONObject?

    public init(
      code: String,
      message: String? = nil,
      details: JSONObject? = nil
    ) {
      self.code = code
      self.message = message
      self.details = details
    }
  }

  public struct PageResult: Codable, Hashable, Sendable {
    public var callId: String
    public var operationId: String
    public var grantId: String
    public var page: PageResultPage

    public init(
      callId: String,
      operationId: String,
      grantId: String,
      page: PageResultPage
    ) {
      self.callId = callId
      self.operationId = operationId
      self.grantId = grantId
      self.page = page
    }
  }

  public struct PageResultPage: Codable, Hashable, Sendable {
    public var output: JSONValue?
    public var failed: PageFailed?
    public var unanswered: Bool?
    public var timedOut: Bool?

    public init(
      output: JSONValue? = nil,
      failed: PageFailed? = nil,
      unanswered: Bool? = nil,
      timedOut: Bool? = nil
    ) {
      self.output = output
      self.failed = failed
      self.unanswered = unanswered
      self.timedOut = timedOut
    }

    private enum CodingKeys: String, CodingKey {
      case output, failed, unanswered, timedOut
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.failed = try values.decodeIfPresent(PageFailed.self, forKey: .failed)
      self.unanswered = try values.decodeIfPresent(Bool.self, forKey: .unanswered)
      self.timedOut = try values.decodeIfPresent(Bool.self, forKey: .timedOut)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(output, forKey: .output)
      try values.encodeIfPresent(failed, forKey: .failed)
      try values.encodeIfPresent(unanswered, forKey: .unanswered)
      try values.encodeIfPresent(timedOut, forKey: .timedOut)
    }
  }

  public enum Param: Codable, Hashable, Sendable {
    case text(String)
    case number(Double)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode(Double.self) { self = .number(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .number(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct PartRef: Codable, Hashable, Sendable {
    public var kind: String
    public var id: String

    public init(
      kind: String,
      id: String
    ) {
      self.kind = kind
      self.id = id
    }
  }

  public enum PartialReply: RawRepresentable, Codable, Hashable, Sendable {
    case retract
    case `continue`
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "retract": self = .retract
      case "continue": self = .continue
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .retract: "retract"
      case .continue: "continue"
      case .unknown(let value): value
      }
    }
  }

  public struct Pattern: Codable, Hashable, Sendable {
    public var theorem: Bool
    public var names: [String]

    public init(
      theorem: Bool,
      names: [String]
    ) {
      self.theorem = theorem
      self.names = names
    }
  }

  public struct Paused: Codable, Hashable, Sendable {
    public var events: [PausedEvent]
    public var blocks: [TranscriptBlock]

    public init(
      events: [PausedEvent],
      blocks: [TranscriptBlock]
    ) {
      self.events = events
      self.blocks = blocks
    }
  }

  /// Told apart by `type`.
  public enum PausedEvent: Codable, Hashable, Sendable {
    case providerWarning(ChatLineProviderWarning)
    case providerCheckpoint(ChatLineProviderCheckpoint)
    case text(UserTextPartText)
    case thought(UserTextPartText)
    case thinking
    case line(ChatLineLine)
    case custom(ChatLineCustom)
    case structured(ChatLineStructured)
    case structuredDraft(UserTextPartText)
    case attempt(ChatLineAttempt)
    case resend(ChatLineResend)
    case media(ChatLineMedia)
    case grounding(ChatLineGrounding)
    case citation(ChatLineCitation)
    case compaction(ChatLineCompaction)
    case evidence(ChatLineEvidence)
    case lateResults(ChatLineLateResults)
    case tokens(ChatLineTokens)
    case session(ChatLineSession)
    case guardrail(ChatLineGuardrail)
    case stage(ChatLineStage)
    case toolDraft(ChatLineToolDraft)
    case clientRenderableDraft(ChatLineClientRenderableDraft)
    case clientRenderable(ChatLineClientRenderable)
    case tool(ChatLineTool)
    case hookFailed(ChatLineHookFailed)
    case error(ChatLineError)
    case done(ChatLineDone)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "provider_warning": self = .providerWarning(try ChatLineProviderWarning(from: decoder))
      case "provider_checkpoint": self = .providerCheckpoint(try ChatLineProviderCheckpoint(from: decoder))
      case "text": self = .text(try UserTextPartText(from: decoder))
      case "thought": self = .thought(try UserTextPartText(from: decoder))
      case "thinking": self = .thinking
      case "line": self = .line(try ChatLineLine(from: decoder))
      case "custom": self = .custom(try ChatLineCustom(from: decoder))
      case "structured": self = .structured(try ChatLineStructured(from: decoder))
      case "structured_draft": self = .structuredDraft(try UserTextPartText(from: decoder))
      case "attempt": self = .attempt(try ChatLineAttempt(from: decoder))
      case "resend": self = .resend(try ChatLineResend(from: decoder))
      case "media": self = .media(try ChatLineMedia(from: decoder))
      case "grounding": self = .grounding(try ChatLineGrounding(from: decoder))
      case "citation": self = .citation(try ChatLineCitation(from: decoder))
      case "compaction": self = .compaction(try ChatLineCompaction(from: decoder))
      case "evidence": self = .evidence(try ChatLineEvidence(from: decoder))
      case "late_results": self = .lateResults(try ChatLineLateResults(from: decoder))
      case "tokens": self = .tokens(try ChatLineTokens(from: decoder))
      case "session": self = .session(try ChatLineSession(from: decoder))
      case "guardrail": self = .guardrail(try ChatLineGuardrail(from: decoder))
      case "stage": self = .stage(try ChatLineStage(from: decoder))
      case "tool_draft": self = .toolDraft(try ChatLineToolDraft(from: decoder))
      case "client_renderable_draft": self = .clientRenderableDraft(try ChatLineClientRenderableDraft(from: decoder))
      case "client_renderable": self = .clientRenderable(try ChatLineClientRenderable(from: decoder))
      case "tool": self = .tool(try ChatLineTool(from: decoder))
      case "hook_failed": self = .hookFailed(try ChatLineHookFailed(from: decoder))
      case "error": self = .error(try ChatLineError(from: decoder))
      case "done": self = .done(try ChatLineDone(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .providerWarning(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("provider_warning", forKey: .key)
        try value.encode(to: encoder)
      case .providerCheckpoint(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("provider_checkpoint", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .thought(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("thought", forKey: .key)
        try value.encode(to: encoder)
      case .thinking:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("thinking", forKey: .key)
      case .line(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("line", forKey: .key)
        try value.encode(to: encoder)
      case .custom(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("custom", forKey: .key)
        try value.encode(to: encoder)
      case .structured(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("structured", forKey: .key)
        try value.encode(to: encoder)
      case .structuredDraft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("structured_draft", forKey: .key)
        try value.encode(to: encoder)
      case .attempt(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("attempt", forKey: .key)
        try value.encode(to: encoder)
      case .resend(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("resend", forKey: .key)
        try value.encode(to: encoder)
      case .media(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media", forKey: .key)
        try value.encode(to: encoder)
      case .grounding(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("grounding", forKey: .key)
        try value.encode(to: encoder)
      case .citation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("citation", forKey: .key)
        try value.encode(to: encoder)
      case .compaction(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("compaction", forKey: .key)
        try value.encode(to: encoder)
      case .evidence(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("evidence", forKey: .key)
        try value.encode(to: encoder)
      case .lateResults(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("late_results", forKey: .key)
        try value.encode(to: encoder)
      case .tokens(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tokens", forKey: .key)
        try value.encode(to: encoder)
      case .session(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("session", forKey: .key)
        try value.encode(to: encoder)
      case .guardrail(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("guardrail", forKey: .key)
        try value.encode(to: encoder)
      case .stage(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("stage", forKey: .key)
        try value.encode(to: encoder)
      case .toolDraft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool_draft", forKey: .key)
        try value.encode(to: encoder)
      case .clientRenderableDraft(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("client_renderable_draft", forKey: .key)
        try value.encode(to: encoder)
      case .clientRenderable(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("client_renderable", forKey: .key)
        try value.encode(to: encoder)
      case .tool(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool", forKey: .key)
        try value.encode(to: encoder)
      case .hookFailed(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("hook_failed", forKey: .key)
        try value.encode(to: encoder)
      case .error(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("error", forKey: .key)
        try value.encode(to: encoder)
      case .done(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("done", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public enum Permission: RawRepresentable, Codable, Hashable, Sendable {
    case auto
    case sessionConsent
    case alwaysConfirm
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "auto": self = .auto
      case "session_consent": self = .sessionConsent
      case "always_confirm": self = .alwaysConfirm
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .auto: "auto"
      case .sessionConsent: "session_consent"
      case .alwaysConfirm: "always_confirm"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `type`.
  public enum ProfileInterface: Codable, Hashable, Sendable {
    case text(ProfileInterfaceText)
    case image(ProfileInterfaceImage)
    case transcription(ProfileInterfaceTranscription)
    case speech(ProfileInterfaceSpeech)
    case live(ProfileInterfaceLive)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try ProfileInterfaceText(from: decoder))
      case "image": self = .image(try ProfileInterfaceImage(from: decoder))
      case "transcription": self = .transcription(try ProfileInterfaceTranscription(from: decoder))
      case "speech": self = .speech(try ProfileInterfaceSpeech(from: decoder))
      case "live": self = .live(try ProfileInterfaceLive(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .image(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("image", forKey: .key)
        try value.encode(to: encoder)
      case .transcription(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("transcription", forKey: .key)
        try value.encode(to: encoder)
      case .speech(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("speech", forKey: .key)
        try value.encode(to: encoder)
      case .live(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("live", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var providerContinuation: ProviderContinuation? {
      switch self {
      case .text(let value): value.providerContinuation
      case .image(let value): value.providerContinuation
      case .transcription(let value): value.providerContinuation
      case .speech(let value): value.providerContinuation
      case .live(let value): value.providerContinuation
      case .unknown: nil
      }
    }

    public var id: String? {
      switch self {
      case .text(let value): value.id
      case .image(let value): value.id
      case .transcription(let value): value.id
      case .speech(let value): value.id
      case .live(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }

    public var models: [String: Model]? {
      switch self {
      case .text(let value): value.models
      case .image(let value): value.models
      case .transcription(let value): value.models
      case .speech(let value): value.models
      case .live(let value): value.models
      case .unknown: nil
      }
    }

    public var defaultModel: String? {
      switch self {
      case .text(let value): value.defaultModel
      case .image(let value): value.defaultModel
      case .transcription(let value): value.defaultModel
      case .speech(let value): value.defaultModel
      case .live(let value): value.defaultModel
      case .unknown(let value): value["defaultModel"]?.string
      }
    }

    public var allowModelSelect: Bool? {
      switch self {
      case .text(let value): value.allowModelSelect
      case .image(let value): value.allowModelSelect
      case .transcription(let value): value.allowModelSelect
      case .speech(let value): value.allowModelSelect
      case .live(let value): value.allowModelSelect
      case .unknown: nil
      }
    }

    public var labels: [String: String]? {
      switch self {
      case .text(let value): value.labels
      case .image(let value): value.labels
      case .transcription(let value): value.labels
      case .speech(let value): value.labels
      case .live(let value): value.labels
      case .unknown: nil
      }
    }

    public var guardrails: Guardrails? {
      switch self {
      case .text(let value): value.guardrails
      case .image(let value): value.guardrails
      case .transcription(let value): value.guardrails
      case .speech(let value): value.guardrails
      case .live(let value): value.guardrails
      case .unknown: nil
      }
    }

    public var observability: Observability? {
      switch self {
      case .text(let value): value.observability
      case .image(let value): value.observability
      case .transcription(let value): value.observability
      case .speech(let value): value.observability
      case .live(let value): value.observability
      case .unknown: nil
      }
    }
  }

  public struct ProfileInterfaceImage: Codable, Hashable, Sendable {
    public var providerContinuation: ProviderContinuation?
    public var id: String
    public var models: [String: Model]
    public var defaultModel: String
    public var allowModelSelect: Bool?
    public var maxSteps: Double?
    public var labels: [String: String]
    public var guardrails: Guardrails?
    public var observability: Observability?
    public var identity: TextIdentity
    public var outputs: Outputs?
    public var image: ImageImage
    public var inputs: TextInputs
    public var tools: TextTools
    public var turnBehaviour: ImageTurnBehaviour?
    public var canStop: Bool

    public init(
      providerContinuation: ProviderContinuation? = nil,
      id: String,
      models: [String: Model],
      defaultModel: String,
      allowModelSelect: Bool? = nil,
      maxSteps: Double? = nil,
      labels: [String: String],
      guardrails: Guardrails? = nil,
      observability: Observability? = nil,
      identity: TextIdentity,
      outputs: Outputs? = nil,
      image: ImageImage,
      inputs: TextInputs,
      tools: TextTools,
      turnBehaviour: ImageTurnBehaviour? = nil,
      canStop: Bool = true
    ) {
      self.providerContinuation = providerContinuation
      self.id = id
      self.models = models
      self.defaultModel = defaultModel
      self.allowModelSelect = allowModelSelect
      self.maxSteps = maxSteps
      self.labels = labels
      self.guardrails = guardrails
      self.observability = observability
      self.identity = identity
      self.outputs = outputs
      self.image = image
      self.inputs = inputs
      self.tools = tools
      self.turnBehaviour = turnBehaviour
      self.canStop = canStop
    }
  }

  public struct ProfileInterfaceLive: Codable, Hashable, Sendable {
    public var providerContinuation: ProviderContinuation?
    public var id: String
    public var models: [String: Model]
    public var defaultModel: String
    public var allowModelSelect: Bool?
    public var maxSteps: Double?
    public var labels: [String: String]
    public var guardrails: Guardrails?
    public var observability: Observability?
    public var identity: TextIdentity
    public var inputs: LiveInputs?
    public var live: LiveLive
    public var tools: LiveTools
    public var turnBehaviour: LiveTurnBehaviour?

    public init(
      providerContinuation: ProviderContinuation? = nil,
      id: String,
      models: [String: Model],
      defaultModel: String,
      allowModelSelect: Bool? = nil,
      maxSteps: Double? = nil,
      labels: [String: String],
      guardrails: Guardrails? = nil,
      observability: Observability? = nil,
      identity: TextIdentity,
      inputs: LiveInputs? = nil,
      live: LiveLive,
      tools: LiveTools,
      turnBehaviour: LiveTurnBehaviour? = nil
    ) {
      self.providerContinuation = providerContinuation
      self.id = id
      self.models = models
      self.defaultModel = defaultModel
      self.allowModelSelect = allowModelSelect
      self.maxSteps = maxSteps
      self.labels = labels
      self.guardrails = guardrails
      self.observability = observability
      self.identity = identity
      self.inputs = inputs
      self.live = live
      self.tools = tools
      self.turnBehaviour = turnBehaviour
    }
  }

  public struct ProfileInterfaceSpeech: Codable, Hashable, Sendable {
    public var providerContinuation: ProviderContinuation?
    public var id: String
    public var models: [String: Model]
    public var defaultModel: String
    public var allowModelSelect: Bool?
    public var maxSteps: Double?
    public var labels: [String: String]
    public var guardrails: Guardrails?
    public var observability: Observability?
    public var identity: TranscriptionIdentity
    public var outputs: Outputs?
    public var speech: Speech
    public var inputs: TextInputs
    public var turnBehaviour: ImageTurnBehaviour?
    public var canStop: Bool

    public init(
      providerContinuation: ProviderContinuation? = nil,
      id: String,
      models: [String: Model],
      defaultModel: String,
      allowModelSelect: Bool? = nil,
      maxSteps: Double? = nil,
      labels: [String: String],
      guardrails: Guardrails? = nil,
      observability: Observability? = nil,
      identity: TranscriptionIdentity,
      outputs: Outputs? = nil,
      speech: Speech,
      inputs: TextInputs,
      turnBehaviour: ImageTurnBehaviour? = nil,
      canStop: Bool = true
    ) {
      self.providerContinuation = providerContinuation
      self.id = id
      self.models = models
      self.defaultModel = defaultModel
      self.allowModelSelect = allowModelSelect
      self.maxSteps = maxSteps
      self.labels = labels
      self.guardrails = guardrails
      self.observability = observability
      self.identity = identity
      self.outputs = outputs
      self.speech = speech
      self.inputs = inputs
      self.turnBehaviour = turnBehaviour
      self.canStop = canStop
    }
  }

  public struct ProfileInterfaceText: Codable, Hashable, Sendable {
    public var providerContinuation: ProviderContinuation?
    public var id: String
    public var models: [String: Model]
    public var defaultModel: String
    public var allowModelSelect: Bool?
    public var maxSteps: Double?
    public var labels: [String: String]
    public var guardrails: Guardrails?
    public var observability: Observability?
    public var identity: TextIdentity
    public var outputs: Outputs?
    public var inputs: TextInputs
    public var tools: TextTools
    public var turnBehaviour: TextTurnBehaviour?
    public var canStop: Bool
    public var allowSteering: Bool

    public init(
      providerContinuation: ProviderContinuation? = nil,
      id: String,
      models: [String: Model],
      defaultModel: String,
      allowModelSelect: Bool? = nil,
      maxSteps: Double? = nil,
      labels: [String: String],
      guardrails: Guardrails? = nil,
      observability: Observability? = nil,
      identity: TextIdentity,
      outputs: Outputs? = nil,
      inputs: TextInputs,
      tools: TextTools,
      turnBehaviour: TextTurnBehaviour? = nil,
      canStop: Bool = true,
      allowSteering: Bool
    ) {
      self.providerContinuation = providerContinuation
      self.id = id
      self.models = models
      self.defaultModel = defaultModel
      self.allowModelSelect = allowModelSelect
      self.maxSteps = maxSteps
      self.labels = labels
      self.guardrails = guardrails
      self.observability = observability
      self.identity = identity
      self.outputs = outputs
      self.inputs = inputs
      self.tools = tools
      self.turnBehaviour = turnBehaviour
      self.canStop = canStop
      self.allowSteering = allowSteering
    }
  }

  public struct ProfileInterfaceTranscription: Codable, Hashable, Sendable {
    public var providerContinuation: ProviderContinuation?
    public var id: String
    public var models: [String: Model]
    public var defaultModel: String
    public var allowModelSelect: Bool?
    public var labels: [String: String]
    public var guardrails: Guardrails?
    public var observability: Observability?
    public var identity: TranscriptionIdentity
    public var outputs: Outputs?
    public var inputs: TextInputs
    public var canStop: Bool

    public init(
      providerContinuation: ProviderContinuation? = nil,
      id: String,
      models: [String: Model],
      defaultModel: String,
      allowModelSelect: Bool? = nil,
      labels: [String: String],
      guardrails: Guardrails? = nil,
      observability: Observability? = nil,
      identity: TranscriptionIdentity,
      outputs: Outputs? = nil,
      inputs: TextInputs,
      canStop: Bool = true
    ) {
      self.providerContinuation = providerContinuation
      self.id = id
      self.models = models
      self.defaultModel = defaultModel
      self.allowModelSelect = allowModelSelect
      self.labels = labels
      self.guardrails = guardrails
      self.observability = observability
      self.identity = identity
      self.outputs = outputs
      self.inputs = inputs
      self.canStop = canStop
    }
  }

  public struct Provenance: Codable, Hashable, Sendable {
    public var origin: ProvenanceOrigin
    public var tool: String
    public var depth: Double

    public init(
      origin: ProvenanceOrigin,
      tool: String,
      depth: Double
    ) {
      self.origin = origin
      self.tool = tool
      self.depth = depth
    }
  }

  public enum ProvenanceOrigin: RawRepresentable, Codable, Hashable, Sendable {
    case local
    case builtin
    case http
    case mcp
    case delegated
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "local": self = .local
      case "builtin": self = .builtin
      case "http": self = .http
      case "mcp": self = .mcp
      case "delegated": self = .delegated
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .local: "local"
      case .builtin: "builtin"
      case .http: "http"
      case .mcp: "mcp"
      case .delegated: "delegated"
      case .unknown(let value): value
      }
    }
  }

  public struct ProviderContinuation: Codable, Hashable, Sendable {
    public var history: History?

    public init(
      history: History? = nil
    ) {
      self.history = history
    }
  }

  public struct ProviderState: Codable, Hashable, Sendable {
    public var `protocol`: String
    public var provider: String
    public var version: Int
    public var apiId: String
    public var keySlot: String?
    public var compatibilityKey: String
    public var coveredHistoryLength: Int
    public var coveredHistoryHash: String
    public var coveredMessageHashes: [String]?
    public var data: JSONValue?
    public var wireCallIds: [String: String]?
    public var refusedMedia: RefusedMedia?

    public init(
      `protocol`: String,
      provider: String,
      version: Int,
      apiId: String,
      keySlot: String? = nil,
      compatibilityKey: String,
      coveredHistoryLength: Int,
      coveredHistoryHash: String,
      coveredMessageHashes: [String]? = nil,
      data: JSONValue? = nil,
      wireCallIds: [String: String]? = nil,
      refusedMedia: RefusedMedia? = nil
    ) {
      self.protocol = `protocol`
      self.provider = provider
      self.version = version
      self.apiId = apiId
      self.keySlot = keySlot
      self.compatibilityKey = compatibilityKey
      self.coveredHistoryLength = coveredHistoryLength
      self.coveredHistoryHash = coveredHistoryHash
      self.coveredMessageHashes = coveredMessageHashes
      self.data = data
      self.wireCallIds = wireCallIds
      self.refusedMedia = refusedMedia
    }

    private enum CodingKeys: String, CodingKey {
      case `protocol`, provider, version, apiId, keySlot, compatibilityKey, coveredHistoryLength, coveredHistoryHash, coveredMessageHashes, data, wireCallIds, refusedMedia
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.protocol = try values.decode(String.self, forKey: .protocol)
      self.provider = try values.decode(String.self, forKey: .provider)
      self.version = try values.decode(Int.self, forKey: .version)
      self.apiId = try values.decode(String.self, forKey: .apiId)
      self.keySlot = try values.decodeIfPresent(String.self, forKey: .keySlot)
      self.compatibilityKey = try values.decode(String.self, forKey: .compatibilityKey)
      self.coveredHistoryLength = try values.decode(Int.self, forKey: .coveredHistoryLength)
      self.coveredHistoryHash = try values.decode(String.self, forKey: .coveredHistoryHash)
      self.coveredMessageHashes = try values.decodeIfPresent([String].self, forKey: .coveredMessageHashes)
      self.data = values.contains(.data) ? try values.decode(JSONValue.self, forKey: .data) : nil
      self.wireCallIds = try values.decodeIfPresent([String: String].self, forKey: .wireCallIds)
      self.refusedMedia = try values.decodeIfPresent(RefusedMedia.self, forKey: .refusedMedia)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(`protocol`, forKey: .protocol)
      try values.encode(provider, forKey: .provider)
      try values.encode(version, forKey: .version)
      try values.encode(apiId, forKey: .apiId)
      try values.encodeIfPresent(keySlot, forKey: .keySlot)
      try values.encode(compatibilityKey, forKey: .compatibilityKey)
      try values.encode(coveredHistoryLength, forKey: .coveredHistoryLength)
      try values.encode(coveredHistoryHash, forKey: .coveredHistoryHash)
      try values.encodeIfPresent(coveredMessageHashes, forKey: .coveredMessageHashes)
      try values.encodeIfPresent(data, forKey: .data)
      try values.encodeIfPresent(wireCallIds, forKey: .wireCallIds)
      try values.encodeIfPresent(refusedMedia, forKey: .refusedMedia)
    }
  }

  public struct ProviderWarningWarning: Codable, Hashable, Sendable {
    public var code: String
    public var reason: WarningReason

    public init(
      code: String = "provider_state_rebuilt",
      reason: WarningReason
    ) {
      self.code = code
      self.reason = reason
    }
  }

  /// Told apart by `kind`.
  public enum Question: Codable, Hashable, Sendable {
    case textarea(QuestionTextarea)
    case select(QuestionSelect)
    case scale(QuestionScale)
    case number(QuestionNumber)
    case date(QuestionDate)
    case ranking(QuestionRanking)
    case allocation(QuestionAllocation)
    case constraintList(QuestionRanking)
    case mediaUpload(QuestionMediaUpload)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "textarea": self = .textarea(try QuestionTextarea(from: decoder))
      case "select": self = .select(try QuestionSelect(from: decoder))
      case "scale": self = .scale(try QuestionScale(from: decoder))
      case "number": self = .number(try QuestionNumber(from: decoder))
      case "date": self = .date(try QuestionDate(from: decoder))
      case "ranking": self = .ranking(try QuestionRanking(from: decoder))
      case "allocation": self = .allocation(try QuestionAllocation(from: decoder))
      case "constraint_list": self = .constraintList(try QuestionRanking(from: decoder))
      case "media_upload": self = .mediaUpload(try QuestionMediaUpload(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .textarea(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("textarea", forKey: .key)
        try value.encode(to: encoder)
      case .select(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("select", forKey: .key)
        try value.encode(to: encoder)
      case .scale(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("scale", forKey: .key)
        try value.encode(to: encoder)
      case .number(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("number", forKey: .key)
        try value.encode(to: encoder)
      case .date(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("date", forKey: .key)
        try value.encode(to: encoder)
      case .ranking(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ranking", forKey: .key)
        try value.encode(to: encoder)
      case .allocation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("allocation", forKey: .key)
        try value.encode(to: encoder)
      case .constraintList(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("constraint_list", forKey: .key)
        try value.encode(to: encoder)
      case .mediaUpload(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media_upload", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var id: String? {
      switch self {
      case .textarea(let value): value.id
      case .select(let value): value.id
      case .scale(let value): value.id
      case .number(let value): value.id
      case .date(let value): value.id
      case .ranking(let value): value.id
      case .allocation(let value): value.id
      case .constraintList(let value): value.id
      case .mediaUpload(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }

    public var label: String? {
      switch self {
      case .textarea(let value): value.label
      case .select(let value): value.label
      case .scale(let value): value.label
      case .number(let value): value.label
      case .date(let value): value.label
      case .ranking(let value): value.label
      case .allocation(let value): value.label
      case .constraintList(let value): value.label
      case .mediaUpload(let value): value.label
      case .unknown(let value): value["label"]?.string
      }
    }

    public var description: String? {
      switch self {
      case .textarea(let value): value.description
      case .select(let value): value.description
      case .scale(let value): value.description
      case .number(let value): value.description
      case .date(let value): value.description
      case .ranking(let value): value.description
      case .allocation(let value): value.description
      case .constraintList(let value): value.description
      case .mediaUpload(let value): value.description
      case .unknown(let value): value["description"]?.string
      }
    }
  }

  public struct QuestionAllocation: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var options: [SelectOption]
    public var total: Int
    public var step: Int

    public init(
      id: String,
      label: String,
      description: String? = nil,
      options: [SelectOption],
      total: Int,
      step: Int
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.options = options
      self.total = total
      self.step = step
    }
  }

  public struct QuestionDate: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var min: String?
    public var max: String?
    public var range: Bool?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      min: String? = nil,
      max: String? = nil,
      range: Bool? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.min = min
      self.max = max
      self.range = range
    }
  }

  public struct QuestionMediaUpload: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var min: Int
    public var max: Int
    public var slots: [SelectOption]?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      min: Int,
      max: Int,
      slots: [SelectOption]? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.min = min
      self.max = max
      self.slots = slots
    }
  }

  public struct QuestionNumber: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var min: Double
    public var max: Double
    public var step: Double
    public var placeholder: Double?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      min: Double,
      max: Double,
      step: Double,
      placeholder: Double? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.min = min
      self.max = max
      self.step = step
      self.placeholder = placeholder
    }
  }

  public struct QuestionRanking: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var options: [SelectOption]

    public init(
      id: String,
      label: String,
      description: String? = nil,
      options: [SelectOption]
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.options = options
    }
  }

  public struct QuestionScale: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var minLabel: String
    public var maxLabel: String

    public init(
      id: String,
      label: String,
      description: String? = nil,
      minLabel: String,
      maxLabel: String
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.minLabel = minLabel
      self.maxLabel = maxLabel
    }
  }

  public struct QuestionSelect: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var options: [SelectOption]
    public var multiple: Bool?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      options: [SelectOption],
      multiple: Bool? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.options = options
      self.multiple = multiple
    }
  }

  public struct QuestionTextarea: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var placeholder: String?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      placeholder: String? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.placeholder = placeholder
    }
  }

  public struct Quota: Codable, Hashable, Sendable {
    public var perDay: Double

    public init(
      perDay: Double
    ) {
      self.perDay = perDay
    }
  }

  public struct Reasoning: Codable, Hashable, Sendable {
    public var text: String?
    public var data: JSONValue?
    public var origin: ReasoningOrigin

    public init(
      text: String? = nil,
      data: JSONValue? = nil,
      origin: ReasoningOrigin
    ) {
      self.text = text
      self.data = data
      self.origin = origin
    }

    private enum CodingKeys: String, CodingKey {
      case text, data, origin
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.text = try values.decodeIfPresent(String.self, forKey: .text)
      self.data = values.contains(.data) ? try values.decode(JSONValue.self, forKey: .data) : nil
      self.origin = try values.decode(ReasoningOrigin.self, forKey: .origin)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(text, forKey: .text)
      try values.encodeIfPresent(data, forKey: .data)
      try values.encode(origin, forKey: .origin)
    }
  }

  public struct ReasoningOrigin: Codable, Hashable, Sendable {
    public var `protocol`: String
    public var provider: String?
    public var apiId: String?

    public init(
      `protocol`: String,
      provider: String? = nil,
      apiId: String? = nil
    ) {
      self.protocol = `protocol`
      self.provider = provider
      self.apiId = apiId
    }
  }

  public struct Reference: Codable, Hashable, Sendable {
    public var mimeType: String
    public var data: String?
    public var name: String?
    public var uri: String?

    public init(
      mimeType: String,
      data: String? = nil,
      name: String? = nil,
      uri: String? = nil
    ) {
      self.mimeType = mimeType
      self.data = data
      self.name = name
      self.uri = uri
    }
  }

  public struct RefusedMedia: Codable, Hashable, Sendable {
    public var types: [String]
    public var said: String

    public init(
      types: [String],
      said: String
    ) {
      self.types = types
      self.said = said
    }
  }

  public struct Removed: Codable, Hashable, Sendable {
    public var path: String
    public var reason: String
    public var item: JSONValue?
    public var cause: Cause?

    public init(
      path: String,
      reason: String,
      item: JSONValue? = nil,
      cause: Cause? = nil
    ) {
      self.path = path
      self.reason = reason
      self.item = item
      self.cause = cause
    }

    private enum CodingKeys: String, CodingKey {
      case path, reason, item, cause
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.path = try values.decode(String.self, forKey: .path)
      self.reason = try values.decode(String.self, forKey: .reason)
      self.item = values.contains(.item) ? try values.decode(JSONValue.self, forKey: .item) : nil
      self.cause = try values.decodeIfPresent(Cause.self, forKey: .cause)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(path, forKey: .path)
      try values.encode(reason, forKey: .reason)
      try values.encodeIfPresent(item, forKey: .item)
      try values.encodeIfPresent(cause, forKey: .cause)
    }
  }

  public struct Renders: Codable, Hashable, Sendable {
    public var number: Int
    public var replaces: String?

    public init(
      number: Int,
      replaces: String? = nil
    ) {
      self.number = number
      self.replaces = replaces
    }
  }

  public enum Reply: RawRepresentable, Codable, Hashable, Sendable {
    case retracted
    case continued
    case unshown
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "retracted": self = .retracted
      case "continued": self = .continued
      case "unshown": self = .unshown
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .retracted: "retracted"
      case .continued: "continued"
      case .unshown: "unshown"
      case .unknown(let value): value
      }
    }
  }

  public struct Resume: Codable, Hashable, Sendable {
    public var providerState: ProviderState
    public var awayMs: Double

    public init(
      providerState: ProviderState,
      awayMs: Double
    ) {
      self.providerState = providerState
      self.awayMs = awayMs
    }
  }

  public struct Resumption: Codable, Hashable, Sendable {
    public var allowContinue: [AllowContinue]?
    public var autoContinue: [AllowContinue]?
    public var maxContinues: Double?
    public var partialReply: PartialReply?

    public init(
      allowContinue: [AllowContinue]? = nil,
      autoContinue: [AllowContinue]? = nil,
      maxContinues: Double? = nil,
      partialReply: PartialReply? = nil
    ) {
      self.allowContinue = allowContinue
      self.autoContinue = autoContinue
      self.maxContinues = maxContinues
      self.partialReply = partialReply
    }
  }

  public struct RewindRequest: Codable, Hashable, Sendable {
    public var conversation: String
    public var after: String?

    public init(
      conversation: String,
      after: String?
    ) {
      self.conversation = conversation
      self.after = after
    }

    private enum CodingKeys: String, CodingKey {
      case conversation, after
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.conversation = try values.decode(String.self, forKey: .conversation)
      self.after = try values.decode(String?.self, forKey: .after)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(conversation, forKey: .conversation)
      try values.encode(after, forKey: .after)
    }
  }

  public struct RewoundConversation: Codable, Hashable, Sendable {
    public var conversation: String
    public var view: ConversationView

    public init(
      conversation: String,
      view: ConversationView
    ) {
      self.conversation = conversation
      self.view = view
    }
  }

  public struct Running: Codable, Hashable, Sendable {
    public var since: Double
    public var prompt: [TranscriptBlock]
    public var heldUntil: Double

    public init(
      since: Double,
      prompt: [TranscriptBlock],
      heldUntil: Double
    ) {
      self.since = since
      self.prompt = prompt
      self.heldUntil = heldUntil
    }
  }

  public struct Saved: Codable, Hashable, Sendable {
    public var conversation: String
    public var landsAs: [String]

    public init(
      conversation: String,
      landsAs: [String]
    ) {
      self.conversation = conversation
      self.landsAs = landsAs
    }
  }

  public enum Scheduling: RawRepresentable, Codable, Hashable, Sendable {
    case silent
    case whenidle
    case interrupt
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "SILENT": self = .silent
      case "WHEN_IDLE": self = .whenidle
      case "INTERRUPT": self = .interrupt
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .silent: "SILENT"
      case .whenidle: "WHEN_IDLE"
      case .interrupt: "INTERRUPT"
      case .unknown(let value): value
      }
    }
  }

  public struct Scrub: Codable, Hashable, Sendable {
    public var sensitive: Sensitive
    public var injection: Sensitive
    public var canary: Sensitive

    public init(
      sensitive: Sensitive,
      injection: Sensitive,
      canary: Sensitive
    ) {
      self.sensitive = sensitive
      self.injection = injection
      self.canary = canary
    }
  }

  public enum SelectMode: RawRepresentable, Codable, Hashable, Sendable {
    case answered
    case agentDecides
    case somethingElse
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "answered": self = .answered
      case "agent_decides": self = .agentDecides
      case "something_else": self = .somethingElse
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .answered: "answered"
      case .agentDecides: "agent_decides"
      case .somethingElse: "something_else"
      case .unknown(let value): value
      }
    }
  }

  public struct SelectOption: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var image: OptionImage?
    public var ref: PartRef?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      image: OptionImage? = nil,
      ref: PartRef? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.image = image
      self.ref = ref
    }
  }

  public enum Sensitive: Codable, Hashable, Sendable {
    case bool(Bool)
    case object(SensitiveObject)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(Bool.self) { self = .bool(read); return }
      if let read = try? value.decode(SensitiveObject.self) { self = .object(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .bool(let read): try value.encode(read)
      case .object(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct SensitiveObject: Codable, Hashable, Sendable {
    public var theorem: Bool
    public var host: Bool

    public init(
      theorem: Bool,
      host: Bool
    ) {
      self.theorem = theorem
      self.host = host
    }
  }

  /// Told apart by `kind`.
  public enum Session: Codable, Hashable, Sendable {
    case closingSoon(SessionClosingSoon)
    case ended(SessionEnded)
    case status(SessionStatus)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "closing_soon": self = .closingSoon(try SessionClosingSoon(from: decoder))
      case "ended": self = .ended(try SessionEnded(from: decoder))
      case "waiting_for_input", "turn_complete", "working", "idle": self = .status(try SessionStatus(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .closingSoon(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("closing_soon", forKey: .key)
        try value.encode(to: encoder)
      case .ended(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ended", forKey: .key)
        try value.encode(to: encoder)
      case .status(let value):
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct SessionClosingSoon: Codable, Hashable, Sendable {
    public var timeLeftMs: Double?

    public init(
      timeLeftMs: Double? = nil
    ) {
      self.timeLeftMs = timeLeftMs
    }
  }

  public struct SessionEnded: Codable, Hashable, Sendable {
    public var timeLeftMs: Double?
    public var ended: Ended
    public var message: String

    public init(
      timeLeftMs: Double? = nil,
      ended: Ended,
      message: String
    ) {
      self.timeLeftMs = timeLeftMs
      self.ended = ended
      self.message = message
    }
  }

  public struct SessionStatus: Codable, Hashable, Sendable {
    public var kind: StatusKind

    public init(
      kind: StatusKind
    ) {
      self.kind = kind
    }
  }

  public enum SetBy: RawRepresentable, Codable, Hashable, Sendable {
    case host
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "host": self = .host
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .host: "host"
      case .unknown(let value): value
      }
    }
  }

  public enum SignalKind: RawRepresentable, Codable, Hashable, Sendable {
    case voiceActivity
    case urlContext
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "voice_activity": self = .voiceActivity
      case "url_context": self = .urlContext
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .voiceActivity: "voice_activity"
      case .urlContext: "url_context"
      case .unknown(let value): value
      }
    }
  }

  public struct SignedIn: Codable, Hashable, Sendable {
    public var service: String
    public var slot: String
    public var at: Double

    public init(
      service: String,
      slot: String,
      at: Double
    ) {
      self.service = service
      self.slot = slot
      self.at = at
    }
  }

  public struct SlidingWindow: Codable, Hashable, Sendable {
    public var targetTokens: Double?

    public init(
      targetTokens: Double? = nil
    ) {
      self.targetTokens = targetTokens
    }
  }

  public struct Source: Codable, Hashable, Sendable {
    public var title: String
    public var uri: String
    public var type: SourceType
    public var placeId: String?

    public init(
      title: String,
      uri: String,
      type: SourceType,
      placeId: String? = nil
    ) {
      self.title = title
      self.uri = uri
      self.type = type
      self.placeId = placeId
    }
  }

  public enum SourceType: RawRepresentable, Codable, Hashable, Sendable {
    case web
    case maps
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "web": self = .web
      case "maps": self = .maps
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .web: "web"
      case .maps: "maps"
      case .unknown(let value): value
      }
    }
  }

  public struct SpanEvent: Codable, Hashable, Sendable {
    public var name: String
    public var timeUnixNano: String
    public var attributes: JSONObject

    public init(
      name: String,
      timeUnixNano: String,
      attributes: JSONObject
    ) {
      self.name = name
      self.timeUnixNano = timeUnixNano
      self.attributes = attributes
    }
  }

  public enum SpanKind: RawRepresentable, Codable, Hashable, Sendable {
    case `internal`
    case client
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "INTERNAL": self = .internal
      case "CLIENT": self = .client
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .internal: "INTERNAL"
      case .client: "CLIENT"
      case .unknown(let value): value
      }
    }
  }

  public struct SpanStatus: Codable, Hashable, Sendable {
    public var code: StatusCode
    public var message: String?

    public init(
      code: StatusCode,
      message: String? = nil
    ) {
      self.code = code
      self.message = message
    }
  }

  public struct Speech: Codable, Hashable, Sendable {
    public var voice: String?
    public var style: String?
    public var speed: Double?
    public var format: Format?

    public init(
      voice: String? = nil,
      style: String? = nil,
      speed: Double? = nil,
      format: Format? = nil
    ) {
      self.voice = voice
      self.style = style
      self.speed = speed
      self.format = format
    }
  }

  public enum StageStage: RawRepresentable, Codable, Hashable, Sendable {
    case preTurn
    case preTool
    case postTool
    case postStep
    case beforeEnd
    case postTurn
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "pre_turn": self = .preTurn
      case "pre_tool": self = .preTool
      case "post_tool": self = .postTool
      case "post_step": self = .postStep
      case "before_end": self = .beforeEnd
      case "post_turn": self = .postTurn
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .preTurn: "pre_turn"
      case .preTool: "pre_tool"
      case .postTool: "post_tool"
      case .postStep: "post_step"
      case .beforeEnd: "before_end"
      case .postTurn: "post_turn"
      case .unknown(let value): value
      }
    }
  }

  public struct StageTools: Codable, Hashable, Sendable {
    public var loaded: [LoadedTool]
    public var unloaded: [String]

    public init(
      loaded: [LoadedTool],
      unloaded: [String]
    ) {
      self.loaded = loaded
      self.unloaded = unloaded
    }
  }

  public struct StageWarning: Codable, Hashable, Sendable {
    public var code: StageWarningCode
    public var message: String
    public var field: String

    public init(
      code: StageWarningCode,
      message: String,
      field: String
    ) {
      self.code = code
      self.message = message
      self.field = field
    }
  }

  public enum StageWarningCode: RawRepresentable, Codable, Hashable, Sendable {
    case affordanceNotAllowed
    case injectNotAllowed
    case injectRejectedMaxSteps
    case injectInvalidMessages
    case injectIdInvalid
    case injectHostInvalid
    case injectUserPartsInvalid
    case injectAnswersInvalid
    case injectReleasedInvalid
    case toolListInvalid
    case toolListNotApplied
    case denyInvalid
    case confirmInvalid
    case mutateInvalid
    case labelFailedInvalid
    case abortInvalid
    case abortTooLate
    case waitForInvalid
    case endNotAllowed
    case endInvalid
    case contextInvalid
    case contextNotAllowed
    case unknownField
    case resultInvalid
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "affordance_not_allowed": self = .affordanceNotAllowed
      case "inject_not_allowed": self = .injectNotAllowed
      case "inject_rejected_max_steps": self = .injectRejectedMaxSteps
      case "inject_invalid_messages": self = .injectInvalidMessages
      case "inject_id_invalid": self = .injectIdInvalid
      case "inject_host_invalid": self = .injectHostInvalid
      case "inject_user_parts_invalid": self = .injectUserPartsInvalid
      case "inject_answers_invalid": self = .injectAnswersInvalid
      case "inject_released_invalid": self = .injectReleasedInvalid
      case "tool_list_invalid": self = .toolListInvalid
      case "tool_list_not_applied": self = .toolListNotApplied
      case "deny_invalid": self = .denyInvalid
      case "confirm_invalid": self = .confirmInvalid
      case "mutate_invalid": self = .mutateInvalid
      case "label_failed_invalid": self = .labelFailedInvalid
      case "abort_invalid": self = .abortInvalid
      case "abort_too_late": self = .abortTooLate
      case "wait_for_invalid": self = .waitForInvalid
      case "end_not_allowed": self = .endNotAllowed
      case "end_invalid": self = .endInvalid
      case "context_invalid": self = .contextInvalid
      case "context_not_allowed": self = .contextNotAllowed
      case "unknown_field": self = .unknownField
      case "result_invalid": self = .resultInvalid
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .affordanceNotAllowed: "affordance_not_allowed"
      case .injectNotAllowed: "inject_not_allowed"
      case .injectRejectedMaxSteps: "inject_rejected_max_steps"
      case .injectInvalidMessages: "inject_invalid_messages"
      case .injectIdInvalid: "inject_id_invalid"
      case .injectHostInvalid: "inject_host_invalid"
      case .injectUserPartsInvalid: "inject_user_parts_invalid"
      case .injectAnswersInvalid: "inject_answers_invalid"
      case .injectReleasedInvalid: "inject_released_invalid"
      case .toolListInvalid: "tool_list_invalid"
      case .toolListNotApplied: "tool_list_not_applied"
      case .denyInvalid: "deny_invalid"
      case .confirmInvalid: "confirm_invalid"
      case .mutateInvalid: "mutate_invalid"
      case .labelFailedInvalid: "label_failed_invalid"
      case .abortInvalid: "abort_invalid"
      case .abortTooLate: "abort_too_late"
      case .waitForInvalid: "wait_for_invalid"
      case .endNotAllowed: "end_not_allowed"
      case .endInvalid: "end_invalid"
      case .contextInvalid: "context_invalid"
      case .contextNotAllowed: "context_not_allowed"
      case .unknownField: "unknown_field"
      case .resultInvalid: "result_invalid"
      case .unknown(let value): value
      }
    }
  }

  public struct StartRequest: Codable, Hashable, Sendable {
    public var blocks: [TranscriptBlock]

    public init(
      blocks: [TranscriptBlock]
    ) {
      self.blocks = blocks
    }
  }

  public enum StartSensitivity: RawRepresentable, Codable, Hashable, Sendable {
    case startsensitivitylow
    case startsensitivityhigh
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "START_SENSITIVITY_LOW": self = .startsensitivitylow
      case "START_SENSITIVITY_HIGH": self = .startsensitivityhigh
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .startsensitivitylow: "START_SENSITIVITY_LOW"
      case .startsensitivityhigh: "START_SENSITIVITY_HIGH"
      case .unknown(let value): value
      }
    }
  }

  public enum StartsToolCalls: RawRepresentable, Codable, Hashable, Sendable {
    case page
    case relay
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "page": self = .page
      case "relay": self = .relay
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .page: "page"
      case .relay: "relay"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `phase`.
  public enum State: Codable, Hashable, Sendable {
    case running(StateRunning)
    case gate(StateGate)
    case background(StateBackground)
    case complete(StateComplete)
    case error(StateError)
    case cancel(StateCancel)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "phase" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "running": self = .running(try StateRunning(from: decoder))
      case "gate": self = .gate(try StateGate(from: decoder))
      case "background": self = .background(try StateBackground(from: decoder))
      case "complete": self = .complete(try StateComplete(from: decoder))
      case "error": self = .error(try StateError(from: decoder))
      case "cancel": self = .cancel(try StateCancel(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .running(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("running", forKey: .key)
        try value.encode(to: encoder)
      case .gate(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("gate", forKey: .key)
        try value.encode(to: encoder)
      case .background(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("background", forKey: .key)
        try value.encode(to: encoder)
      case .complete(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("complete", forKey: .key)
        try value.encode(to: encoder)
      case .error(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("error", forKey: .key)
        try value.encode(to: encoder)
      case .cancel(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("cancel", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var name: String? {
      switch self {
      case .running(let value): value.name
      case .gate(let value): value.name
      case .background(let value): value.name
      case .complete(let value): value.name
      case .error(let value): value.name
      case .cancel(let value): value.name
      case .unknown(let value): value["name"]?.string
      }
    }

    public var callId: String? {
      switch self {
      case .running(let value): value.callId
      case .gate(let value): value.callId
      case .background(let value): value.callId
      case .complete(let value): value.callId
      case .error(let value): value.callId
      case .cancel(let value): value.callId
      case .unknown(let value): value["callId"]?.string
      }
    }

    public var at: Double? {
      switch self {
      case .running(let value): value.at
      case .gate(let value): value.at
      case .background(let value): value.at
      case .complete(let value): value.at
      case .error(let value): value.at
      case .cancel(let value): value.at
      case .unknown: nil
      }
    }
  }

  public struct StateBackground: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var setBy: SetBy?
    public var readBack: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      setBy: SetBy? = nil,
      readBack: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.setBy = setBy
      self.readBack = readBack
    }
  }

  public struct StateCancel: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double

    public init(
      name: String,
      callId: String,
      at: Double
    ) {
      self.name = name
      self.callId = callId
      self.at = at
    }
  }

  public struct StateComplete: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var setBy: SetBy?
    public var readBack: String?
    public var output: JSONValue?
    public var activityPast: String?
    public var awaiting: Bool?
    public var parts: [CompletePart]?
    public var modelRead: [Int]?
    public var hidden: Bool?
    public var tokens: TokenUsage?
    public var loadedTools: [LoadedTool]?

    public init(
      name: String,
      callId: String,
      at: Double,
      setBy: SetBy? = nil,
      readBack: String? = nil,
      output: JSONValue? = nil,
      activityPast: String? = nil,
      awaiting: Bool? = nil,
      parts: [CompletePart]? = nil,
      modelRead: [Int]? = nil,
      hidden: Bool? = nil,
      tokens: TokenUsage? = nil,
      loadedTools: [LoadedTool]? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.setBy = setBy
      self.readBack = readBack
      self.output = output
      self.activityPast = activityPast
      self.awaiting = awaiting
      self.parts = parts
      self.modelRead = modelRead
      self.hidden = hidden
      self.tokens = tokens
      self.loadedTools = loadedTools
    }

    private enum CodingKeys: String, CodingKey {
      case name, callId, at, setBy, readBack, output, activityPast, awaiting, parts, modelRead, hidden, tokens, loadedTools
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.at = try values.decode(Double.self, forKey: .at)
      self.setBy = try values.decodeIfPresent(SetBy.self, forKey: .setBy)
      self.readBack = try values.decodeIfPresent(String.self, forKey: .readBack)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.activityPast = try values.decodeIfPresent(String.self, forKey: .activityPast)
      self.awaiting = try values.decodeIfPresent(Bool.self, forKey: .awaiting)
      self.parts = try values.decodeIfPresent([CompletePart].self, forKey: .parts)
      self.modelRead = try values.decodeIfPresent([Int].self, forKey: .modelRead)
      self.hidden = try values.decodeIfPresent(Bool.self, forKey: .hidden)
      self.tokens = try values.decodeIfPresent(TokenUsage.self, forKey: .tokens)
      self.loadedTools = try values.decodeIfPresent([LoadedTool].self, forKey: .loadedTools)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encode(callId, forKey: .callId)
      try values.encode(at, forKey: .at)
      try values.encodeIfPresent(setBy, forKey: .setBy)
      try values.encodeIfPresent(readBack, forKey: .readBack)
      try values.encodeIfPresent(output, forKey: .output)
      try values.encodeIfPresent(activityPast, forKey: .activityPast)
      try values.encodeIfPresent(awaiting, forKey: .awaiting)
      try values.encodeIfPresent(parts, forKey: .parts)
      try values.encodeIfPresent(modelRead, forKey: .modelRead)
      try values.encodeIfPresent(hidden, forKey: .hidden)
      try values.encodeIfPresent(tokens, forKey: .tokens)
      try values.encodeIfPresent(loadedTools, forKey: .loadedTools)
    }
  }

  public struct StateError: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var setBy: SetBy?
    public var readBack: String?
    public var failure: ToolFailure
    public var activityPast: String?
    public var tokens: TokenUsage?

    public init(
      name: String,
      callId: String,
      at: Double,
      setBy: SetBy? = nil,
      readBack: String? = nil,
      failure: ToolFailure,
      activityPast: String? = nil,
      tokens: TokenUsage? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.setBy = setBy
      self.readBack = readBack
      self.failure = failure
      self.activityPast = activityPast
      self.tokens = tokens
    }
  }

  public struct StateGate: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var gate: ToolGate
    public var readBack: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      gate: ToolGate,
      readBack: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.gate = gate
      self.readBack = readBack
    }
  }

  public struct StateRunning: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var edited: Edited?
    public var activity: String?
    public var access: Access?

    public init(
      name: String,
      callId: String,
      at: Double,
      edited: Edited? = nil,
      activity: String? = nil,
      access: Access? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.edited = edited
      self.activity = activity
      self.access = access
    }
  }

  public struct Stated: Codable, Hashable, Sendable {
    public var path: String?
    public var options: [String: String]?

    public init(
      path: String? = nil,
      options: [String: String]? = nil
    ) {
      self.path = path
      self.options = options
    }
  }

  public enum StatusCode: RawRepresentable, Codable, Hashable, Sendable {
    case ok
    case error
    case unset
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "OK": self = .ok
      case "ERROR": self = .error
      case "UNSET": self = .unset
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .ok: "OK"
      case .error: "ERROR"
      case .unset: "UNSET"
      case .unknown(let value): value
      }
    }
  }

  public enum StatusKind: RawRepresentable, Codable, Hashable, Sendable {
    case waitingForInput
    case turnComplete
    case working
    case idle
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "waiting_for_input": self = .waitingForInput
      case "turn_complete": self = .turnComplete
      case "working": self = .working
      case "idle": self = .idle
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .waitingForInput: "waiting_for_input"
      case .turnComplete: "turn_complete"
      case .working: "working"
      case .idle: "idle"
      case .unknown(let value): value
      }
    }
  }

  public struct SteerReply: Codable, Hashable, Sendable {
    public var saved: Saved?

    public init(
      saved: Saved? = nil
    ) {
      self.saved = saved
    }
  }

  public struct SteerRequest: Codable, Hashable, Sendable {
    public var turnId: String?
    public var id: String
    public var input: SteerRequestInput
    public var conversation: String?

    public init(
      turnId: String? = nil,
      id: String,
      input: SteerRequestInput,
      conversation: String? = nil
    ) {
      self.turnId = turnId
      self.id = id
      self.input = input
      self.conversation = conversation
    }
  }

  public struct SteerRequestInput: Codable, Hashable, Sendable {
    public var text: String?
    public var parts: [UserPart]?
    public var attachments: [Attachment]?
    public var voice: [Attachment]?
    public var answers: AskResponse?

    public init(
      text: String? = nil,
      parts: [UserPart]? = nil,
      attachments: [Attachment]? = nil,
      voice: [Attachment]? = nil,
      answers: AskResponse? = nil
    ) {
      self.text = text
      self.parts = parts
      self.attachments = attachments
      self.voice = voice
      self.answers = answers
    }
  }

  public struct Stop: Codable, Hashable, Sendable {
    public var kind: StopKind
    public var native: String?

    public init(
      kind: StopKind,
      native: String? = nil
    ) {
      self.kind = kind
      self.native = native
    }
  }

  public enum StopKind: RawRepresentable, Codable, Hashable, Sendable {
    case completed
    case length
    case tool
    case gate
    case filtered
    case providerError
    case cancelled
    case streamIncomplete
    case stepLimit
    case answerMissing
    case interrupted
    case generationComplete
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "completed": self = .completed
      case "length": self = .length
      case "tool": self = .tool
      case "gate": self = .gate
      case "filtered": self = .filtered
      case "provider_error": self = .providerError
      case "cancelled": self = .cancelled
      case "stream_incomplete": self = .streamIncomplete
      case "step_limit": self = .stepLimit
      case "answer_missing": self = .answerMissing
      case "interrupted": self = .interrupted
      case "generation_complete": self = .generationComplete
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .completed: "completed"
      case .length: "length"
      case .tool: "tool"
      case .gate: "gate"
      case .filtered: "filtered"
      case .providerError: "provider_error"
      case .cancelled: "cancelled"
      case .streamIncomplete: "stream_incomplete"
      case .stepLimit: "step_limit"
      case .answerMissing: "answer_missing"
      case .interrupted: "interrupted"
      case .generationComplete: "generation_complete"
      case .unknown(let value): value
      }
    }
  }

  public struct StopRequest: Codable, Hashable, Sendable {
    public var turnId: String?
    public var conversation: String?

    public init(
      turnId: String? = nil,
      conversation: String? = nil
    ) {
      self.turnId = turnId
      self.conversation = conversation
    }
  }

  public struct Streaming: Codable, Hashable, Sendable {
    public var mode: StreamingMode?
    public var streamThoughts: Bool?

    public init(
      mode: StreamingMode? = nil,
      streamThoughts: Bool? = nil
    ) {
      self.mode = mode
      self.streamThoughts = streamThoughts
    }
  }

  public enum StreamingMode: RawRepresentable, Codable, Hashable, Sendable {
    case sse
    case buffered
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "sse": self = .sse
      case "buffered": self = .buffered
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .sse: "sse"
      case .buffered: "buffered"
      case .unknown(let value): value
      }
    }
  }

  public enum Structured: Codable, Hashable, Sendable {
    case text(String)
    case object(StructuredObject)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode(StructuredObject.self) { self = .object(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .object(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct StructuredFailed: Codable, Hashable, Sendable {
    public var path: String
    public var error: String

    public init(
      path: String,
      error: String
    ) {
      self.path = path
      self.error = error
    }
  }

  public struct StructuredObject: Codable, Hashable, Sendable {
    public var by: String
    public var map: [String: String]
    public var fallback: String

    public init(
      by: String,
      map: [String: String],
      fallback: String
    ) {
      self.by = by
      self.map = map
      self.fallback = fallback
    }
  }

  public enum System: Codable, Hashable, Sendable {
    case text(String)
    case list([SystemList])
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode([SystemList].self) { self = .list(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .list(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public enum SystemList: Codable, Hashable, Sendable {
    case text(String)
    case list([ListList])
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode([ListList].self) { self = .list(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .list(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct TextIdentity: Codable, Hashable, Sendable {
    public var handle: String
    public var options: [String: IdentityOption]?
    public var system: System?

    public init(
      handle: String,
      options: [String: IdentityOption]? = nil,
      system: System? = nil
    ) {
      self.handle = handle
      self.options = options
      self.system = system
    }
  }

  public struct TextInputs: Codable, Hashable, Sendable {
    public var text: Bool
    public var maxTextChars: Double?
    public var attachments: Attachments?
    public var voice: Voice?
    public var maxFiles: Double?
    public var maxBytes: Double?
    public var maxTurnBytes: Double?
    public var limitsByMime: [String: Double]?
    public var options: [String: IdentityOption]?
    public var context: Context?

    public init(
      text: Bool,
      maxTextChars: Double? = nil,
      attachments: Attachments?,
      voice: Voice?,
      maxFiles: Double? = nil,
      maxBytes: Double? = nil,
      maxTurnBytes: Double? = nil,
      limitsByMime: [String: Double]? = nil,
      options: [String: IdentityOption]? = nil,
      context: Context? = nil
    ) {
      self.text = text
      self.maxTextChars = maxTextChars
      self.attachments = attachments
      self.voice = voice
      self.maxFiles = maxFiles
      self.maxBytes = maxBytes
      self.maxTurnBytes = maxTurnBytes
      self.limitsByMime = limitsByMime
      self.options = options
      self.context = context
    }

    private enum CodingKeys: String, CodingKey {
      case text, maxTextChars, attachments, voice, maxFiles, maxBytes, maxTurnBytes, limitsByMime, options, context
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.text = try values.decode(Bool.self, forKey: .text)
      self.maxTextChars = try values.decodeIfPresent(Double.self, forKey: .maxTextChars)
      self.attachments = try values.decode(Attachments?.self, forKey: .attachments)
      self.voice = try values.decode(Voice?.self, forKey: .voice)
      self.maxFiles = try values.decodeIfPresent(Double.self, forKey: .maxFiles)
      self.maxBytes = try values.decodeIfPresent(Double.self, forKey: .maxBytes)
      self.maxTurnBytes = try values.decodeIfPresent(Double.self, forKey: .maxTurnBytes)
      self.limitsByMime = try values.decodeIfPresent([String: Double].self, forKey: .limitsByMime)
      self.options = try values.decodeIfPresent([String: IdentityOption].self, forKey: .options)
      self.context = try values.decodeIfPresent(Context.self, forKey: .context)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(text, forKey: .text)
      try values.encodeIfPresent(maxTextChars, forKey: .maxTextChars)
      try values.encode(attachments, forKey: .attachments)
      try values.encode(voice, forKey: .voice)
      try values.encodeIfPresent(maxFiles, forKey: .maxFiles)
      try values.encodeIfPresent(maxBytes, forKey: .maxBytes)
      try values.encodeIfPresent(maxTurnBytes, forKey: .maxTurnBytes)
      try values.encodeIfPresent(limitsByMime, forKey: .limitsByMime)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
    }
  }

  public struct TextTools: Codable, Hashable, Sendable {
    public var allow: [String]
    public var page: [String]
    public var t2Loader: String?
    public var parallel: Bool?
    public var showData: Bool?

    public init(
      allow: [String],
      page: [String],
      t2Loader: String? = nil,
      parallel: Bool? = nil,
      showData: Bool? = nil
    ) {
      self.allow = allow
      self.page = page
      self.t2Loader = t2Loader
      self.parallel = parallel
      self.showData = showData
    }
  }

  public struct TextTurnBehaviour: Codable, Hashable, Sendable {
    public var resumption: Resumption?
    public var allowSteering: Bool?
    public var atStepLimit: AtStepLimit?

    public init(
      resumption: Resumption? = nil,
      allowSteering: Bool? = nil,
      atStepLimit: AtStepLimit? = nil
    ) {
      self.resumption = resumption
      self.allowSteering = allowSteering
      self.atStepLimit = atStepLimit
    }
  }

  public enum TextareaMode: RawRepresentable, Codable, Hashable, Sendable {
    case answered
    case agentDecides
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "answered": self = .answered
      case "agent_decides": self = .agentDecides
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .answered: "answered"
      case .agentDecides: "agent_decides"
      case .unknown(let value): value
      }
    }
  }

  public enum Timing: RawRepresentable, Codable, Hashable, Sendable {
    case before
    case after
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "before": self = .before
      case "after": self = .after
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .before: "before"
      case .after: "after"
      case .unknown(let value): value
      }
    }
  }

  public struct TokenUsage: Codable, Hashable, Sendable {
    public var input: Double
    public var output: Double
    public var thinking: Double?
    public var toolUse: Double?
    public var cached: Double?
    public var cacheWrite: Double?
    public var cacheWrite1h: Double?
    public var total: Double
    public var cost: Cost?
    public var estimated: [Estimated]?
    public var unknownMedia: UnknownMedia?
    public var byModality: ByModality?
    public var grounding: [TokensGrounding]?

    public init(
      input: Double,
      output: Double,
      thinking: Double? = nil,
      toolUse: Double? = nil,
      cached: Double? = nil,
      cacheWrite: Double? = nil,
      cacheWrite1h: Double? = nil,
      total: Double,
      cost: Cost? = nil,
      estimated: [Estimated]? = nil,
      unknownMedia: UnknownMedia? = nil,
      byModality: ByModality? = nil,
      grounding: [TokensGrounding]? = nil
    ) {
      self.input = input
      self.output = output
      self.thinking = thinking
      self.toolUse = toolUse
      self.cached = cached
      self.cacheWrite = cacheWrite
      self.cacheWrite1h = cacheWrite1h
      self.total = total
      self.cost = cost
      self.estimated = estimated
      self.unknownMedia = unknownMedia
      self.byModality = byModality
      self.grounding = grounding
    }
  }

  public struct TokensGrounding: Codable, Hashable, Sendable {
    public var type: String
    public var count: Double
    public var searchQueryCount: Double?

    public init(
      type: String,
      count: Double,
      searchQueryCount: Double? = nil
    ) {
      self.type = type
      self.count = count
      self.searchQueryCount = searchQueryCount
    }
  }

  public struct ToolBackground: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var readBack: String
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      readBack: String,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.readBack = readBack
      self.operationId = operationId
    }
  }

  public struct ToolCall: Codable, Hashable, Sendable {
    public var id: String
    public var type: String
    public var function: Function

    public init(
      id: String,
      type: String = "function",
      function: Function
    ) {
      self.id = id
      self.type = type
      self.function = function
    }
  }

  public struct ToolCancel: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.operationId = operationId
    }
  }

  public struct ToolComplete: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var output: JSONValue?
    public var awaiting: Bool?
    public var readBack: String?
    public var parts: [CompletePart]?
    public var modelRead: [Int]?
    public var hidden: Bool?
    public var activityPast: String?
    public var tokens: TokenUsage?
    public var loadedTools: [LoadedTool]?
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      output: JSONValue? = nil,
      awaiting: Bool? = nil,
      readBack: String? = nil,
      parts: [CompletePart]? = nil,
      modelRead: [Int]? = nil,
      hidden: Bool? = nil,
      activityPast: String? = nil,
      tokens: TokenUsage? = nil,
      loadedTools: [LoadedTool]? = nil,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.output = output
      self.awaiting = awaiting
      self.readBack = readBack
      self.parts = parts
      self.modelRead = modelRead
      self.hidden = hidden
      self.activityPast = activityPast
      self.tokens = tokens
      self.loadedTools = loadedTools
      self.operationId = operationId
    }

    private enum CodingKeys: String, CodingKey {
      case name, callId, at, output, awaiting, readBack, parts, modelRead, hidden, activityPast, tokens, loadedTools, operationId
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.at = try values.decode(Double.self, forKey: .at)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.awaiting = try values.decodeIfPresent(Bool.self, forKey: .awaiting)
      self.readBack = try values.decodeIfPresent(String.self, forKey: .readBack)
      self.parts = try values.decodeIfPresent([CompletePart].self, forKey: .parts)
      self.modelRead = try values.decodeIfPresent([Int].self, forKey: .modelRead)
      self.hidden = try values.decodeIfPresent(Bool.self, forKey: .hidden)
      self.activityPast = try values.decodeIfPresent(String.self, forKey: .activityPast)
      self.tokens = try values.decodeIfPresent(TokenUsage.self, forKey: .tokens)
      self.loadedTools = try values.decodeIfPresent([LoadedTool].self, forKey: .loadedTools)
      self.operationId = try values.decodeIfPresent(String.self, forKey: .operationId)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encode(callId, forKey: .callId)
      try values.encode(at, forKey: .at)
      try values.encodeIfPresent(output, forKey: .output)
      try values.encodeIfPresent(awaiting, forKey: .awaiting)
      try values.encodeIfPresent(readBack, forKey: .readBack)
      try values.encodeIfPresent(parts, forKey: .parts)
      try values.encodeIfPresent(modelRead, forKey: .modelRead)
      try values.encodeIfPresent(hidden, forKey: .hidden)
      try values.encodeIfPresent(activityPast, forKey: .activityPast)
      try values.encodeIfPresent(tokens, forKey: .tokens)
      try values.encodeIfPresent(loadedTools, forKey: .loadedTools)
      try values.encodeIfPresent(operationId, forKey: .operationId)
    }
  }

  public struct ToolDispatch: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var grantId: String
    public var arguments: JSONObject
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      grantId: String,
      arguments: JSONObject,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.grantId = grantId
      self.arguments = arguments
      self.operationId = operationId
    }
  }

  public struct ToolDraft: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var text: String
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      text: String,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.text = text
      self.operationId = operationId
    }
  }

  public struct ToolError: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var failure: ToolFailure
    public var readBack: String?
    public var activityPast: String?
    public var tokens: TokenUsage?
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      failure: ToolFailure,
      readBack: String? = nil,
      activityPast: String? = nil,
      tokens: TokenUsage? = nil,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.failure = failure
      self.readBack = readBack
      self.activityPast = activityPast
      self.tokens = tokens
      self.operationId = operationId
    }
  }

  public struct ToolFailure: Codable, Hashable, Sendable {
    public var code: String
    public var kind: FailureKind
    public var message: String
    public var error: String?
    public var details: JSONValue?

    public init(
      code: String,
      kind: FailureKind,
      message: String,
      error: String? = nil,
      details: JSONValue? = nil
    ) {
      self.code = code
      self.kind = kind
      self.message = message
      self.error = error
      self.details = details
    }

    private enum CodingKeys: String, CodingKey {
      case code, kind, message, error, details
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.code = try values.decode(String.self, forKey: .code)
      self.kind = try values.decode(FailureKind.self, forKey: .kind)
      self.message = try values.decode(String.self, forKey: .message)
      self.error = try values.decodeIfPresent(String.self, forKey: .error)
      self.details = values.contains(.details) ? try values.decode(JSONValue.self, forKey: .details) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(code, forKey: .code)
      try values.encode(kind, forKey: .kind)
      try values.encode(message, forKey: .message)
      try values.encodeIfPresent(error, forKey: .error)
      try values.encodeIfPresent(details, forKey: .details)
    }
  }

  /// Told apart by `kind`.
  public enum ToolGate: Codable, Hashable, Sendable {
    case approval(GateApproval)
    case auth(GateAuth)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "confirmation", "permission", "page": self = .approval(try GateApproval(from: decoder))
      case "auth": self = .auth(try GateAuth(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .approval(let value):
        try value.encode(to: encoder)
      case .auth(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("auth", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var preparedArguments: JSONObject? {
      switch self {
      case .approval(let value): value.preparedArguments
      case .auth(let value): value.preparedArguments
      case .unknown: nil
      }
    }

    public var tool: String? {
      switch self {
      case .approval(let value): value.tool
      case .auth(let value): value.tool
      case .unknown(let value): value["tool"]?.string
      }
    }

    public var permission: Permission? {
      switch self {
      case .approval(let value): value.permission
      case .auth(let value): value.permission
      case .unknown: nil
      }
    }

    public var summary: String? {
      switch self {
      case .approval(let value): value.summary
      case .auth(let value): value.summary
      case .unknown(let value): value["summary"]?.string
      }
    }

    public var request: String? {
      switch self {
      case .approval(let value): value.request
      case .auth(let value): value.request
      case .unknown(let value): value["request"]?.string
      }
    }

    public var access: Access? {
      switch self {
      case .approval(let value): value.access
      case .auth(let value): value.access
      case .unknown: nil
      }
    }
  }

  public struct ToolProgress: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var data: JSONValue?
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      data: JSONValue? = nil,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.data = data
      self.operationId = operationId
    }

    private enum CodingKeys: String, CodingKey {
      case name, callId, at, data, operationId
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.at = try values.decode(Double.self, forKey: .at)
      self.data = values.contains(.data) ? try values.decode(JSONValue.self, forKey: .data) : nil
      self.operationId = try values.decodeIfPresent(String.self, forKey: .operationId)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encode(callId, forKey: .callId)
      try values.encode(at, forKey: .at)
      try values.encodeIfPresent(data, forKey: .data)
      try values.encodeIfPresent(operationId, forKey: .operationId)
    }
  }

  public struct ToolRequest: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var arguments: JSONObject
    public var activity: String?
    public var access: Access?
    public var reasoning: [Reasoning]?
    public var stepId: String?
    public var stepCallCount: Int?
    public var renders: Renders?
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      arguments: JSONObject,
      activity: String? = nil,
      access: Access? = nil,
      reasoning: [Reasoning]? = nil,
      stepId: String? = nil,
      stepCallCount: Int? = nil,
      renders: Renders? = nil,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.arguments = arguments
      self.activity = activity
      self.access = access
      self.reasoning = reasoning
      self.stepId = stepId
      self.stepCallCount = stepCallCount
      self.renders = renders
      self.operationId = operationId
    }
  }

  public struct ToolRunning: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var edited: Edited?
    public var activity: String?
    public var access: Access?
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      edited: Edited? = nil,
      activity: String? = nil,
      access: Access? = nil,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.edited = edited
      self.activity = activity
      self.access = access
      self.operationId = operationId
    }
  }

  public struct ToolSnapshot: Codable, Hashable, Sendable {
    public var builtins: [String]
    public var gated: [String]
    public var visible: [String]
    public var executable: [String]
    public var path: String?
    public var sessionPermissions: [String]?
    public var wire: [LoadedTool]
    public var modelBackground: Bool?
    public var onDemand: [String]?

    public init(
      builtins: [String],
      gated: [String],
      visible: [String],
      executable: [String],
      path: String? = nil,
      sessionPermissions: [String]? = nil,
      wire: [LoadedTool],
      modelBackground: Bool? = nil,
      onDemand: [String]? = nil
    ) {
      self.builtins = builtins
      self.gated = gated
      self.visible = visible
      self.executable = executable
      self.path = path
      self.sessionPermissions = sessionPermissions
      self.wire = wire
      self.modelBackground = modelBackground
      self.onDemand = onDemand
    }
  }

  public struct ToolToolGate: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var gate: ToolGate
    public var readBack: String?
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      gate: ToolGate,
      readBack: String? = nil,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.gate = gate
      self.readBack = readBack
      self.operationId = operationId
    }
  }

  public struct ToolWarning: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var at: Double
    public var warning: WarningWarning
    public var operationId: String?

    public init(
      name: String,
      callId: String,
      at: Double,
      warning: WarningWarning,
      operationId: String? = nil
    ) {
      self.name = name
      self.callId = callId
      self.at = at
      self.warning = warning
      self.operationId = operationId
    }
  }

  public struct TraceRecord: Codable, Hashable, Sendable {
    public var v: Int
    public var schemaUrl: String
    public var resource: JSONObject
    public var metadata: JSONObject?
    public var spans: [TraceRecordSpan]
    public var content: [String: String]

    public init(
      v: Int = 3,
      schemaUrl: String,
      resource: JSONObject,
      metadata: JSONObject? = nil,
      spans: [TraceRecordSpan],
      content: [String: String]
    ) {
      self.v = v
      self.schemaUrl = schemaUrl
      self.resource = resource
      self.metadata = metadata
      self.spans = spans
      self.content = content
    }
  }

  public struct TraceRecordSpan: Codable, Hashable, Sendable {
    public var traceId: String
    public var spanId: String
    public var parentSpanId: String?
    public var name: String
    public var kind: SpanKind
    public var startTimeUnixNano: String
    public var endTimeUnixNano: String
    public var attributes: JSONObject
    public var events: [SpanEvent]
    public var links: [Link]
    public var status: SpanStatus

    public init(
      traceId: String,
      spanId: String,
      parentSpanId: String? = nil,
      name: String,
      kind: SpanKind,
      startTimeUnixNano: String,
      endTimeUnixNano: String,
      attributes: JSONObject,
      events: [SpanEvent],
      links: [Link],
      status: SpanStatus
    ) {
      self.traceId = traceId
      self.spanId = spanId
      self.parentSpanId = parentSpanId
      self.name = name
      self.kind = kind
      self.startTimeUnixNano = startTimeUnixNano
      self.endTimeUnixNano = endTimeUnixNano
      self.attributes = attributes
      self.events = events
      self.links = links
      self.status = status
    }
  }

  /// Told apart by `kind`.
  public enum TranscriptBlock: Codable, Hashable, Sendable {
    case userText(TranscriptBlockUserText)
    case userFile(TranscriptBlockUserFile)
    case thought(TranscriptBlockThought)
    case text(TranscriptBlockThought)
    case tool(TranscriptBlockTool)
    case toolEnd(TranscriptBlockTool)
    case clientRenderable(TranscriptBlockClientRenderable)
    case structured(TranscriptBlockStructured)
    case media(TranscriptBlockMedia)
    case grounding(TranscriptBlockGrounding)
    case citation(TranscriptBlockCitation)
    case evidence(TranscriptBlockEvidence)
    case guardrail(TranscriptBlockGuardrail)
    case lateResults(TranscriptBlockLateResults)
    case resumed(TranscriptBlockResumed)
    case error(TranscriptBlockResumed)
    case turnDone(TranscriptBlockTurnDone)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "user-text": self = .userText(try TranscriptBlockUserText(from: decoder))
      case "user-attachment", "user-voice": self = .userFile(try TranscriptBlockUserFile(from: decoder))
      case "thought": self = .thought(try TranscriptBlockThought(from: decoder))
      case "text": self = .text(try TranscriptBlockThought(from: decoder))
      case "tool": self = .tool(try TranscriptBlockTool(from: decoder))
      case "tool-end": self = .toolEnd(try TranscriptBlockTool(from: decoder))
      case "client-renderable": self = .clientRenderable(try TranscriptBlockClientRenderable(from: decoder))
      case "structured": self = .structured(try TranscriptBlockStructured(from: decoder))
      case "media": self = .media(try TranscriptBlockMedia(from: decoder))
      case "grounding": self = .grounding(try TranscriptBlockGrounding(from: decoder))
      case "citation": self = .citation(try TranscriptBlockCitation(from: decoder))
      case "evidence": self = .evidence(try TranscriptBlockEvidence(from: decoder))
      case "guardrail": self = .guardrail(try TranscriptBlockGuardrail(from: decoder))
      case "late-results": self = .lateResults(try TranscriptBlockLateResults(from: decoder))
      case "resumed": self = .resumed(try TranscriptBlockResumed(from: decoder))
      case "error": self = .error(try TranscriptBlockResumed(from: decoder))
      case "turn-done": self = .turnDone(try TranscriptBlockTurnDone(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .userText(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("user-text", forKey: .key)
        try value.encode(to: encoder)
      case .userFile(let value):
        try value.encode(to: encoder)
      case .thought(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("thought", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .tool(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool", forKey: .key)
        try value.encode(to: encoder)
      case .toolEnd(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool-end", forKey: .key)
        try value.encode(to: encoder)
      case .clientRenderable(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("client-renderable", forKey: .key)
        try value.encode(to: encoder)
      case .structured(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("structured", forKey: .key)
        try value.encode(to: encoder)
      case .media(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media", forKey: .key)
        try value.encode(to: encoder)
      case .grounding(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("grounding", forKey: .key)
        try value.encode(to: encoder)
      case .citation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("citation", forKey: .key)
        try value.encode(to: encoder)
      case .evidence(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("evidence", forKey: .key)
        try value.encode(to: encoder)
      case .guardrail(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("guardrail", forKey: .key)
        try value.encode(to: encoder)
      case .lateResults(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("late-results", forKey: .key)
        try value.encode(to: encoder)
      case .resumed(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("resumed", forKey: .key)
        try value.encode(to: encoder)
      case .error(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("error", forKey: .key)
        try value.encode(to: encoder)
      case .turnDone(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("turn-done", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var id: String? {
      switch self {
      case .userText(let value): value.id
      case .userFile(let value): value.id
      case .thought(let value): value.id
      case .text(let value): value.id
      case .tool(let value): value.id
      case .toolEnd(let value): value.id
      case .clientRenderable(let value): value.id
      case .structured(let value): value.id
      case .media(let value): value.id
      case .grounding(let value): value.id
      case .citation(let value): value.id
      case .evidence(let value): value.id
      case .guardrail(let value): value.id
      case .lateResults(let value): value.id
      case .resumed(let value): value.id
      case .error(let value): value.id
      case .turnDone(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }

    public var host: JSONObject? {
      switch self {
      case .userText(let value): value.host
      case .userFile(let value): value.host
      case .thought(let value): value.host
      case .text(let value): value.host
      case .tool(let value): value.host
      case .toolEnd(let value): value.host
      case .clientRenderable(let value): value.host
      case .structured(let value): value.host
      case .media(let value): value.host
      case .grounding(let value): value.host
      case .citation(let value): value.host
      case .evidence(let value): value.host
      case .guardrail(let value): value.host
      case .lateResults(let value): value.host
      case .resumed(let value): value.host
      case .error(let value): value.host
      case .turnDone(let value): value.host
      case .unknown: nil
      }
    }
  }

  public struct TranscriptBlockCitation: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var sources: [Source]
    public var callId: String?

    public init(
      id: String,
      host: JSONObject? = nil,
      sources: [Source],
      callId: String? = nil
    ) {
      self.id = id
      self.host = host
      self.sources = sources
      self.callId = callId
    }
  }

  public struct TranscriptBlockClientRenderable: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var name: String
    public var callId: String
    public var content: JSONObject?
    public var draft: [String: String]?

    public init(
      id: String,
      host: JSONObject? = nil,
      name: String,
      callId: String,
      content: JSONObject? = nil,
      draft: [String: String]? = nil
    ) {
      self.id = id
      self.host = host
      self.name = name
      self.callId = callId
      self.content = content
      self.draft = draft
    }
  }

  public struct TranscriptBlockEvidence: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var evidence: Evidence

    public init(
      id: String,
      host: JSONObject? = nil,
      evidence: Evidence
    ) {
      self.id = id
      self.host = host
      self.evidence = evidence
    }
  }

  public struct TranscriptBlockGrounding: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var grounding: Grounding

    public init(
      id: String,
      host: JSONObject? = nil,
      grounding: Grounding
    ) {
      self.id = id
      self.host = host
      self.grounding = grounding
    }
  }

  public struct TranscriptBlockGuardrail: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var guardrail: GuardrailEvent

    public init(
      id: String,
      host: JSONObject? = nil,
      guardrail: GuardrailEvent
    ) {
      self.id = id
      self.host = host
      self.guardrail = guardrail
    }
  }

  public struct TranscriptBlockLateResults: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var text: String
    public var operationIds: [String]
    public var inReply: Bool

    public init(
      id: String,
      host: JSONObject? = nil,
      text: String,
      operationIds: [String],
      inReply: Bool
    ) {
      self.id = id
      self.host = host
      self.text = text
      self.operationIds = operationIds
      self.inReply = inReply
    }
  }

  public struct TranscriptBlockMedia: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var mimeType: String
    public var data: String?
    public var uri: String?
    public var type: UserFileType?
    public var fromTool: Bool?
    public var sent: Bool?
    public var description: String?
    public var metadata: JSONObject?

    public init(
      id: String,
      host: JSONObject? = nil,
      mimeType: String,
      data: String? = nil,
      uri: String? = nil,
      type: UserFileType? = nil,
      fromTool: Bool? = nil,
      sent: Bool? = nil,
      description: String? = nil,
      metadata: JSONObject? = nil
    ) {
      self.id = id
      self.host = host
      self.mimeType = mimeType
      self.data = data
      self.uri = uri
      self.type = type
      self.fromTool = fromTool
      self.sent = sent
      self.description = description
      self.metadata = metadata
    }
  }

  public struct TranscriptBlockResumed: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var message: String

    public init(
      id: String,
      host: JSONObject? = nil,
      message: String
    ) {
      self.id = id
      self.host = host
      self.message = message
    }
  }

  public struct TranscriptBlockStructured: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var value: JSONValue?
    public var draft: String?

    public init(
      id: String,
      host: JSONObject? = nil,
      value: JSONValue? = nil,
      draft: String? = nil
    ) {
      self.id = id
      self.host = host
      self.value = value
      self.draft = draft
    }

    private enum CodingKeys: String, CodingKey {
      case id, host, value, draft
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = try values.decodeIfPresent(JSONObject.self, forKey: .host)
      self.value = values.contains(.value) ? try values.decode(JSONValue.self, forKey: .value) : nil
      self.draft = try values.decodeIfPresent(String.self, forKey: .draft)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
      try values.encodeIfPresent(value, forKey: .value)
      try values.encodeIfPresent(draft, forKey: .draft)
    }
  }

  public struct TranscriptBlockThought: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var text: String

    public init(
      id: String,
      host: JSONObject? = nil,
      text: String
    ) {
      self.id = id
      self.host = host
      self.text = text
    }
  }

  public struct TranscriptBlockTool: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var tool: TranscriptBlockToolTool

    public init(
      id: String,
      host: JSONObject? = nil,
      tool: TranscriptBlockToolTool
    ) {
      self.id = id
      self.host = host
      self.tool = tool
    }
  }

  public struct TranscriptBlockToolTool: Codable, Hashable, Sendable {
    public var operationId: String?
    public var name: String
    public var callId: String
    public var arguments: JSONObject
    public var draft: String?
    public var reasoning: [Reasoning]?
    public var stepId: String?
    public var renders: Renders?
    public var edited: Edited?
    public var activity: String?
    public var activityPast: String?
    public var access: Access?
    public var outputDraft: String?
    public var state: State?
    public var startedAt: Double?
    public var endedAt: Double?
    public var detached: Detached?
    public var steps: [TranscriptBlockToolTool]?
    public var signedIn: SignedIn?

    public init(
      operationId: String? = nil,
      name: String,
      callId: String,
      arguments: JSONObject,
      draft: String? = nil,
      reasoning: [Reasoning]? = nil,
      stepId: String? = nil,
      renders: Renders? = nil,
      edited: Edited? = nil,
      activity: String? = nil,
      activityPast: String? = nil,
      access: Access? = nil,
      outputDraft: String? = nil,
      state: State? = nil,
      startedAt: Double? = nil,
      endedAt: Double? = nil,
      detached: Detached? = nil,
      steps: [TranscriptBlockToolTool]? = nil,
      signedIn: SignedIn? = nil
    ) {
      self.operationId = operationId
      self.name = name
      self.callId = callId
      self.arguments = arguments
      self.draft = draft
      self.reasoning = reasoning
      self.stepId = stepId
      self.renders = renders
      self.edited = edited
      self.activity = activity
      self.activityPast = activityPast
      self.access = access
      self.outputDraft = outputDraft
      self.state = state
      self.startedAt = startedAt
      self.endedAt = endedAt
      self.detached = detached
      self.steps = steps
      self.signedIn = signedIn
    }
  }

  public struct TranscriptBlockTurnDone: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var stop: Stop?
    public var tokens: TokenUsage?
    public var interactionId: String?
    public var compaction: Bool?
    public var workedMs: Double?
    public var endedAt: Double?

    public init(
      id: String,
      host: JSONObject? = nil,
      stop: Stop? = nil,
      tokens: TokenUsage? = nil,
      interactionId: String? = nil,
      compaction: Bool? = nil,
      workedMs: Double? = nil,
      endedAt: Double? = nil
    ) {
      self.id = id
      self.host = host
      self.stop = stop
      self.tokens = tokens
      self.interactionId = interactionId
      self.compaction = compaction
      self.workedMs = workedMs
      self.endedAt = endedAt
    }
  }

  public struct TranscriptBlockUserFile: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var messageId: String?
    public var kind: UserFileKind
    public var name: String
    public var mimeType: String
    public var sizeBytes: Double
    public var data: String?
    public var uri: String?
    public var type: UserFileType?
    public var metadata: JSONObject?

    public init(
      id: String,
      host: JSONObject? = nil,
      messageId: String? = nil,
      kind: UserFileKind,
      name: String,
      mimeType: String,
      sizeBytes: Double,
      data: String? = nil,
      uri: String? = nil,
      type: UserFileType? = nil,
      metadata: JSONObject? = nil
    ) {
      self.id = id
      self.host = host
      self.messageId = messageId
      self.kind = kind
      self.name = name
      self.mimeType = mimeType
      self.sizeBytes = sizeBytes
      self.data = data
      self.uri = uri
      self.type = type
      self.metadata = metadata
    }
  }

  public struct TranscriptBlockUserText: Codable, Hashable, Sendable {
    public var id: String
    public var host: JSONObject?
    public var messageId: String?
    public var text: String
    public var parts: [UserPart]?
    public var answers: AskResponse?

    public init(
      id: String,
      host: JSONObject? = nil,
      messageId: String? = nil,
      text: String,
      parts: [UserPart]? = nil,
      answers: AskResponse? = nil
    ) {
      self.id = id
      self.host = host
      self.messageId = messageId
      self.text = text
      self.parts = parts
      self.answers = answers
    }
  }

  public struct Transcription: Codable, Hashable, Sendable {
    public var input: Bool?
    public var output: Bool?

    public init(
      input: Bool? = nil,
      output: Bool? = nil
    ) {
      self.input = input
      self.output = output
    }
  }

  public struct TranscriptionIdentity: Codable, Hashable, Sendable {
    public var handle: String

    public init(
      handle: String
    ) {
      self.handle = handle
    }
  }

  public enum TranscriptionKind: RawRepresentable, Codable, Hashable, Sendable {
    case inputTranscription
    case outputTranscription
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "input_transcription": self = .inputTranscription
      case "output_transcription": self = .outputTranscription
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .inputTranscription: "input_transcription"
      case .outputTranscription: "output_transcription"
      case .unknown(let value): value
      }
    }
  }

  public enum Trust: RawRepresentable, Codable, Hashable, Sendable {
    case trusted
    case assembled
    case untrusted
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "trusted": self = .trusted
      case "assembled": self = .assembled
      case "untrusted": self = .untrusted
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .trusted: "trusted"
      case .assembled: "assembled"
      case .untrusted: "untrusted"
      case .unknown(let value): value
      }
    }
  }

  public struct TurnRequest: Codable, Hashable, Sendable {
    public var input: TurnRequestInput
    public var conversation: String?
    public var model: String?
    public var effort: String?
    public var stated: Stated?
    public var turnId: String?
    public var id: String?
    public var abandon: [Abandon]?
    public var replay: TurnRequestReplay?
    public var transcript: [TranscriptBlock]?

    public init(
      input: TurnRequestInput,
      conversation: String? = nil,
      model: String? = nil,
      effort: String? = nil,
      stated: Stated? = nil,
      turnId: String? = nil,
      id: String? = nil,
      abandon: [Abandon]? = nil,
      replay: TurnRequestReplay? = nil,
      transcript: [TranscriptBlock]? = nil
    ) {
      self.input = input
      self.conversation = conversation
      self.model = model
      self.effort = effort
      self.stated = stated
      self.turnId = turnId
      self.id = id
      self.abandon = abandon
      self.replay = replay
      self.transcript = transcript
    }
  }

  public struct TurnRequestInput: Codable, Hashable, Sendable {
    public var options: [String: String]?
    public var context: JSONValue?
    public var text: String?
    public var parts: [UserPart]?
    public var answers: AskResponse?
    public var attachments: [Attachment]?
    public var voice: [Attachment]?

    public init(
      options: [String: String]? = nil,
      context: JSONValue? = nil,
      text: String? = nil,
      parts: [UserPart]? = nil,
      answers: AskResponse? = nil,
      attachments: [Attachment]? = nil,
      voice: [Attachment]? = nil
    ) {
      self.options = options
      self.context = context
      self.text = text
      self.parts = parts
      self.answers = answers
      self.attachments = attachments
      self.voice = voice
    }

    private enum CodingKeys: String, CodingKey {
      case options, context, text, parts, answers, attachments, voice
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.options = try values.decodeIfPresent([String: String].self, forKey: .options)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
      self.text = try values.decodeIfPresent(String.self, forKey: .text)
      self.parts = try values.decodeIfPresent([UserPart].self, forKey: .parts)
      self.answers = try values.decodeIfPresent(AskResponse.self, forKey: .answers)
      self.attachments = try values.decodeIfPresent([Attachment].self, forKey: .attachments)
      self.voice = try values.decodeIfPresent([Attachment].self, forKey: .voice)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
      try values.encodeIfPresent(text, forKey: .text)
      try values.encodeIfPresent(parts, forKey: .parts)
      try values.encodeIfPresent(answers, forKey: .answers)
      try values.encodeIfPresent(attachments, forKey: .attachments)
      try values.encodeIfPresent(voice, forKey: .voice)
    }
  }

  public struct TurnRequestReplay: Codable, Hashable, Sendable {
    public var sessionPermissions: [String]?

    public init(
      sessionPermissions: [String]? = nil
    ) {
      self.sessionPermissions = sessionPermissions
    }
  }

  public struct UngivenImages: Codable, Hashable, Sendable {
    public var hosts: [String]
    public var fromTools: Bool

    public init(
      hosts: [String],
      fromTools: Bool
    ) {
      self.hosts = hosts
      self.fromTools = fromTools
    }
  }

  public struct UnknownMedia: Codable, Hashable, Sendable {
    public var input: Double?
    public var output: Double?

    public init(
      input: Double? = nil,
      output: Double? = nil
    ) {
      self.input = input
      self.output = output
    }
  }

  public enum User: RawRepresentable, Codable, Hashable, Sendable {
    case ignore
    case flag
    case redact
    case block
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "ignore": self = .ignore
      case "flag": self = .flag
      case "redact": self = .redact
      case "block": self = .block
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .ignore: "ignore"
      case .flag: "flag"
      case .redact: "redact"
      case .block: "block"
      case .unknown(let value): value
      }
    }
  }

  public enum UserFileKind: RawRepresentable, Codable, Hashable, Sendable {
    case userAttachment
    case userVoice
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "user-attachment": self = .userAttachment
      case "user-voice": self = .userVoice
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .userAttachment: "user-attachment"
      case .userVoice: "user-voice"
      case .unknown(let value): value
      }
    }
  }

  public enum UserFileType: RawRepresentable, Codable, Hashable, Sendable {
    case image
    case audio
    case video
    case document
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "image": self = .image
      case "audio": self = .audio
      case "video": self = .video
      case "document": self = .document
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .image: "image"
      case .audio: "audio"
      case .video: "video"
      case .document: "document"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `type`.
  public enum UserPart: Codable, Hashable, Sendable {
    case text(UserTextPartText)
    case ref(PartRef)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try UserTextPartText(from: decoder))
      case "ref": self = .ref(try PartRef(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .ref(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ref", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct UserTextPartText: Codable, Hashable, Sendable {
    public var text: String

    public init(
      text: String
    ) {
      self.text = text
    }
  }

  public struct Vad: Codable, Hashable, Sendable {
    public var activityHandling: ActivityHandling?
    public var startSensitivity: StartSensitivity?
    public var endSensitivity: EndSensitivity?
    public var prefixPaddingMs: Double?
    public var silenceDurationMs: Double?

    public init(
      activityHandling: ActivityHandling? = nil,
      startSensitivity: StartSensitivity? = nil,
      endSensitivity: EndSensitivity? = nil,
      prefixPaddingMs: Double? = nil,
      silenceDurationMs: Double? = nil
    ) {
      self.activityHandling = activityHandling
      self.startSensitivity = startSensitivity
      self.endSensitivity = endSensitivity
      self.prefixPaddingMs = prefixPaddingMs
      self.silenceDurationMs = silenceDurationMs
    }
  }

  public struct Voice: Codable, Hashable, Sendable {
    public var accept: [String]

    public init(
      accept: [String]
    ) {
      self.accept = accept
    }
  }

  public struct Waiting: Codable, Hashable, Sendable {
    public var id: String
    public var blocks: [TranscriptBlock]

    public init(
      id: String,
      blocks: [TranscriptBlock]
    ) {
      self.id = id
      self.blocks = blocks
    }
  }

  public struct WakeRequest: Codable, Hashable, Sendable {
    public var conversation: String
    public var input: WakeRequestInput?
    public var model: String?
    public var effort: String?
    public var turnId: String?

    public init(
      conversation: String,
      input: WakeRequestInput? = nil,
      model: String? = nil,
      effort: String? = nil,
      turnId: String? = nil
    ) {
      self.conversation = conversation
      self.input = input
      self.model = model
      self.effort = effort
      self.turnId = turnId
    }
  }

  public struct WakeRequestInput: Codable, Hashable, Sendable {
    public var options: [String: String]?
    public var context: JSONValue?

    public init(
      options: [String: String]? = nil,
      context: JSONValue? = nil
    ) {
      self.options = options
      self.context = context
    }

    private enum CodingKeys: String, CodingKey {
      case options, context
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.options = try values.decodeIfPresent([String: String].self, forKey: .options)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
    }
  }

  public enum WarningReason: RawRepresentable, Codable, Hashable, Sendable {
    case providerChanged
    case modelChanged
    case connectionChanged
    case keyChanged
    case historyChanged
    case promptChanged
    case versionChanged
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "provider_changed": self = .providerChanged
      case "model_changed": self = .modelChanged
      case "connection_changed": self = .connectionChanged
      case "key_changed": self = .keyChanged
      case "history_changed": self = .historyChanged
      case "prompt_changed": self = .promptChanged
      case "version_changed": self = .versionChanged
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .providerChanged: "provider_changed"
      case .modelChanged: "model_changed"
      case .connectionChanged: "connection_changed"
      case .keyChanged: "key_changed"
      case .historyChanged: "history_changed"
      case .promptChanged: "prompt_changed"
      case .versionChanged: "version_changed"
      case .unknown(let value): value
      }
    }
  }

  public enum WarningSeverity: RawRepresentable, Codable, Hashable, Sendable {
    case info
    case warning
    case error
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "info": self = .info
      case "warning": self = .warning
      case "error": self = .error
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .info: "info"
      case .warning: "warning"
      case .error: "error"
      case .unknown(let value): value
      }
    }
  }

  public struct WarningWarning: Codable, Hashable, Sendable {
    public var code: String
    public var message: String
    public var severity: WarningSeverity?

    public init(
      code: String,
      message: String,
      severity: WarningSeverity? = nil
    ) {
      self.code = code
      self.message = message
      self.severity = severity
    }
  }

  public enum WriteTo: Codable, Hashable, Sendable {
    case bool(Bool)
    case text(String)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(Bool.self) { self = .bool(read); return }
      if let read = try? value.decode(String.self) { self = .text(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .bool(let read): try value.encode(read)
      case .text(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public enum Writer: RawRepresentable, Codable, Hashable, Sendable {
    case compactor
    case provider
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "compactor": self = .compactor
      case "provider": self = .provider
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .compactor: "compactor"
      case .provider: "provider"
      case .unknown(let value): value
      }
    }
  }
}
