// Written by `deno task swift-client` from the types of the client core. Do not edit it.

import Foundation
import Observation
import TheoremWire

/// The state of the client core, and the functions that read it.
public enum Client {}

extension Client {
  public typealias DecisionImage = DecisionAsset

  public enum ActionText: RawRepresentable, Codable, Hashable, Sendable {
    case auth
    case page
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "auth": self = .auth
      case "page": self = .page
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .auth: "auth"
      case .page: "page"
      case .unknown(let value): value
      }
    }
  }

  public struct AddedWords: Codable, Hashable, Sendable {
    public var index: Int
    public var from: String?

    public init(
      index: Int,
      from: String? = nil
    ) {
      self.index = index
      self.from = from
    }
  }

  public struct AllocationQuestion: Codable, Hashable, Sendable {
    public var options: [LiveLineRefNamed]
    public var total: Double
    public var step: Int

    public init(
      options: [LiveLineRefNamed],
      total: Double,
      step: Int
    ) {
      self.options = options
      self.total = total
      self.step = step
    }
  }

  /// Told apart by `phase`.
  public enum AnotherDeviceCaptureView: Codable, Hashable, Sendable {
    case starting
    case showing(AnotherDeviceCaptureViewShowing)
    case asking(AnotherDeviceSessionAsking)
    case connected(AnotherDeviceCaptureViewConnected)
    case ended(AnotherDeviceCaptureViewEnded)
    case refused(AnotherDeviceCaptureViewRefused)
    case failed
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "phase" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "starting": self = .starting
      case "showing": self = .showing(try AnotherDeviceCaptureViewShowing(from: decoder))
      case "asking": self = .asking(try AnotherDeviceSessionAsking(from: decoder))
      case "connected": self = .connected(try AnotherDeviceCaptureViewConnected(from: decoder))
      case "ended": self = .ended(try AnotherDeviceCaptureViewEnded(from: decoder))
      case "refused": self = .refused(try AnotherDeviceCaptureViewRefused(from: decoder))
      case "failed": self = .failed
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .starting:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("starting", forKey: .key)
      case .showing(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("showing", forKey: .key)
        try value.encode(to: encoder)
      case .asking(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("asking", forKey: .key)
        try value.encode(to: encoder)
      case .connected(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("connected", forKey: .key)
        try value.encode(to: encoder)
      case .ended(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ended", forKey: .key)
        try value.encode(to: encoder)
      case .refused(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("refused", forKey: .key)
        try value.encode(to: encoder)
      case .failed:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("failed", forKey: .key)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct AnotherDeviceCaptureViewConnected: Codable, Hashable, Sendable {
    public var device: String
    public var received: Double

    public init(
      device: String,
      received: Double
    ) {
      self.device = device
      self.received = received
    }
  }

  public struct AnotherDeviceCaptureViewEnded: Codable, Hashable, Sendable {
    public var reason: AnotherDeviceEndReason
    public var received: Double

    public init(
      reason: AnotherDeviceEndReason,
      received: Double
    ) {
      self.reason = reason
      self.received = received
    }
  }

  public struct AnotherDeviceCaptureViewRefused: Codable, Hashable, Sendable {
    public var retryAt: Double

    public init(
      retryAt: Double
    ) {
      self.retryAt = retryAt
    }
  }

  public struct AnotherDeviceCaptureViewShowing: Codable, Hashable, Sendable {
    public var address: String
    public var expiresAt: Double

    public init(
      address: String,
      expiresAt: Double
    ) {
      self.address = address
      self.expiresAt = expiresAt
    }
  }

  public enum AnotherDeviceEndReason: RawRepresentable, Codable, Hashable, Sendable {
    case declined
    case idle
    case expired
    case replaced
    case timeUp
    case endedThere
    case closed
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "declined": self = .declined
      case "idle": self = .idle
      case "expired": self = .expired
      case "replaced": self = .replaced
      case "time_up": self = .timeUp
      case "ended_there": self = .endedThere
      case "closed": self = .closed
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .declined: "declined"
      case .idle: "idle"
      case .expired: "expired"
      case .replaced: "replaced"
      case .timeUp: "time_up"
      case .endedThere: "ended_there"
      case .closed: "closed"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `state`.
  public enum AnotherDeviceSession: Codable, Hashable, Sendable {
    case waiting
    case asking(AnotherDeviceSessionAsking)
    case connected(AnotherDeviceSessionConnected)
    case ended(AnotherDeviceSessionEnded)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "state" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "waiting": self = .waiting
      case "asking": self = .asking(try AnotherDeviceSessionAsking(from: decoder))
      case "connected": self = .connected(try AnotherDeviceSessionConnected(from: decoder))
      case "ended": self = .ended(try AnotherDeviceSessionEnded(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .waiting:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("waiting", forKey: .key)
      case .asking(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("asking", forKey: .key)
        try value.encode(to: encoder)
      case .connected(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("connected", forKey: .key)
        try value.encode(to: encoder)
      case .ended(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ended", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct AnotherDeviceSessionAsking: Codable, Hashable, Sendable {
    public var device: String

    public init(
      device: String
    ) {
      self.device = device
    }
  }

  public struct AnotherDeviceSessionConnected: Codable, Hashable, Sendable {
    public var device: String
    public var shots: [String]

    public init(
      device: String,
      shots: [String]
    ) {
      self.device = device
      self.shots = shots
    }
  }

  public struct AnotherDeviceSessionEnded: Codable, Hashable, Sendable {
    public var reason: AnotherDeviceEndReason
    public var shots: [String]

    public init(
      reason: AnotherDeviceEndReason,
      shots: [String]
    ) {
      self.reason = reason
      self.shots = shots
    }
  }

  public struct AnotherDeviceSessionStart: Codable, Hashable, Sendable {
    public var id: String
    public var address: String
    public var expiresAt: Double

    public init(
      id: String,
      address: String,
      expiresAt: Double
    ) {
      self.id = id
      self.address = address
      self.expiresAt = expiresAt
    }
  }

  public struct AnotherDeviceStartRefused: Codable, Hashable, Sendable {
    public var refused: String
    public var retryAt: Double

    public init(
      refused: String = "too_many_codes",
      retryAt: Double
    ) {
      self.refused = refused
      self.retryAt = retryAt
    }
  }

  public struct AnotherDeviceStatusWords: Codable, Hashable, Sendable {
    public var line: String
    public var under: String?

    public init(
      line: String,
      under: String? = nil
    ) {
      self.line = line
      self.under = under
    }
  }

  public enum Answering: RawRepresentable, Codable, Hashable, Sendable {
    case auth
    case deny
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "auth": self = .auth
      case "deny": self = .deny
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .auth: "auth"
      case .deny: "deny"
      case .unknown(let value): value
      }
    }
  }

  public struct AnsweringGate: Codable, Hashable, Sendable {
    public var callId: String
    public var operationId: String
    public var action: AnsweringGateAction

    public init(
      callId: String,
      operationId: String,
      action: AnsweringGateAction
    ) {
      self.callId = callId
      self.operationId = operationId
      self.action = action
    }
  }

  public enum AnsweringGateAction: RawRepresentable, Codable, Hashable, Sendable {
    case auth
    case allow
    case deny
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "auth": self = .auth
      case "allow": self = .allow
      case "deny": self = .deny
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .auth: "auth"
      case .allow: "allow"
      case .deny: "deny"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `status`.
  public enum Answers: Codable, Hashable, Sendable {
    case answered(AnswersAnswered)
    case skipped(Wire.AnswersSkipped)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "status" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "answered": self = .answered(try AnswersAnswered(from: decoder))
      case "skipped": self = .skipped(try Wire.AnswersSkipped(from: decoder))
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

  public struct AnswersAnswered: Codable, Hashable, Sendable {
    public var callId: String
    public var answers: [AskAnswer]

    public init(
      callId: String,
      answers: [AskAnswer]
    ) {
      self.callId = callId
      self.answers = answers
    }
  }

  public struct AnswersOf: Codable, Hashable, Sendable {
    public var response: Wire.AskResponse
    public var files: [SentFile]

    public init(
      response: Wire.AskResponse,
      files: [SentFile]
    ) {
      self.response = response
      self.files = files
    }
  }

  public struct ApplyLiveTranscriptOptions: Codable, Hashable, Sendable {
    public var forceNew: Bool?

    public init(
      forceNew: Bool? = nil
    ) {
      self.forceNew = forceNew
    }
  }

  public struct ApprovalRow: Codable, Hashable, Sendable {
    public var key: String
    public var block: ToolBlock
    public var gate: Wire.ToolGate
    public var decided: ToolDecisionAction?

    public init(
      key: String,
      block: ToolBlock,
      gate: Wire.ToolGate,
      decided: ToolDecisionAction?
    ) {
      self.key = key
      self.block = block
      self.gate = gate
      self.decided = decided
    }

    private enum CodingKeys: String, CodingKey {
      case key, block, gate, decided
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.key = try values.decode(String.self, forKey: .key)
      self.block = try values.decode(ToolBlock.self, forKey: .block)
      self.gate = try values.decode(Wire.ToolGate.self, forKey: .gate)
      self.decided = try values.decode(ToolDecisionAction?.self, forKey: .decided)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(key, forKey: .key)
      try values.encode(block, forKey: .block)
      try values.encode(gate, forKey: .gate)
      try values.encode(decided, forKey: .decided)
    }
  }

  /// Told apart by `kind`.
  public enum AskAnswer: Codable, Hashable, Sendable {
    case number(Wire.AnswerNumber)
    case textarea(Wire.AnswerTextarea)
    case select(Wire.AnswerSelect)
    case scale(Wire.AnswerNumber)
    case date(Wire.AnswerDate)
    case ranking(Wire.AnswerSelect)
    case allocation(Wire.AnswerAllocation)
    case constraintList(Wire.AnswerConstraintList)
    case mediaUpload(Wire.AnswerMediaUpload)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "number": self = .number(try Wire.AnswerNumber(from: decoder))
      case "textarea": self = .textarea(try Wire.AnswerTextarea(from: decoder))
      case "select": self = .select(try Wire.AnswerSelect(from: decoder))
      case "scale": self = .scale(try Wire.AnswerNumber(from: decoder))
      case "date": self = .date(try Wire.AnswerDate(from: decoder))
      case "ranking": self = .ranking(try Wire.AnswerSelect(from: decoder))
      case "allocation": self = .allocation(try Wire.AnswerAllocation(from: decoder))
      case "constraint_list": self = .constraintList(try Wire.AnswerConstraintList(from: decoder))
      case "media_upload": self = .mediaUpload(try Wire.AnswerMediaUpload(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .number(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("number", forKey: .key)
        try value.encode(to: encoder)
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
      case .number(let value): value.questionId
      case .textarea(let value): value.questionId
      case .select(let value): value.questionId
      case .scale(let value): value.questionId
      case .date(let value): value.questionId
      case .ranking(let value): value.questionId
      case .allocation(let value): value.questionId
      case .constraintList(let value): value.questionId
      case .mediaUpload(let value): value.questionId
      case .unknown(let value): value["questionId"]?.string
      }
    }
  }

  public struct AskAnsweredQuestion: Codable, Hashable, Sendable {
    public var question: AskQuestion
    public var answer: AskAnswer

    public init(
      question: AskQuestion,
      answer: AskAnswer
    ) {
      self.question = question
      self.answer = answer
    }
  }

  public struct AskAsked: Codable, Hashable, Sendable {
    public var callId: String
    public var card: AskCard
    public var allows: Wire.Allows

    public init(
      callId: String,
      card: AskCard,
      allows: Wire.Allows
    ) {
      self.callId = callId
      self.card = card
      self.allows = allows
    }
  }

  public struct AskCallRowAsked: Codable, Hashable, Sendable {
    public var tool: ToolCall
    public var title: String
    public var isWaiting: Bool

    public init(
      tool: ToolCall,
      title: String,
      isWaiting: Bool
    ) {
      self.tool = tool
      self.title = title
      self.isWaiting = isWaiting
    }
  }

  public struct AskCard: Codable, Hashable, Sendable {
    public var title: String
    public var prompt: String?
    public var submitLabel: String?
    public var questions: [AskQuestion]

    public init(
      title: String,
      prompt: String? = nil,
      submitLabel: String? = nil,
      questions: [AskQuestion]
    ) {
      self.title = title
      self.prompt = prompt
      self.submitLabel = submitLabel
      self.questions = questions
    }
  }

  public struct AskCardPress: Codable, Hashable, Sendable {
    public var draft: AskDraft
    public var invalid: [String]
    public var send: AskSend?

    public init(
      draft: AskDraft,
      invalid: [String],
      send: AskSend?
    ) {
      self.draft = draft
      self.invalid = invalid
      self.send = send
    }

    private enum CodingKeys: String, CodingKey {
      case draft, invalid, send
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.draft = try values.decode(AskDraft.self, forKey: .draft)
      self.invalid = try values.decode([String].self, forKey: .invalid)
      self.send = try values.decode(AskSend?.self, forKey: .send)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(draft, forKey: .draft)
      try values.encode(invalid, forKey: .invalid)
      try values.encode(send, forKey: .send)
    }
  }

  public struct AskCardStand: Codable, Hashable, Sendable {
    public var draft: AskDraft
    public var invalid: [String]

    public init(
      draft: AskDraft,
      invalid: [String]
    ) {
      self.draft = draft
      self.invalid = invalid
    }
  }

  public enum AskDelivery: RawRepresentable, Codable, Hashable, Sendable {
    case sending
    case notSent
    case sent
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "sending": self = .sending
      case "not_sent": self = .notSent
      case "sent": self = .sent
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .sending: "sending"
      case .notSent: "not_sent"
      case .sent: "sent"
      case .unknown(let value): value
      }
    }
  }

  public struct AskDraft: Codable, Hashable, Sendable {
    public var step: Int
    public var answers: [String: AskAnswer]
    public var files: [ClientFile]

    public init(
      step: Int,
      answers: [String: AskAnswer],
      files: [ClientFile]
    ) {
      self.step = step
      self.answers = answers
      self.files = files
    }
  }

  public enum AskDraftAction: RawRepresentable, Codable, Hashable, Sendable {
    case agentDecides
    case next
    case submit
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "agent_decides": self = .agentDecides
      case "next": self = .next
      case "submit": self = .submit
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .agentDecides: "agent_decides"
      case .next: "next"
      case .submit: "submit"
      case .unknown(let value): value
      }
    }
  }

  public struct AskDraftUploadQuestion: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var description: String?
    public var kind: String
    public var min: Double
    public var max: Double
    public var slots: [Wire.SelectOption]?

    public init(
      id: String,
      label: String,
      description: String? = nil,
      kind: String = "media_upload",
      min: Double,
      max: Double,
      slots: [Wire.SelectOption]? = nil
    ) {
      self.id = id
      self.label = label
      self.description = description
      self.kind = kind
      self.min = min
      self.max = max
      self.slots = slots
    }
  }

  public struct AskIssue: Codable, Hashable, Sendable {
    public var code: Code
    public var questionId: String?

    public init(
      code: Code,
      questionId: String? = nil
    ) {
      self.code = code
      self.questionId = questionId
    }
  }

  public enum AskMarkPressTo: RawRepresentable, Codable, Hashable, Sendable {
    case hard
    case soft
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "hard": self = .hard
      case "soft": self = .soft
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .hard: "hard"
      case .soft: "soft"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `kind`.
  public enum AskQuestion: Codable, Hashable, Sendable {
    case textarea(Wire.QuestionTextarea)
    case scale(Wire.QuestionScale)
    case number(Wire.QuestionNumber)
    case date(Wire.QuestionDate)
    case select(Wire.QuestionSelect)
    case ranking(Wire.QuestionRanking)
    case allocation(Wire.QuestionAllocation)
    case constraintList(Wire.QuestionRanking)
    case mediaUpload(Wire.QuestionMediaUpload)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "textarea": self = .textarea(try Wire.QuestionTextarea(from: decoder))
      case "scale": self = .scale(try Wire.QuestionScale(from: decoder))
      case "number": self = .number(try Wire.QuestionNumber(from: decoder))
      case "date": self = .date(try Wire.QuestionDate(from: decoder))
      case "select": self = .select(try Wire.QuestionSelect(from: decoder))
      case "ranking": self = .ranking(try Wire.QuestionRanking(from: decoder))
      case "allocation": self = .allocation(try Wire.QuestionAllocation(from: decoder))
      case "constraint_list": self = .constraintList(try Wire.QuestionRanking(from: decoder))
      case "media_upload": self = .mediaUpload(try Wire.QuestionMediaUpload(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .textarea(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("textarea", forKey: .key)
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
      case .select(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("select", forKey: .key)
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
      case .scale(let value): value.id
      case .number(let value): value.id
      case .date(let value): value.id
      case .select(let value): value.id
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
      case .scale(let value): value.label
      case .number(let value): value.label
      case .date(let value): value.label
      case .select(let value): value.label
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
      case .scale(let value): value.description
      case .number(let value): value.description
      case .date(let value): value.description
      case .select(let value): value.description
      case .ranking(let value): value.description
      case .allocation(let value): value.description
      case .constraintList(let value): value.description
      case .mediaUpload(let value): value.description
      case .unknown(let value): value["description"]?.string
      }
    }
  }

  public struct AskSelectPressQuestion: Codable, Hashable, Sendable {
    public var options: [LiveLineRefNamed]
    public var multiple: Bool?

    public init(
      options: [LiveLineRefNamed],
      multiple: Bool? = nil
    ) {
      self.options = options
      self.multiple = multiple
    }
  }

  public struct AskSend: Codable, Hashable, Sendable {
    public var response: Wire.AskResponse
    public var files: [ClientFile]

    public init(
      response: Wire.AskResponse,
      files: [ClientFile]
    ) {
      self.response = response
      self.files = files
    }
  }

  public struct AskSent: Codable, Hashable, Sendable {
    public var response: Wire.AskResponse
    public var files: [SentFile]
    public var delivery: AskDelivery
    public var messageId: String?
    public var reason: String?
    public var stopped: String?

    public init(
      response: Wire.AskResponse,
      files: [SentFile],
      delivery: AskDelivery,
      messageId: String? = nil,
      reason: String? = nil,
      stopped: String? = nil
    ) {
      self.response = response
      self.files = files
      self.delivery = delivery
      self.messageId = messageId
      self.reason = reason
      self.stopped = stopped
    }
  }

  public struct AskShare: Codable, Hashable, Sendable {
    public var id: String
    public var amount: Double
    public var filled: Double
    public var less: AskStep
    public var more: AskStep

    public init(
      id: String,
      amount: Double,
      filled: Double,
      less: AskStep,
      more: AskStep
    ) {
      self.id = id
      self.amount = amount
      self.filled = filled
      self.less = less
      self.more = more
    }
  }

  public struct AskShares: Codable, Hashable, Sendable {
    public var placed: Double
    public var left: Double
    public var boxes: Double
    public var options: [AskShare]

    public init(
      placed: Double,
      left: Double,
      boxes: Double,
      options: [AskShare]
    ) {
      self.placed = placed
      self.left = left
      self.boxes = boxes
      self.options = options
    }
  }

  public struct AskStep: Codable, Hashable, Sendable {
    public var value: Double
    public var isOff: Bool

    public init(
      value: Double,
      isOff: Bool
    ) {
      self.value = value
      self.isOff = isOff
    }
  }

  public enum AskTakesSomethingElseKind: RawRepresentable, Codable, Hashable, Sendable {
    case number
    case textarea
    case select
    case scale
    case date
    case ranking
    case allocation
    case constraintList
    case mediaUpload
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "number": self = .number
      case "textarea": self = .textarea
      case "select": self = .select
      case "scale": self = .scale
      case "date": self = .date
      case "ranking": self = .ranking
      case "allocation": self = .allocation
      case "constraint_list": self = .constraintList
      case "media_upload": self = .mediaUpload
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .number: "number"
      case .textarea: "textarea"
      case .select: "select"
      case .scale: "scale"
      case .date: "date"
      case .ranking: "ranking"
      case .allocation: "allocation"
      case .constraintList: "constraint_list"
      case .mediaUpload: "media_upload"
      case .unknown(let value): value
      }
    }
  }

  public struct AskedCards: Codable, Hashable, Sendable {
    public var sent: [AskSent]
    public var open: String?

    public init(
      sent: [AskSent],
      open: String? = nil
    ) {
      self.sent = sent
      self.open = open
    }
  }

  public struct AskedCardsArgs: Codable, Hashable, Sendable {
    public var groups: [TranscriptTurnGroup]
    public var blocks: [Wire.TranscriptBlock]
    public var outgoing: [OutgoingMessage]?
    public var pendingMessages: [PendingMessage]?
    public var labels: Labels?

    public init(
      groups: [TranscriptTurnGroup],
      blocks: [Wire.TranscriptBlock],
      outgoing: [OutgoingMessage]? = nil,
      pendingMessages: [PendingMessage]? = nil,
      labels: Labels? = nil
    ) {
      self.groups = groups
      self.blocks = blocks
      self.outgoing = outgoing
      self.pendingMessages = pendingMessages
      self.labels = labels
    }
  }

  public enum AttachmentValidationCode: RawRepresentable, Codable, Hashable, Sendable {
    case textTooLong
    case mimeNotAllowed
    case tooManyFiles
    case tooManyOfKind
    case fileTooLarge
    case turnTooLarge
    case attachmentsNotAccepted
    case voiceNotAccepted
    case limitsUnconfigured
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "text_too_long": self = .textTooLong
      case "mime_not_allowed": self = .mimeNotAllowed
      case "too_many_files": self = .tooManyFiles
      case "too_many_of_kind": self = .tooManyOfKind
      case "file_too_large": self = .fileTooLarge
      case "turn_too_large": self = .turnTooLarge
      case "attachments_not_accepted": self = .attachmentsNotAccepted
      case "voice_not_accepted": self = .voiceNotAccepted
      case "limits_unconfigured": self = .limitsUnconfigured
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .textTooLong: "text_too_long"
      case .mimeNotAllowed: "mime_not_allowed"
      case .tooManyFiles: "too_many_files"
      case .tooManyOfKind: "too_many_of_kind"
      case .fileTooLarge: "file_too_large"
      case .turnTooLarge: "turn_too_large"
      case .attachmentsNotAccepted: "attachments_not_accepted"
      case .voiceNotAccepted: "voice_not_accepted"
      case .limitsUnconfigured: "limits_unconfigured"
      case .unknown(let value): value
      }
    }
  }

  public struct AttachmentValidationIssue: Codable, Hashable, Sendable {
    public var code: AttachmentValidationCode
    public var params: AttachmentValidationParams?
    public var fileName: String?

    public init(
      code: AttachmentValidationCode,
      params: AttachmentValidationParams? = nil,
      fileName: String? = nil
    ) {
      self.code = code
      self.params = params
      self.fileName = fileName
    }
  }

  public struct AttachmentValidationParams: Codable, Hashable, Sendable {
    public var maxTextChars: Double?
    public var maxFiles: Int?
    public var maxBytes: Double?
    public var maxTurnBytes: Double?
    public var mimeType: String?
    public var kind: String?
    public var channel: Channel?

    public init(
      maxTextChars: Double? = nil,
      maxFiles: Int? = nil,
      maxBytes: Double? = nil,
      maxTurnBytes: Double? = nil,
      mimeType: String? = nil,
      kind: String? = nil,
      channel: Channel? = nil
    ) {
      self.maxTextChars = maxTextChars
      self.maxFiles = maxFiles
      self.maxBytes = maxBytes
      self.maxTurnBytes = maxTurnBytes
      self.mimeType = mimeType
      self.kind = kind
      self.channel = channel
    }
  }

  public struct AwaitingToolContext: Codable, Hashable, Sendable {
    public var name: String
    public var callId: String
    public var arguments: JSONObject
    public var prompt: String
    public var card: AskCard
    public var allows: Wire.Allows

    public init(
      name: String,
      callId: String,
      arguments: JSONObject,
      prompt: String,
      card: AskCard,
      allows: Wire.Allows
    ) {
      self.name = name
      self.callId = callId
      self.arguments = arguments
      self.prompt = prompt
      self.card = card
      self.allows = allows
    }
  }

  public enum Background: RawRepresentable, Codable, Hashable, Sendable {
    case running
    case started
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "running": self = .running
      case "started": self = .started
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .running: "running"
      case .started: "started"
      case .unknown(let value): value
      }
    }
  }

  public struct Block: Codable, Hashable, Sendable {
    public var kind: BlockKind
    public var tool: ToolCall
    public var id: String
    public var host: JSONValue?

    public init(
      kind: BlockKind,
      tool: ToolCall,
      id: String,
      host: JSONValue? = nil
    ) {
      self.kind = kind
      self.tool = tool
      self.id = id
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case kind, tool, id, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(BlockKind.self, forKey: .kind)
      self.tool = try values.decode(ToolCall.self, forKey: .tool)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = values.contains(.host) ? try values.decode(JSONValue.self, forKey: .host) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encode(tool, forKey: .tool)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  public enum BlockKind: RawRepresentable, Codable, Hashable, Sendable {
    case tool
    case toolEnd
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "tool": self = .tool
      case "tool-end": self = .toolEnd
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .tool: "tool"
      case .toolEnd: "tool-end"
      case .unknown(let value): value
      }
    }
  }

  public struct BodyKindPlacement: Codable, Hashable, Sendable {
    public var text: BodyKindPlacementText?
    public var userAttachment: BodyKindPlacementText?
    public var userVoice: BodyKindPlacementText?
    public var userText: BodyKindPlacementText?
    public var thought: BodyKindPlacementText?
    public var tool: BodyKindPlacementText?
    public var toolEnd: BodyKindPlacementText?
    public var clientRenderable: BodyKindPlacementText?
    public var structured: BodyKindPlacementText?
    public var media: BodyKindPlacementText?
    public var grounding: BodyKindPlacementText?
    public var citation: BodyKindPlacementText?
    public var evidence: BodyKindPlacementText?
    public var guardrail: BodyKindPlacementText?
    public var lateResults: BodyKindPlacementText?
    public var resumed: BodyKindPlacementText?
    public var error: BodyKindPlacementText?
    public var turnDone: BodyKindPlacementText?

    public init(
      text: BodyKindPlacementText? = nil,
      userAttachment: BodyKindPlacementText? = nil,
      userVoice: BodyKindPlacementText? = nil,
      userText: BodyKindPlacementText? = nil,
      thought: BodyKindPlacementText? = nil,
      tool: BodyKindPlacementText? = nil,
      toolEnd: BodyKindPlacementText? = nil,
      clientRenderable: BodyKindPlacementText? = nil,
      structured: BodyKindPlacementText? = nil,
      media: BodyKindPlacementText? = nil,
      grounding: BodyKindPlacementText? = nil,
      citation: BodyKindPlacementText? = nil,
      evidence: BodyKindPlacementText? = nil,
      guardrail: BodyKindPlacementText? = nil,
      lateResults: BodyKindPlacementText? = nil,
      resumed: BodyKindPlacementText? = nil,
      error: BodyKindPlacementText? = nil,
      turnDone: BodyKindPlacementText? = nil
    ) {
      self.text = text
      self.userAttachment = userAttachment
      self.userVoice = userVoice
      self.userText = userText
      self.thought = thought
      self.tool = tool
      self.toolEnd = toolEnd
      self.clientRenderable = clientRenderable
      self.structured = structured
      self.media = media
      self.grounding = grounding
      self.citation = citation
      self.evidence = evidence
      self.guardrail = guardrail
      self.lateResults = lateResults
      self.resumed = resumed
      self.error = error
      self.turnDone = turnDone
    }

    private enum CodingKeys: String, CodingKey {
      case text, thought, tool, structured, media, grounding, citation, evidence, guardrail, resumed, error
      case userAttachment = "user-attachment"
      case userVoice = "user-voice"
      case userText = "user-text"
      case toolEnd = "tool-end"
      case clientRenderable = "client-renderable"
      case lateResults = "late-results"
      case turnDone = "turn-done"
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.text = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .text)
      self.userAttachment = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .userAttachment)
      self.userVoice = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .userVoice)
      self.userText = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .userText)
      self.thought = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .thought)
      self.tool = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .tool)
      self.toolEnd = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .toolEnd)
      self.clientRenderable = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .clientRenderable)
      self.structured = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .structured)
      self.media = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .media)
      self.grounding = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .grounding)
      self.citation = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .citation)
      self.evidence = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .evidence)
      self.guardrail = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .guardrail)
      self.lateResults = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .lateResults)
      self.resumed = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .resumed)
      self.error = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .error)
      self.turnDone = try values.decodeIfPresent(BodyKindPlacementText.self, forKey: .turnDone)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(text, forKey: .text)
      try values.encodeIfPresent(userAttachment, forKey: .userAttachment)
      try values.encodeIfPresent(userVoice, forKey: .userVoice)
      try values.encodeIfPresent(userText, forKey: .userText)
      try values.encodeIfPresent(thought, forKey: .thought)
      try values.encodeIfPresent(tool, forKey: .tool)
      try values.encodeIfPresent(toolEnd, forKey: .toolEnd)
      try values.encodeIfPresent(clientRenderable, forKey: .clientRenderable)
      try values.encodeIfPresent(structured, forKey: .structured)
      try values.encodeIfPresent(media, forKey: .media)
      try values.encodeIfPresent(grounding, forKey: .grounding)
      try values.encodeIfPresent(citation, forKey: .citation)
      try values.encodeIfPresent(evidence, forKey: .evidence)
      try values.encodeIfPresent(guardrail, forKey: .guardrail)
      try values.encodeIfPresent(lateResults, forKey: .lateResults)
      try values.encodeIfPresent(resumed, forKey: .resumed)
      try values.encodeIfPresent(error, forKey: .error)
      try values.encodeIfPresent(turnDone, forKey: .turnDone)
    }
  }

  public enum BodyKindPlacementText: RawRepresentable, Codable, Hashable, Sendable {
    case first
    case last
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "first": self = .first
      case "last": self = .last
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .first: "first"
      case .last: "last"
      case .unknown(let value): value
      }
    }
  }

  public struct BoxRect: Codable, Hashable, Sendable {
    public var x: Double
    public var y: Double
    public var width: Double
    public var height: Double
    public var line: Double

    public init(
      x: Double,
      y: Double,
      width: Double,
      height: Double,
      line: Double
    ) {
      self.x = x
      self.y = y
      self.width = width
      self.height = height
      self.line = line
    }
  }

  public struct Build: Codable, Hashable, Sendable {
    public var input: JSONValue?

    public init(
      input: JSONValue? = nil
    ) {
      self.input = input
    }

    private enum CodingKeys: String, CodingKey {
      case input
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(input, forKey: .input)
    }
  }

  public struct BuildInvokeRequestArgs: Codable, Hashable, Sendable {
    public var name: String
    public var input: JSONValue?
    public var gateKind: Wire.GateKind?
    public var sessionPermissions: [String]?
    public var gateId: String
    public var operationId: String
    public var decision: Wire.InvokeRequestDecision
    public var secret: String?
    public var page: PagePart?

    public init(
      name: String,
      input: JSONValue? = nil,
      gateKind: Wire.GateKind? = nil,
      sessionPermissions: [String]? = nil,
      gateId: String,
      operationId: String,
      decision: Wire.InvokeRequestDecision,
      secret: String? = nil,
      page: PagePart? = nil
    ) {
      self.name = name
      self.input = input
      self.gateKind = gateKind
      self.sessionPermissions = sessionPermissions
      self.gateId = gateId
      self.operationId = operationId
      self.decision = decision
      self.secret = secret
      self.page = page
    }

    private enum CodingKeys: String, CodingKey {
      case name, input, gateKind, sessionPermissions, gateId, operationId, decision, secret, page
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
      self.gateKind = try values.decodeIfPresent(Wire.GateKind.self, forKey: .gateKind)
      self.sessionPermissions = try values.decodeIfPresent([String].self, forKey: .sessionPermissions)
      self.gateId = try values.decode(String.self, forKey: .gateId)
      self.operationId = try values.decode(String.self, forKey: .operationId)
      self.decision = try values.decode(Wire.InvokeRequestDecision.self, forKey: .decision)
      self.secret = try values.decodeIfPresent(String.self, forKey: .secret)
      self.page = try values.decodeIfPresent(PagePart.self, forKey: .page)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encodeIfPresent(input, forKey: .input)
      try values.encodeIfPresent(gateKind, forKey: .gateKind)
      try values.encodeIfPresent(sessionPermissions, forKey: .sessionPermissions)
      try values.encode(gateId, forKey: .gateId)
      try values.encode(operationId, forKey: .operationId)
      try values.encode(decision, forKey: .decision)
      try values.encodeIfPresent(secret, forKey: .secret)
      try values.encodeIfPresent(page, forKey: .page)
    }
  }

  public struct BuildTurnRequestOptions: Codable, Hashable, Sendable {
    public var conversation: String?
    public var turnId: String?
    public var id: String?
    public var walkAway: WalkAway?

    public init(
      conversation: String? = nil,
      turnId: String? = nil,
      id: String? = nil,
      walkAway: WalkAway? = nil
    ) {
      self.conversation = conversation
      self.turnId = turnId
      self.id = id
      self.walkAway = walkAway
    }
  }

  public struct Button: Codable, Hashable, Sendable {
    public var does: PendingPress
    public var label: String

    public init(
      does: PendingPress,
      label: String
    ) {
      self.does = does
      self.label = label
    }
  }

  public struct Camera: Codable, Hashable, Sendable {
    public var width: Double?
    public var height: Double?

    public init(
      width: Double? = nil,
      height: Double? = nil
    ) {
      self.width = width
      self.height = height
    }
  }

  public struct CaptureButton: Codable, Hashable, Sendable {
    public var does: CapturePress
    public var label: String
    public var isMain: Bool

    public init(
      does: CapturePress,
      label: String,
      isMain: Bool
    ) {
      self.does = does
      self.label = label
      self.isMain = isMain
    }
  }

  public enum CapturePress: RawRepresentable, Codable, Hashable, Sendable {
    case cancel
    case done
    case end
    case decline
    case connect
    case close
    case newCode
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "cancel": self = .cancel
      case "done": self = .done
      case "end": self = .end
      case "decline": self = .decline
      case "connect": self = .connect
      case "close": self = .close
      case "new_code": self = .newCode
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .cancel: "cancel"
      case .done: "done"
      case .end: "end"
      case .decline: "decline"
      case .connect: "connect"
      case .close: "close"
      case .newCode: "new_code"
      case .unknown(let value): value
      }
    }
  }

  public enum Channel: RawRepresentable, Codable, Hashable, Sendable {
    case attachment
    case voice
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "attachment": self = .attachment
      case "voice": self = .voice
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .attachment: "attachment"
      case .voice: "voice"
      case .unknown(let value): value
      }
    }
  }

  public enum ChatDescribed: RawRepresentable, Codable, Hashable, Sendable {
    case live
    case loading
    case error
    case ready
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "live": self = .live
      case "loading": self = .loading
      case "error": self = .error
      case "ready": self = .ready
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .live: "live"
      case .loading: "loading"
      case .error: "error"
      case .ready: "ready"
      case .unknown(let value): value
      }
    }
  }

  public enum ChatEarlier: RawRepresentable, Codable, Hashable, Sendable {
    case none_
    case more
    case loading
    case failed
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "none": self = .none_
      case "more": self = .more
      case "loading": self = .loading
      case "failed": self = .failed
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .none_: "none"
      case .more: "more"
      case .loading: "loading"
      case .failed: "failed"
      case .unknown(let value): value
      }
    }
  }

  public struct ChatHeld: Codable, Hashable, Sendable {
    public var message: String
    public var count: Int

    public init(
      message: String,
      count: Int
    ) {
      self.message = message
      self.count = count
    }
  }

  public struct ChatHold: Codable, Hashable, Sendable {
    public var message: String

    public init(
      message: String
    ) {
      self.message = message
    }
  }

  public struct ChatOptionPicks: Codable, Hashable, Sendable {
    public var declared: [String: Wire.IdentityOption]
    public var values: [String: String]

    public init(
      declared: [String: Wire.IdentityOption],
      values: [String: String]
    ) {
      self.declared = declared
      self.values = values
    }
  }

  /// Told apart by `kind`.
  public enum ChatRow: Codable, Hashable, Sendable {
    case divider(ChatRowDivider)
    case user(ChatRowUser)
    case assistant(ChatRowAssistant)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "divider": self = .divider(try ChatRowDivider(from: decoder))
      case "user": self = .user(try ChatRowUser(from: decoder))
      case "assistant": self = .assistant(try ChatRowAssistant(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .divider(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("divider", forKey: .key)
        try value.encode(to: encoder)
      case .user(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("user", forKey: .key)
        try value.encode(to: encoder)
      case .assistant(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("assistant", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var key: String? {
      switch self {
      case .divider(let value): value.key
      case .user(let value): value.key
      case .assistant(let value): value.key
      case .unknown(let value): value["key"]?.string
      }
    }
  }

  public struct ChatRowAssistant: Codable, Hashable, Sendable {
    public var streaming: Bool
    public var key: String
    public var at: Double
    public var notice: TurnNotice?
    public var host: [JSONValue]
    public var isNewest: Bool
    public var copyText: String
    public var name: String?
    public var startedAt: Double?
    public var workedMs: Double?
    public var work: ReplyWork?
    public var trace: [TraceRow]
    public var hasTrace: Bool
    public var hasSteps: Bool
    public var signedIn: [SignedInRow]
    public var approvals: [ApprovalRow]
    public var body: [ReplyPart]
    public var signIns: [SignInRow]
    public var awaitsImage: Bool
    public var usage: TurnUsage?
    public var blockIds: [String]

    public init(
      streaming: Bool,
      key: String,
      at: Double,
      notice: TurnNotice? = nil,
      host: [JSONValue],
      isNewest: Bool,
      copyText: String,
      name: String? = nil,
      startedAt: Double? = nil,
      workedMs: Double? = nil,
      work: ReplyWork? = nil,
      trace: [TraceRow],
      hasTrace: Bool,
      hasSteps: Bool,
      signedIn: [SignedInRow],
      approvals: [ApprovalRow],
      body: [ReplyPart],
      signIns: [SignInRow],
      awaitsImage: Bool,
      usage: TurnUsage? = nil,
      blockIds: [String]
    ) {
      self.streaming = streaming
      self.key = key
      self.at = at
      self.notice = notice
      self.host = host
      self.isNewest = isNewest
      self.copyText = copyText
      self.name = name
      self.startedAt = startedAt
      self.workedMs = workedMs
      self.work = work
      self.trace = trace
      self.hasTrace = hasTrace
      self.hasSteps = hasSteps
      self.signedIn = signedIn
      self.approvals = approvals
      self.body = body
      self.signIns = signIns
      self.awaitsImage = awaitsImage
      self.usage = usage
      self.blockIds = blockIds
    }
  }

  public struct ChatRowDivider: Codable, Hashable, Sendable {
    public var key: String
    public var label: String

    public init(
      key: String,
      label: String
    ) {
      self.key = key
      self.label = label
    }
  }

  public struct ChatRowUser: Codable, Hashable, Sendable {
    public var key: String
    public var at: Double
    public var parts: [SentPart]
    public var hasDetailsInBubble: Bool
    public var status: UserStatus?
    public var notice: TurnNotice?
    public var notSent: NotSentNotice?
    public var host: [JSONValue]
    public var isNewest: Bool
    public var copyText: String
    public var blockIds: [String]

    public init(
      key: String,
      at: Double,
      parts: [SentPart],
      hasDetailsInBubble: Bool,
      status: UserStatus? = nil,
      notice: TurnNotice? = nil,
      notSent: NotSentNotice? = nil,
      host: [JSONValue],
      isNewest: Bool,
      copyText: String,
      blockIds: [String]
    ) {
      self.key = key
      self.at = at
      self.parts = parts
      self.hasDetailsInBubble = hasDetailsInBubble
      self.status = status
      self.notice = notice
      self.notSent = notSent
      self.host = host
      self.isNewest = isNewest
      self.copyText = copyText
      self.blockIds = blockIds
    }
  }

  public struct ChatSettings: Codable, Hashable, Sendable {
    public var held: ChatHold?
    public var options: [String: String]?
    public var context: JSONValue?
    public var conversation: String?
    public var conversationView: Wire.ConversationView?
    public var initialText: String?
    public var initialFiles: [ClientFile]?
    public var initialVoice: [ClientFile]?
    public var initialPending: [ComposerPendingMessage]?
    public var initialNotSent: [NotSentMessage]?
    public var stated: Wire.Stated?
    public var endpoint: String?
    public var iface: Wire.ProfileInterface?
    public var transcript: TranscriptOptions?

    public init(
      held: ChatHold? = nil,
      options: [String: String]? = nil,
      context: JSONValue? = nil,
      conversation: String? = nil,
      conversationView: Wire.ConversationView? = nil,
      initialText: String? = nil,
      initialFiles: [ClientFile]? = nil,
      initialVoice: [ClientFile]? = nil,
      initialPending: [ComposerPendingMessage]? = nil,
      initialNotSent: [NotSentMessage]? = nil,
      stated: Wire.Stated? = nil,
      endpoint: String? = nil,
      iface: Wire.ProfileInterface? = nil,
      transcript: TranscriptOptions? = nil
    ) {
      self.held = held
      self.options = options
      self.context = context
      self.conversation = conversation
      self.conversationView = conversationView
      self.initialText = initialText
      self.initialFiles = initialFiles
      self.initialVoice = initialVoice
      self.initialPending = initialPending
      self.initialNotSent = initialNotSent
      self.stated = stated
      self.endpoint = endpoint
      self.iface = iface
      self.transcript = transcript
    }

    private enum CodingKeys: String, CodingKey {
      case held, options, context, conversation, conversationView, initialText, initialFiles, initialVoice, initialPending, initialNotSent, stated, endpoint, iface, transcript
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.held = try values.decodeIfPresent(ChatHold.self, forKey: .held)
      self.options = try values.decodeIfPresent([String: String].self, forKey: .options)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
      self.conversation = try values.decodeIfPresent(String.self, forKey: .conversation)
      self.conversationView = try values.decodeIfPresent(Wire.ConversationView.self, forKey: .conversationView)
      self.initialText = try values.decodeIfPresent(String.self, forKey: .initialText)
      self.initialFiles = try values.decodeIfPresent([ClientFile].self, forKey: .initialFiles)
      self.initialVoice = try values.decodeIfPresent([ClientFile].self, forKey: .initialVoice)
      self.initialPending = try values.decodeIfPresent([ComposerPendingMessage].self, forKey: .initialPending)
      self.initialNotSent = try values.decodeIfPresent([NotSentMessage].self, forKey: .initialNotSent)
      self.stated = try values.decodeIfPresent(Wire.Stated.self, forKey: .stated)
      self.endpoint = try values.decodeIfPresent(String.self, forKey: .endpoint)
      self.iface = try values.decodeIfPresent(Wire.ProfileInterface.self, forKey: .iface)
      self.transcript = try values.decodeIfPresent(TranscriptOptions.self, forKey: .transcript)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(held, forKey: .held)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
      try values.encodeIfPresent(conversation, forKey: .conversation)
      try values.encodeIfPresent(conversationView, forKey: .conversationView)
      try values.encodeIfPresent(initialText, forKey: .initialText)
      try values.encodeIfPresent(initialFiles, forKey: .initialFiles)
      try values.encodeIfPresent(initialVoice, forKey: .initialVoice)
      try values.encodeIfPresent(initialPending, forKey: .initialPending)
      try values.encodeIfPresent(initialNotSent, forKey: .initialNotSent)
      try values.encodeIfPresent(stated, forKey: .stated)
      try values.encodeIfPresent(endpoint, forKey: .endpoint)
      try values.encodeIfPresent(iface, forKey: .iface)
      try values.encodeIfPresent(transcript, forKey: .transcript)
    }
  }

  public struct Check: Codable, Hashable, Sendable {
    public var inputs: Wire.TextInputs
    public var voice: [ClientFile]

    public init(
      inputs: Wire.TextInputs,
      voice: [ClientFile]
    ) {
      self.inputs = inputs
      self.voice = voice
    }
  }

  public struct CheckLineCheck: Codable, Hashable, Sendable {
    public var name: String
    public var durationMs: Double?
    public var tool: String?

    public init(
      name: String,
      durationMs: Double? = nil,
      tool: String? = nil
    ) {
      self.name = name
      self.durationMs = durationMs
      self.tool = tool
    }
  }

  public struct ChoiceShare: Codable, Hashable, Sendable {
    public var label: String
    public var share: Double

    public init(
      label: String,
      share: Double
    ) {
      self.label = label
      self.share = share
    }
  }

  public struct CitationBlock: Codable, Hashable, Sendable {
    public var kind: String
    public var sources: [Wire.Source]
    public var callId: String?
    public var id: String
    public var host: JSONValue?

    public init(
      kind: String = "citation",
      sources: [Wire.Source],
      callId: String? = nil,
      id: String,
      host: JSONValue? = nil
    ) {
      self.kind = kind
      self.sources = sources
      self.callId = callId
      self.id = id
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case kind, sources, callId, id, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(String.self, forKey: .kind)
      self.sources = try values.decode([Wire.Source].self, forKey: .sources)
      self.callId = try values.decodeIfPresent(String.self, forKey: .callId)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = values.contains(.host) ? try values.decode(JSONValue.self, forKey: .host) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encode(sources, forKey: .sources)
      try values.encodeIfPresent(callId, forKey: .callId)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  public struct ClientFailure: Codable, Hashable, Sendable {
    public var error: String
    public var errorKind: Wire.FailureKind
    public var errorInternal: String?
    public var errorStack: String?

    public init(
      error: String,
      errorKind: Wire.FailureKind,
      errorInternal: String? = nil,
      errorStack: String? = nil
    ) {
      self.error = error
      self.errorKind = errorKind
      self.errorInternal = errorInternal
      self.errorStack = errorStack
    }
  }

  public struct ClientRenderableBlock: Codable, Hashable, Sendable {
    public var kind: String
    public var name: String
    public var callId: String
    public var content: JSONObject?
    public var draft: [String: String]?
    public var id: String
    public var host: JSONValue?

    public init(
      kind: String = "client-renderable",
      name: String,
      callId: String,
      content: JSONObject? = nil,
      draft: [String: String]? = nil,
      id: String,
      host: JSONValue? = nil
    ) {
      self.kind = kind
      self.name = name
      self.callId = callId
      self.content = content
      self.draft = draft
      self.id = id
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case kind, name, callId, content, draft, id, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(String.self, forKey: .kind)
      self.name = try values.decode(String.self, forKey: .name)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.content = try values.decodeIfPresent(JSONObject.self, forKey: .content)
      self.draft = try values.decodeIfPresent([String: String].self, forKey: .draft)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = values.contains(.host) ? try values.decode(JSONValue.self, forKey: .host) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encode(name, forKey: .name)
      try values.encode(callId, forKey: .callId)
      try values.encodeIfPresent(content, forKey: .content)
      try values.encodeIfPresent(draft, forKey: .draft)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  public enum Code: RawRepresentable, Codable, Hashable, Sendable {
    case empty
    case wrongCall
    case skipNotAllowed
    case unknownQuestion
    case kindMismatch
    case duplicate
    case missing
    case unknownOption
    case repeatedOption
    case oneOption
    case dateSpan
    case outOfRange
    case totalMismatch
    case uploadCount
    case uploadSlot
    case unknownAttachment
    case unnamedAttachment
    case notAllowed
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "empty": self = .empty
      case "wrong_call": self = .wrongCall
      case "skip_not_allowed": self = .skipNotAllowed
      case "unknown_question": self = .unknownQuestion
      case "kind_mismatch": self = .kindMismatch
      case "duplicate": self = .duplicate
      case "missing": self = .missing
      case "unknown_option": self = .unknownOption
      case "repeated_option": self = .repeatedOption
      case "one_option": self = .oneOption
      case "date_span": self = .dateSpan
      case "out_of_range": self = .outOfRange
      case "total_mismatch": self = .totalMismatch
      case "upload_count": self = .uploadCount
      case "upload_slot": self = .uploadSlot
      case "unknown_attachment": self = .unknownAttachment
      case "unnamed_attachment": self = .unnamedAttachment
      case "not_allowed": self = .notAllowed
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .empty: "empty"
      case .wrongCall: "wrong_call"
      case .skipNotAllowed: "skip_not_allowed"
      case .unknownQuestion: "unknown_question"
      case .kindMismatch: "kind_mismatch"
      case .duplicate: "duplicate"
      case .missing: "missing"
      case .unknownOption: "unknown_option"
      case .repeatedOption: "repeated_option"
      case .oneOption: "one_option"
      case .dateSpan: "date_span"
      case .outOfRange: "out_of_range"
      case .totalMismatch: "total_mismatch"
      case .uploadCount: "upload_count"
      case .uploadSlot: "upload_slot"
      case .unknownAttachment: "unknown_attachment"
      case .unnamedAttachment: "unnamed_attachment"
      case .notAllowed: "not_allowed"
      case .unknown(let value): value
      }
    }
  }

  public struct ComposeAssistantTurnOptions: Codable, Hashable, Sendable {
    public var bodyKindPlacement: BodyKindPlacement?
    public var stepLayout: StepLayout?

    public init(
      bodyKindPlacement: BodyKindPlacement? = nil,
      stepLayout: StepLayout? = nil
    ) {
      self.bodyKindPlacement = bodyKindPlacement
      self.stepLayout = stepLayout
    }
  }

  public struct ComposedAssistantTurn: Codable, Hashable, Sendable {
    public var trace: [TraceItem]
    public var gatedTools: [ToolBlock]
    public var body: [Wire.TranscriptBlock]
    public var hasTrace: Bool
    public var hasSteps: Bool

    public init(
      trace: [TraceItem],
      gatedTools: [ToolBlock],
      body: [Wire.TranscriptBlock],
      hasTrace: Bool,
      hasSteps: Bool
    ) {
      self.trace = trace
      self.gatedTools = gatedTools
      self.body = body
      self.hasTrace = hasTrace
      self.hasSteps = hasSteps
    }
  }

  public struct ComposerActionState: Codable, Hashable, Sendable {
    public var primary: ComposerPrimaryAction
    public var menuActions: [ComposerMenuAction]
    public var primaryDisabled: Bool
    public var hasPayload: Bool

    public init(
      primary: ComposerPrimaryAction,
      menuActions: [ComposerMenuAction],
      primaryDisabled: Bool,
      hasPayload: Bool
    ) {
      self.primary = primary
      self.menuActions = menuActions
      self.primaryDisabled = primaryDisabled
      self.hasPayload = hasPayload
    }
  }

  public struct ComposerDraftFields: Codable, Hashable, Sendable {
    public var text: String
    public var parts: [Wire.UserPart]?
    public var files: [ClientFile]
    public var voice: [ClientFile]

    public init(
      text: String,
      parts: [Wire.UserPart]? = nil,
      files: [ClientFile],
      voice: [ClientFile]
    ) {
      self.text = text
      self.parts = parts
      self.files = files
      self.voice = voice
    }
  }

  public struct ComposerHint: Codable, Hashable, Sendable {
    public var id: String
    public var shortcut: String

    public init(
      id: String = "stash-selected-draft",
      shortcut: String
    ) {
      self.id = id
      self.shortcut = shortcut
    }
  }

  public enum ComposerLabel: RawRepresentable, Codable, Hashable, Sendable {
    case voiceUnsupported
    case voicePermission
    case voiceUnavailable
    case voiceFailed
    case voiceEmpty
    case composerModel
    case composerEffort
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "voice.unsupported": self = .voiceUnsupported
      case "voice.permission": self = .voicePermission
      case "voice.unavailable": self = .voiceUnavailable
      case "voice.failed": self = .voiceFailed
      case "voice.empty": self = .voiceEmpty
      case "composer.model": self = .composerModel
      case "composer.effort": self = .composerEffort
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .voiceUnsupported: "voice.unsupported"
      case .voicePermission: "voice.permission"
      case .voiceUnavailable: "voice.unavailable"
      case .voiceFailed: "voice.failed"
      case .voiceEmpty: "voice.empty"
      case .composerModel: "composer.model"
      case .composerEffort: "composer.effort"
      case .unknown(let value): value
      }
    }
  }

  public struct ComposerMainButton: Codable, Hashable, Sendable {
    public var shows: Shows
    public var isOff: Bool

    public init(
      shows: Shows,
      isOff: Bool
    ) {
      self.shows = shows
      self.isOff = isOff
    }
  }

  public enum ComposerMainButtonLayout: RawRepresentable, Codable, Hashable, Sendable {
    case row
    case stacked
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "row": self = .row
      case "stacked": self = .stacked
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .row: "row"
      case .stacked: "stacked"
      case .unknown(let value): value
      }
    }
  }

  public enum ComposerMenuAction: RawRepresentable, Codable, Hashable, Sendable {
    case steer
    case queue
    case stash
    case sendNow
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "steer": self = .steer
      case "queue": self = .queue
      case "stash": self = .stash
      case "send_now": self = .sendNow
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .steer: "steer"
      case .queue: "queue"
      case .stash: "stash"
      case .sendNow: "send_now"
      case .unknown(let value): value
      }
    }
  }

  public struct ComposerPendingMessage: Codable, Hashable, Sendable {
    public var id: String
    public var kind: ComposerPendingMessageKind
    public var draft: UserTurnDraft
    public var createdAt: Double
    public var updatedAt: Double
    public var saved: Saved?

    public init(
      id: String,
      kind: ComposerPendingMessageKind,
      draft: UserTurnDraft,
      createdAt: Double,
      updatedAt: Double,
      saved: Saved? = nil
    ) {
      self.id = id
      self.kind = kind
      self.draft = draft
      self.createdAt = createdAt
      self.updatedAt = updatedAt
      self.saved = saved
    }
  }

  public enum ComposerPendingMessageKind: RawRepresentable, Codable, Hashable, Sendable {
    case steer
    case queue
    case stash
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "steer": self = .steer
      case "queue": self = .queue
      case "stash": self = .stash
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .steer: "steer"
      case .queue: "queue"
      case .stash: "stash"
      case .unknown(let value): value
      }
    }
  }

  public struct ComposerPendingMoves: Codable, Hashable, Sendable {
    public var up: Bool
    public var down: Bool

    public init(
      up: Bool,
      down: Bool
    ) {
      self.up = up
      self.down = down
    }
  }

  public struct ComposerPickers: Codable, Hashable, Sendable {
    public var models: [Wire.Choice]
    public var model: String?
    public var efforts: [Wire.Choice]
    public var effort: String?
    public var options: [OptionPicker]

    public init(
      models: [Wire.Choice],
      model: String?,
      efforts: [Wire.Choice],
      effort: String?,
      options: [OptionPicker]
    ) {
      self.models = models
      self.model = model
      self.efforts = efforts
      self.effort = effort
      self.options = options
    }

    private enum CodingKeys: String, CodingKey {
      case models, model, efforts, effort, options
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.models = try values.decode([Wire.Choice].self, forKey: .models)
      self.model = try values.decode(String?.self, forKey: .model)
      self.efforts = try values.decode([Wire.Choice].self, forKey: .efforts)
      self.effort = try values.decode(String?.self, forKey: .effort)
      self.options = try values.decode([OptionPicker].self, forKey: .options)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(models, forKey: .models)
      try values.encode(model, forKey: .model)
      try values.encode(efforts, forKey: .efforts)
      try values.encode(effort, forKey: .effort)
      try values.encode(options, forKey: .options)
    }
  }

  public enum ComposerPress: RawRepresentable, Codable, Hashable, Sendable {
    case held
    case send
    case stop
    case nothing
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "held": self = .held
      case "send": self = .send
      case "stop": self = .stop
      case "nothing": self = .nothing
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .held: "held"
      case .send: "send"
      case .stop: "stop"
      case .nothing: "nothing"
      case .unknown(let value): value
      }
    }
  }

  public enum ComposerPrimaryAction: RawRepresentable, Codable, Hashable, Sendable {
    case none_
    case queue
    case send
    case stop
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "none": self = .none_
      case "queue": self = .queue
      case "send": self = .send
      case "stop": self = .stop
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .none_: "none"
      case .queue: "queue"
      case .send: "send"
      case .stop: "stop"
      case .unknown(let value): value
      }
    }
  }

  public enum ComposerRunPhase: RawRepresentable, Codable, Hashable, Sendable {
    case streaming
    case idle
    case gated
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "streaming": self = .streaming
      case "idle": self = .idle
      case "gated": self = .gated
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .streaming: "streaming"
      case .idle: "idle"
      case .gated: "gated"
      case .unknown(let value): value
      }
    }
  }

  public struct ComposerSaid: Codable, Hashable, Sendable {
    public var from: From
    public var message: String
    public var canDismiss: Bool

    public init(
      from: From,
      message: String,
      canDismiss: Bool
    ) {
      self.from = from
      self.message = message
      self.canDismiss = canDismiss
    }
  }

  public struct ComposerSaidArgs: Codable, Hashable, Sendable {
    public var failure: String?
    public var hold: String?
    public var hasNotice: Bool
    public var issues: [AttachmentValidationIssue]
    public var ownIssues: [AttachmentValidationIssue]
    public var ownWords: [String]

    public init(
      failure: String?,
      hold: String?,
      hasNotice: Bool,
      issues: [AttachmentValidationIssue],
      ownIssues: [AttachmentValidationIssue],
      ownWords: [String]
    ) {
      self.failure = failure
      self.hold = hold
      self.hasNotice = hasNotice
      self.issues = issues
      self.ownIssues = ownIssues
      self.ownWords = ownWords
    }

    private enum CodingKeys: String, CodingKey {
      case failure, hold, hasNotice, issues, ownIssues, ownWords
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.failure = try values.decode(String?.self, forKey: .failure)
      self.hold = try values.decode(String?.self, forKey: .hold)
      self.hasNotice = try values.decode(Bool.self, forKey: .hasNotice)
      self.issues = try values.decode([AttachmentValidationIssue].self, forKey: .issues)
      self.ownIssues = try values.decode([AttachmentValidationIssue].self, forKey: .ownIssues)
      self.ownWords = try values.decode([String].self, forKey: .ownWords)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(failure, forKey: .failure)
      try values.encode(hold, forKey: .hold)
      try values.encode(hasNotice, forKey: .hasNotice)
      try values.encode(issues, forKey: .issues)
      try values.encode(ownIssues, forKey: .ownIssues)
      try values.encode(ownWords, forKey: .ownWords)
    }
  }

  public enum ComposerShortcut: RawRepresentable, Codable, Hashable, Sendable {
    case steer
    case stash
    case sendNow
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "steer": self = .steer
      case "stash": self = .stash
      case "send_now": self = .sendNow
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .steer: "steer"
      case .stash: "stash"
      case .sendNow: "send_now"
      case .unknown(let value): value
      }
    }
  }

  public struct ComposerShortcuts: Codable, Hashable, Sendable {
    public var steer: String
    public var queue: String
    public var stash: String
    public var send_now: String

    public init(
      steer: String,
      queue: String,
      stash: String,
      send_now: String
    ) {
      self.steer = steer
      self.queue = queue
      self.stash = stash
      self.send_now = send_now
    }
  }

  public struct ConnectionSettings: Codable, Hashable, Sendable {
    public var credentials: Credentials
    public var sendWireVersion: Bool
    public var headers: [String: String]
    public var asksForHeaders: Bool

    public init(
      credentials: Credentials,
      sendWireVersion: Bool,
      headers: [String: String],
      asksForHeaders: Bool
    ) {
      self.credentials = credentials
      self.sendWireVersion = sendWireVersion
      self.headers = headers
      self.asksForHeaders = asksForHeaders
    }
  }

  public struct ContinueGatedToolInvocationGate: Codable, Hashable, Sendable {
    public var permission: Wire.Permission?

    public init(
      permission: Wire.Permission? = nil
    ) {
      self.permission = permission
    }
  }

  public struct Cost: Codable, Hashable, Sendable {
    public var usd: Double
    public var partial: Bool?

    public init(
      usd: Double,
      partial: Bool? = nil
    ) {
      self.usd = usd
      self.partial = partial
    }
  }

  public enum Credentials: RawRepresentable, Codable, Hashable, Sendable {
    case include
    case omit
    case sameOrigin
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "include": self = .include
      case "omit": self = .omit
      case "same-origin": self = .sameOrigin
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .include: "include"
      case .omit: "omit"
      case .sameOrigin: "same-origin"
      case .unknown(let value): value
      }
    }
  }

  public struct CropOf: Codable, Hashable, Sendable {
    public var width: Double
    public var height: Double
    public var left: Double
    public var top: Double

    public init(
      width: Double,
      height: Double,
      left: Double,
      top: Double
    ) {
      self.width = width
      self.height = height
      self.left = left
      self.top = top
    }
  }

  /// Told apart by `type`.
  public enum DecisionAnswer: Codable, Hashable, Sendable {
    case choice(DecisionAnswerChoice)
    case noul(DecisionAnswerNoul)
    case score(DecisionAnswerScore)
    case box(DecisionAnswerBox)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "choice": self = .choice(try DecisionAnswerChoice(from: decoder))
      case "noul": self = .noul(try DecisionAnswerNoul(from: decoder))
      case "score": self = .score(try DecisionAnswerScore(from: decoder))
      case "box": self = .box(try DecisionAnswerBox(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .choice(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("choice", forKey: .key)
        try value.encode(to: encoder)
      case .noul(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("noul", forKey: .key)
        try value.encode(to: encoder)
      case .score(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("score", forKey: .key)
        try value.encode(to: encoder)
      case .box(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("box", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct DecisionAnswerBox: Codable, Hashable, Sendable {
    public var box: DecisionBox
    public var confidence: Double

    public init(
      box: DecisionBox,
      confidence: Double
    ) {
      self.box = box
      self.confidence = confidence
    }
  }

  public struct DecisionAnswerChoice: Codable, Hashable, Sendable {
    public var choice: String
    public var confidence: Double
    public var probabilities: [String: Double]

    public init(
      choice: String,
      confidence: Double,
      probabilities: [String: Double]
    ) {
      self.choice = choice
      self.confidence = confidence
      self.probabilities = probabilities
    }
  }

  public struct DecisionAnswerNoul: Codable, Hashable, Sendable {
    public var noul: Double

    public init(
      noul: Double
    ) {
      self.noul = noul
    }
  }

  public struct DecisionAnswerScore: Codable, Hashable, Sendable {
    public var score: Double
    public var confidence: Double
    public var legend: [String: String]
    public var probabilities: [String: Double]

    public init(
      score: Double,
      confidence: Double,
      legend: [String: String],
      probabilities: [String: Double]
    ) {
      self.score = score
      self.confidence = confidence
      self.legend = legend
      self.probabilities = probabilities
    }
  }

  public struct DecisionAsset: Codable, Hashable, Sendable {
    public var mimeType: MimeType
    public var data: String

    public init(
      mimeType: MimeType,
      data: String
    ) {
      self.mimeType = mimeType
      self.data = data
    }
  }

  public struct DecisionBox: Codable, Hashable, Sendable {
    public var top: Double
    public var bottom: Double
    public var left: Double
    public var right: Double

    public init(
      top: Double,
      bottom: Double,
      left: Double,
      right: Double
    ) {
      self.top = top
      self.bottom = bottom
      self.left = left
      self.right = right
    }
  }

  public enum DecisionEntry: Codable, Hashable, Sendable {
    case text(String)
    case list([DecisionEntry])
    case object([String: DecisionEntry])
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode([DecisionEntry].self) { self = .list(read); return }
      if let read = try? value.decode([String: DecisionEntry].self) { self = .object(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .list(let read): try value.encode(read)
      case .object(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct DecisionInterface: Codable, Hashable, Sendable {
    public var type: String
    public var identity: Wire.TranscriptionIdentity
    public var contract: String
    public var maxStateBytes: Double?
    public var questions: [DecisionQuestionView]
    public var build: Build?
    public var images: [String: DecisionAsset]?
    public var observability: Observability?

    public init(
      type: String = "decision",
      identity: Wire.TranscriptionIdentity,
      contract: String,
      maxStateBytes: Double? = nil,
      questions: [DecisionQuestionView],
      build: Build? = nil,
      images: [String: DecisionAsset]? = nil,
      observability: Observability? = nil
    ) {
      self.type = type
      self.identity = identity
      self.contract = contract
      self.maxStateBytes = maxStateBytes
      self.questions = questions
      self.build = build
      self.images = images
      self.observability = observability
    }
  }

  /// Told apart by `type`.
  public enum DecisionQuestion: Codable, Hashable, Sendable {
    case choice(DecisionQuestionChoice)
    case noul(DecisionQuestionNoul)
    case score(DecisionQuestionScore)
    case box(DecisionQuestionBox)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "choice": self = .choice(try DecisionQuestionChoice(from: decoder))
      case "noul": self = .noul(try DecisionQuestionNoul(from: decoder))
      case "score": self = .score(try DecisionQuestionScore(from: decoder))
      case "box": self = .box(try DecisionQuestionBox(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .choice(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("choice", forKey: .key)
        try value.encode(to: encoder)
      case .noul(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("noul", forKey: .key)
        try value.encode(to: encoder)
      case .score(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("score", forKey: .key)
        try value.encode(to: encoder)
      case .box(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("box", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var instructions: DecisionEntry? {
      switch self {
      case .choice(let value): value.instructions
      case .noul(let value): value.instructions
      case .score(let value): value.instructions
      case .box(let value): value.instructions
      case .unknown: nil
      }
    }
  }

  public struct DecisionQuestionBox: Codable, Hashable, Sendable {
    public var instructions: DecisionEntry
    public var image: String?

    public init(
      instructions: DecisionEntry,
      image: String? = nil
    ) {
      self.instructions = instructions
      self.image = image
    }
  }

  public struct DecisionQuestionChoice: Codable, Hashable, Sendable {
    public var instructions: DecisionEntry
    public var criteria: [String: DecisionEntry]

    public init(
      instructions: DecisionEntry,
      criteria: [String: DecisionEntry]
    ) {
      self.instructions = instructions
      self.criteria = criteria
    }
  }

  public struct DecisionQuestionNoul: Codable, Hashable, Sendable {
    public var instructions: DecisionEntry
    public var criteria: [String: DecisionEntry]?

    public init(
      instructions: DecisionEntry,
      criteria: [String: DecisionEntry]? = nil
    ) {
      self.instructions = instructions
      self.criteria = criteria
    }
  }

  public struct DecisionQuestionScore: Codable, Hashable, Sendable {
    public var instructions: DecisionEntry
    public var criteria: [DecisionEntry]

    public init(
      instructions: DecisionEntry,
      criteria: [DecisionEntry]
    ) {
      self.instructions = instructions
      self.criteria = criteria
    }
  }

  public struct DecisionQuestionView: Codable, Hashable, Sendable {
    public var id: String
    public var type: DecisionQuestionViewType
    public var labels: [String]
    public var image: String?

    public init(
      id: String,
      type: DecisionQuestionViewType,
      labels: [String],
      image: String? = nil
    ) {
      self.id = id
      self.type = type
      self.labels = labels
      self.image = image
    }
  }

  public enum DecisionQuestionViewType: RawRepresentable, Codable, Hashable, Sendable {
    case choice
    case noul
    case score
    case box
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "choice": self = .choice
      case "noul": self = .noul
      case "score": self = .score
      case "box": self = .box
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .choice: "choice"
      case .noul: "noul"
      case .score: "score"
      case .box: "box"
      case .unknown(let value): value
      }
    }
  }

  public struct DecisionReply: Codable, Hashable, Sendable {
    public var result: DecisionReplyResult
    public var traces: [Wire.TraceRecord]?

    public init(
      result: DecisionReplyResult,
      traces: [Wire.TraceRecord]? = nil
    ) {
      self.result = result
      self.traces = traces
    }
  }

  public struct DecisionReplyResult: Codable, Hashable, Sendable {
    public var model: String
    public var answers: [String: DecisionAnswer]
    public var usage: DecisionReplyResultUsage?
    public var questions: [DecisionQuestionView]?

    public init(
      model: String,
      answers: [String: DecisionAnswer],
      usage: DecisionReplyResultUsage? = nil,
      questions: [DecisionQuestionView]? = nil
    ) {
      self.model = model
      self.answers = answers
      self.usage = usage
      self.questions = questions
    }
  }

  public struct DecisionReplyResultUsage: Codable, Hashable, Sendable {
    public var inputTokens: Double
    public var outputTokens: Double
    public var costUsd: Double?
    public var estimated: Bool?

    public init(
      inputTokens: Double,
      outputTokens: Double,
      costUsd: Double? = nil,
      estimated: Bool? = nil
    ) {
      self.inputTokens = inputTokens
      self.outputTokens = outputTokens
      self.costUsd = costUsd
      self.estimated = estimated
    }
  }

  public struct DecisionStanding: Codable, Hashable, Sendable {
    public var isReady: Bool
    public var isInvalid: Bool
    public var note: String?

    public init(
      isReady: Bool,
      isInvalid: Bool,
      note: String? = nil
    ) {
      self.isReady = isReady
      self.isInvalid = isInvalid
      self.note = note
    }
  }

  public struct DecisionStateRead: Codable, Hashable, Sendable {
    public var kind: DecisionStateReadKind
    public var bytes: Double

    public init(
      kind: DecisionStateReadKind,
      bytes: Double
    ) {
      self.kind = kind
      self.bytes = bytes
    }
  }

  public enum DecisionStateReadKind: RawRepresentable, Codable, Hashable, Sendable {
    case value
    case invalid
    case null
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "value": self = .value
      case "invalid": self = .invalid
      case "null": self = .null
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .value: "value"
      case .invalid: "invalid"
      case .null: "null"
      case .unknown(let value): value
      }
    }
  }

  public enum DecisionStatus: RawRepresentable, Codable, Hashable, Sendable {
    case idle
    case error
    case done
    case deciding
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "idle": self = .idle
      case "error": self = .error
      case "done": self = .done
      case "deciding": self = .deciding
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .idle: "idle"
      case .error: "error"
      case .done: "done"
      case .deciding: "deciding"
      case .unknown(let value): value
      }
    }
  }

  public struct DocumentGroup: Codable, Hashable, Sendable {
    public var source: String
    public var label: String
    public var documents: [AddedWords]
    public var shown: [AddedWords]
    public var more: String?

    public init(
      source: String,
      label: String,
      documents: [AddedWords],
      shown: [AddedWords],
      more: String? = nil
    ) {
      self.source = source
      self.label = label
      self.documents = documents
      self.shown = shown
      self.more = more
    }
  }

  public struct DocumentsRead: Codable, Hashable, Sendable {
    public var isInvalid: Bool
    public var count: Int
    public var requests: Double
    public var issue: String?

    public init(
      isInvalid: Bool,
      count: Int,
      requests: Double,
      issue: String? = nil
    ) {
      self.isInvalid = isInvalid
      self.count = count
      self.requests = requests
      self.issue = issue
    }
  }

  public struct DocumentsStanding: Codable, Hashable, Sendable {
    public var isReady: Bool
    public var note: String

    public init(
      isReady: Bool,
      note: String
    ) {
      self.isReady = isReady
      self.note = note
    }
  }

  public enum Does: RawRepresentable, Codable, Hashable, Sendable {
    case start
    case end
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "start": self = .start
      case "end": self = .end
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .start: "start"
      case .end: "end"
      case .unknown(let value): value
      }
    }
  }

  public enum Doing: RawRepresentable, Codable, Hashable, Sendable {
    case thinking
    case tool
    case other
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "thinking": self = .thinking
      case "tool": self = .tool
      case "other": self = .other
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .thinking: "thinking"
      case .tool: "tool"
      case .other: "other"
      case .unknown(let value): value
      }
    }
  }

  public struct DroppedImages: Codable, Hashable, Sendable {
    public var images: [String: DecisionAsset]
    public var state: JSONObject

    public init(
      images: [String: DecisionAsset],
      state: JSONObject
    ) {
      self.images = images
      self.state = state
    }
  }

  public struct DroppedImagesFiles: Codable, Hashable, Sendable {
    public var file: ClientFile
    public var image: DecisionAsset

    public init(
      file: ClientFile,
      image: DecisionAsset
    ) {
      self.file = file
      self.image = image
    }
  }

  public struct DroppedImagesHeld: Codable, Hashable, Sendable {
    public var images: [String: DecisionAsset]
    public var host: [String: DecisionAsset]?
    public var state: JSONObject

    public init(
      images: [String: DecisionAsset],
      host: [String: DecisionAsset]? = nil,
      state: JSONObject
    ) {
      self.images = images
      self.host = host
      self.state = state
    }
  }

  public struct EmbedOptions: Codable, Hashable, Sendable {
    public var model: String?
    public var task: EmbedOptionsTask?

    public init(
      model: String? = nil,
      task: EmbedOptionsTask? = nil
    ) {
      self.model = model
      self.task = task
    }
  }

  public enum EmbedOptionsTask: RawRepresentable, Codable, Hashable, Sendable {
    case document
    case query
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "document": self = .document
      case "query": self = .query
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .document: "document"
      case .query: "query"
      case .unknown(let value): value
      }
    }
  }

  public struct EmbeddingFields: Codable, Hashable, Sendable {
    public var text: String
    public var media: [EmbeddingMediaPart]

    public init(
      text: String,
      media: [EmbeddingMediaPart]
    ) {
      self.text = text
      self.media = media
    }
  }

  public struct EmbeddingIndex: Codable, Hashable, Sendable {
    public var inputs: [EmbeddingInput]
    public var vectors: [[Double]]
    public var model: String
    public var usage: EmbeddingUsage?
    public var requests: Double

    public init(
      inputs: [EmbeddingInput],
      vectors: [[Double]],
      model: String,
      usage: EmbeddingUsage? = nil,
      requests: Double
    ) {
      self.inputs = inputs
      self.vectors = vectors
      self.model = model
      self.usage = usage
      self.requests = requests
    }
  }

  public enum EmbeddingIndexStatus: RawRepresentable, Codable, Hashable, Sendable {
    case idle
    case error
    case done
    case indexing
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "idle": self = .idle
      case "error": self = .error
      case "done": self = .done
      case "indexing": self = .indexing
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .idle: "idle"
      case .error: "error"
      case .done: "done"
      case .indexing: "indexing"
      case .unknown(let value): value
      }
    }
  }

  public enum EmbeddingInput: Codable, Hashable, Sendable {
    case text(String)
    case object(EmbeddingInputObject)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode(EmbeddingInputObject.self) { self = .object(read); return }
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

  /// Told apart by `reason`.
  public enum EmbeddingInputCheck: Codable, Hashable, Sendable {
    case request(EmbeddingInputCheckRequest)
    case unreadable(EmbeddingInputCheckUnreadable)
    case tooManyInputs(EmbeddingInputCheckTooManyInputs)
    case refusedInput(EmbeddingInputCheckRefusedInput)
    case attachments(EmbeddingInputCheckAttachments)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "reason" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decodeIfPresent(String.self, forKey: .key) {
      case nil: self = .request(try EmbeddingInputCheckRequest(from: decoder))
      case "invalid_json", "no_inputs": self = .unreadable(try EmbeddingInputCheckUnreadable(from: decoder))
      case "too_many_inputs": self = .tooManyInputs(try EmbeddingInputCheckTooManyInputs(from: decoder))
      case "empty_input", "text_off": self = .refusedInput(try EmbeddingInputCheckRefusedInput(from: decoder))
      case "attachments": self = .attachments(try EmbeddingInputCheckAttachments(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .request(let value):
        try value.encode(to: encoder)
      case .unreadable(let value):
        try value.encode(to: encoder)
      case .tooManyInputs(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("too_many_inputs", forKey: .key)
        try value.encode(to: encoder)
      case .refusedInput(let value):
        try value.encode(to: encoder)
      case .attachments(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("attachments", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var ok: Bool? {
      switch self {
      case .request(let value): value.ok
      case .unreadable(let value): value.ok
      case .tooManyInputs(let value): value.ok
      case .refusedInput(let value): value.ok
      case .attachments(let value): value.ok
      case .unknown: nil
      }
    }
  }

  public struct EmbeddingInputCheckAttachments: Codable, Hashable, Sendable {
    public var ok: Bool
    public var issues: [AttachmentValidationIssue]
    public var inputs: [EmbeddingInput]

    public init(
      ok: Bool,
      issues: [AttachmentValidationIssue],
      inputs: [EmbeddingInput]
    ) {
      self.ok = ok
      self.issues = issues
      self.inputs = inputs
    }
  }

  public struct EmbeddingInputCheckRefusedInput: Codable, Hashable, Sendable {
    public var ok: Bool
    public var reason: RefusedInputReason
    public var index: Int
    public var inputs: [EmbeddingInput]

    public init(
      ok: Bool,
      reason: RefusedInputReason,
      index: Int,
      inputs: [EmbeddingInput]
    ) {
      self.ok = ok
      self.reason = reason
      self.index = index
      self.inputs = inputs
    }
  }

  public struct EmbeddingInputCheckRequest: Codable, Hashable, Sendable {
    public var ok: Bool
    public var inputs: [EmbeddingInput]

    public init(
      ok: Bool,
      inputs: [EmbeddingInput]
    ) {
      self.ok = ok
      self.inputs = inputs
    }
  }

  public struct EmbeddingInputCheckTooManyInputs: Codable, Hashable, Sendable {
    public var ok: Bool
    public var max: Double
    public var inputs: [EmbeddingInput]

    public init(
      ok: Bool,
      max: Double,
      inputs: [EmbeddingInput]
    ) {
      self.ok = ok
      self.max = max
      self.inputs = inputs
    }
  }

  public struct EmbeddingInputCheckUnreadable: Codable, Hashable, Sendable {
    public var ok: Bool
    public var reason: UnreadableReason

    public init(
      ok: Bool,
      reason: UnreadableReason
    ) {
      self.ok = ok
      self.reason = reason
    }
  }

  public struct EmbeddingInputObject: Codable, Hashable, Sendable {
    public var parts: [EmbeddingPart]

    public init(
      parts: [EmbeddingPart]
    ) {
      self.parts = parts
    }
  }

  public struct EmbeddingInterface: Codable, Hashable, Sendable {
    public var type: String
    public var identity: Wire.TranscriptionIdentity
    public var inputs: EmbeddingRules
    public var observability: Observability?

    public init(
      type: String = "embedding",
      identity: Wire.TranscriptionIdentity,
      inputs: EmbeddingRules,
      observability: Observability? = nil
    ) {
      self.type = type
      self.identity = identity
      self.inputs = inputs
      self.observability = observability
    }
  }

  public struct EmbeddingMatch: Codable, Hashable, Sendable {
    public var index: Int
    public var score: Double

    public init(
      index: Int,
      score: Double
    ) {
      self.index = index
      self.score = score
    }
  }

  /// Told apart by `type`.
  public enum EmbeddingMediaPart: Codable, Hashable, Sendable {
    case media(Wire.LiveClientMessageVideo)
    case mediaRef(EmbeddingPartMediaRef)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "media": self = .media(try Wire.LiveClientMessageVideo(from: decoder))
      case "media-ref": self = .mediaRef(try EmbeddingPartMediaRef(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .media(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media", forKey: .key)
        try value.encode(to: encoder)
      case .mediaRef(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media-ref", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var mimeType: String? {
      switch self {
      case .media(let value): value.mimeType
      case .mediaRef(let value): value.mimeType
      case .unknown(let value): value["mimeType"]?.string
      }
    }
  }

  /// Told apart by `type`.
  public enum EmbeddingPart: Codable, Hashable, Sendable {
    case text(Wire.UserTextPartText)
    case media(Wire.LiveClientMessageVideo)
    case mediaRef(EmbeddingPartMediaRef)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try Wire.UserTextPartText(from: decoder))
      case "media": self = .media(try Wire.LiveClientMessageVideo(from: decoder))
      case "media-ref": self = .mediaRef(try EmbeddingPartMediaRef(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .media(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media", forKey: .key)
        try value.encode(to: encoder)
      case .mediaRef(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("media-ref", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct EmbeddingPartMediaRef: Codable, Hashable, Sendable {
    public var mimeType: String
    public var uri: String

    public init(
      mimeType: String,
      uri: String
    ) {
      self.mimeType = mimeType
      self.uri = uri
    }
  }

  public struct EmbeddingReply: Codable, Hashable, Sendable {
    public var result: EmbeddingResult
    public var traces: [Wire.TraceRecord]?

    public init(
      result: EmbeddingResult,
      traces: [Wire.TraceRecord]? = nil
    ) {
      self.result = result
      self.traces = traces
    }
  }

  public struct EmbeddingResult: Codable, Hashable, Sendable {
    public var model: String
    public var embeddings: [EmbeddingVector]
    public var usage: EmbeddingUsage?

    public init(
      model: String,
      embeddings: [EmbeddingVector],
      usage: EmbeddingUsage? = nil
    ) {
      self.model = model
      self.embeddings = embeddings
      self.usage = usage
    }
  }

  public struct EmbeddingRules: Codable, Hashable, Sendable {
    public var text: Bool
    public var attachments: Wire.Voice?
    public var maxFiles: Int?
    public var maxBytes: Double?
    public var maxTurnBytes: Double?
    public var limitsByMime: [String: Double]?
    public var maxInputs: Double?
    public var perInput: [PerInput]?

    public init(
      text: Bool,
      attachments: Wire.Voice? = nil,
      maxFiles: Int? = nil,
      maxBytes: Double? = nil,
      maxTurnBytes: Double? = nil,
      limitsByMime: [String: Double]? = nil,
      maxInputs: Double? = nil,
      perInput: [PerInput]? = nil
    ) {
      self.text = text
      self.attachments = attachments
      self.maxFiles = maxFiles
      self.maxBytes = maxBytes
      self.maxTurnBytes = maxTurnBytes
      self.limitsByMime = limitsByMime
      self.maxInputs = maxInputs
      self.perInput = perInput
    }
  }

  public struct EmbeddingSpace: Codable, Hashable, Sendable {
    public var documents: [SpaceDocument]
    public var clusters: [SpaceCluster]
    public var links: [SpaceLink]
    public var threshold: Double
    public var basis: SpaceBasis
    public var dimensions: Double

    public init(
      documents: [SpaceDocument],
      clusters: [SpaceCluster],
      links: [SpaceLink],
      threshold: Double,
      basis: SpaceBasis,
      dimensions: Double
    ) {
      self.documents = documents
      self.clusters = clusters
      self.links = links
      self.threshold = threshold
      self.basis = basis
      self.dimensions = dimensions
    }
  }

  public enum EmbeddingSplit: Codable, Hashable, Sendable {
    case text(EmbeddingSplitText)
    case object(EmbeddingSplitObject)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(EmbeddingSplitText.self) { self = .text(read); return }
      if let read = try? value.decode(EmbeddingSplitObject.self) { self = .object(read); return }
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

  public struct EmbeddingSplitObject: Codable, Hashable, Sendable {
    public var separator: String

    public init(
      separator: String
    ) {
      self.separator = separator
    }
  }

  public enum EmbeddingSplitText: RawRepresentable, Codable, Hashable, Sendable {
    case whole
    case lines
    case paragraphs
    case commas
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "whole": self = .whole
      case "lines": self = .lines
      case "paragraphs": self = .paragraphs
      case "commas": self = .commas
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .whole: "whole"
      case .lines: "lines"
      case .paragraphs: "paragraphs"
      case .commas: "commas"
      case .unknown(let value): value
      }
    }
  }

  public enum EmbeddingStatus: RawRepresentable, Codable, Hashable, Sendable {
    case idle
    case error
    case done
    case embedding
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "idle": self = .idle
      case "error": self = .error
      case "done": self = .done
      case "embedding": self = .embedding
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .idle: "idle"
      case .error: "error"
      case .done: "done"
      case .embedding: "embedding"
      case .unknown(let value): value
      }
    }
  }

  public struct EmbeddingUsage: Codable, Hashable, Sendable {
    public var inputTokens: Double?
    public var costUsd: Double?
    public var estimated: Bool?

    public init(
      inputTokens: Double? = nil,
      costUsd: Double? = nil,
      estimated: Bool? = nil
    ) {
      self.inputTokens = inputTokens
      self.costUsd = costUsd
      self.estimated = estimated
    }
  }

  public struct EmbeddingVector: Codable, Hashable, Sendable {
    public var index: Int
    public var values: [Double]
    public var dimensions: Double

    public init(
      index: Int,
      values: [Double],
      dimensions: Double
    ) {
      self.index = index
      self.values = values
      self.dimensions = dimensions
    }
  }

  public struct FieldLabel: Codable, Hashable, Sendable {
    public var label: String
    public var unit: String?

    public init(
      label: String,
      unit: String? = nil
    ) {
      self.label = label
      self.unit = unit
    }
  }

  public struct FilterTraceTree: Codable, Hashable, Sendable {
    public var nodes: [TraceNode]
    public var matches: Double

    public init(
      nodes: [TraceNode],
      matches: Double
    ) {
      self.nodes = nodes
      self.matches = matches
    }
  }

  public enum Flag: RawRepresentable, Codable, Hashable, Sendable {
    case isTrue
    case isFalse
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "isTrue": self = .isTrue
      case "isFalse": self = .isFalse
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .isTrue: "isTrue"
      case .isFalse: "isFalse"
      case .unknown(let value): value
      }
    }
  }

  public enum From: RawRepresentable, Codable, Hashable, Sendable {
    case failure
    case notice
    case hold
    case problems
    case nothing
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "failure": self = .failure
      case "notice": self = .notice
      case "hold": self = .hold
      case "problems": self = .problems
      case "nothing": self = .nothing
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .failure: "failure"
      case .notice: "notice"
      case .hold: "hold"
      case .problems: "problems"
      case .nothing: "nothing"
      case .unknown(let value): value
      }
    }
  }

  public struct Gate: Codable, Hashable, Sendable {
    public var tool: String
    public var permission: Wire.Permission?
    public var summary: String?
    public var request: String?
    public var access: Wire.Access?
    public var preparedArguments: JSONObject?
    public var kind: String
    public var authChallenge: Wire.AuthChallenge

    public init(
      tool: String,
      permission: Wire.Permission? = nil,
      summary: String? = nil,
      request: String? = nil,
      access: Wire.Access? = nil,
      preparedArguments: JSONObject? = nil,
      kind: String = "auth",
      authChallenge: Wire.AuthChallenge
    ) {
      self.tool = tool
      self.permission = permission
      self.summary = summary
      self.request = request
      self.access = access
      self.preparedArguments = preparedArguments
      self.kind = kind
      self.authChallenge = authChallenge
    }
  }

  public struct GateRows: Codable, Hashable, Sendable {
    public var approvals: [ApprovalRow]
    public var signIns: [SignInRow]

    public init(
      approvals: [ApprovalRow],
      signIns: [SignInRow]
    ) {
      self.approvals = approvals
      self.signIns = signIns
    }
  }

  public struct GatedToolContext: Codable, Hashable, Sendable {
    public var operationId: String?
    public var name: String
    public var callId: String
    public var arguments: JSONObject
    public var reasoning: [Wire.Reasoning]?
    public var gateKind: Wire.GateKind
    public var permission: Wire.Permission?
    public var summary: String?
    public var auth: ToolGateAuth?

    public init(
      operationId: String? = nil,
      name: String,
      callId: String,
      arguments: JSONObject,
      reasoning: [Wire.Reasoning]? = nil,
      gateKind: Wire.GateKind,
      permission: Wire.Permission? = nil,
      summary: String? = nil,
      auth: ToolGateAuth? = nil
    ) {
      self.operationId = operationId
      self.name = name
      self.callId = callId
      self.arguments = arguments
      self.reasoning = reasoning
      self.gateKind = gateKind
      self.permission = permission
      self.summary = summary
      self.auth = auth
    }
  }

  /// Told apart by `decision`.
  public enum GatedToolContinue: Codable, Hashable, Sendable {
    case deny
    case approve(GatedToolContinueApprove)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "decision" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "deny": self = .deny
      case "approve": self = .approve(try GatedToolContinueApprove(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .deny:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("deny", forKey: .key)
      case .approve(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("approve", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct GatedToolContinueApprove: Codable, Hashable, Sendable {
    public var secret: String?
    public var page: PagePart?
    public var sessionPermissions: [String]

    public init(
      secret: String? = nil,
      page: PagePart? = nil,
      sessionPermissions: [String]
    ) {
      self.secret = secret
      self.page = page
      self.sessionPermissions = sessionPermissions
    }
  }

  public struct GenerationSelection: Codable, Hashable, Sendable {
    public var model: String?
    public var effort: String?

    public init(
      model: String? = nil,
      effort: String? = nil
    ) {
      self.model = model
      self.effort = effort
    }
  }

  public struct HitLineHit: Codable, Hashable, Sendable {
    public var count: Int
    public var ruleLabel: String
    public var severityLabel: String

    public init(
      count: Int,
      ruleLabel: String,
      severityLabel: String
    ) {
      self.count = count
      self.ruleLabel = ruleLabel
      self.severityLabel = severityLabel
    }
  }

  public struct HostCallFailure: Codable, Hashable, Sendable {
    public var title: String
    public var description: String?

    public init(
      title: String,
      description: String? = nil
    ) {
      self.title = title
      self.description = description
    }
  }

  public struct HostCallStanding: Codable, Hashable, Sendable {
    public var status: HostCallStatus
    public var label: String
    public var tone: HostCallTone
    public var isSettled: Bool
    public var isWaiting: Bool

    public init(
      status: HostCallStatus,
      label: String,
      tone: HostCallTone,
      isSettled: Bool,
      isWaiting: Bool
    ) {
      self.status = status
      self.label = label
      self.tone = tone
      self.isSettled = isSettled
      self.isWaiting = isWaiting
    }
  }

  public struct HostCallState: Codable, Hashable, Sendable {
    public var call: ToolCall?
    public var failure: ClientFailure?
    public var isRunning: Bool

    public init(
      call: ToolCall?,
      failure: ClientFailure?,
      isRunning: Bool
    ) {
      self.call = call
      self.failure = failure
      self.isRunning = isRunning
    }

    private enum CodingKeys: String, CodingKey {
      case call, failure, isRunning
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.call = try values.decode(ToolCall?.self, forKey: .call)
      self.failure = try values.decode(ClientFailure?.self, forKey: .failure)
      self.isRunning = try values.decode(Bool.self, forKey: .isRunning)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(call, forKey: .call)
      try values.encode(failure, forKey: .failure)
      try values.encode(isRunning, forKey: .isRunning)
    }
  }

  public enum HostCallStatus: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case running
    case gate
    case background
    case complete
    case cancel
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "running": self = .running
      case "gate": self = .gate
      case "background": self = .background
      case "complete": self = .complete
      case "cancel": self = .cancel
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .running: "running"
      case .gate: "gate"
      case .background: "background"
      case .complete: "complete"
      case .cancel: "cancel"
      case .unknown(let value): value
      }
    }
  }

  public enum HostCallTone: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case warning
    case accent
    case success
    case neutral
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "warning": self = .warning
      case "accent": self = .accent
      case "success": self = .success
      case "neutral": self = .neutral
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .warning: "warning"
      case .accent: "accent"
      case .success: "success"
      case .neutral: "neutral"
      case .unknown(let value): value
      }
    }
  }

  public struct HostConsole: Codable, Hashable, Sendable {
    public var tool: HostToolView?
    public var text: String
    public var shown: TheoremHostCall?
    public var earlier: [TheoremHostCall]

    public init(
      tool: HostToolView? = nil,
      text: String,
      shown: TheoremHostCall?,
      earlier: [TheoremHostCall]
    ) {
      self.tool = tool
      self.text = text
      self.shown = shown
      self.earlier = earlier
    }

    private enum CodingKeys: String, CodingKey {
      case tool, text, shown, earlier
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.tool = try values.decodeIfPresent(HostToolView.self, forKey: .tool)
      self.text = try values.decode(String.self, forKey: .text)
      self.shown = try values.decode(TheoremHostCall?.self, forKey: .shown)
      self.earlier = try values.decode([TheoremHostCall].self, forKey: .earlier)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(tool, forKey: .tool)
      try values.encode(text, forKey: .text)
      try values.encode(shown, forKey: .shown)
      try values.encode(earlier, forKey: .earlier)
    }
  }

  public struct HostError: Codable, Hashable, Sendable {
    public var kind: Wire.FailureKind
    public var publicMessage: String?
    public var internalMessage: String?
    public var copy: Wire.ErrorCopy?
    public var name: String
    public var message: String
    public var stack: String?
    public var cause: JSONValue?

    public init(
      kind: Wire.FailureKind,
      publicMessage: String? = nil,
      internalMessage: String? = nil,
      copy: Wire.ErrorCopy? = nil,
      name: String,
      message: String,
      stack: String? = nil,
      cause: JSONValue? = nil
    ) {
      self.kind = kind
      self.publicMessage = publicMessage
      self.internalMessage = internalMessage
      self.copy = copy
      self.name = name
      self.message = message
      self.stack = stack
      self.cause = cause
    }

    private enum CodingKeys: String, CodingKey {
      case kind, publicMessage, internalMessage, copy, name, message, stack, cause
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(Wire.FailureKind.self, forKey: .kind)
      self.publicMessage = try values.decodeIfPresent(String.self, forKey: .publicMessage)
      self.internalMessage = try values.decodeIfPresent(String.self, forKey: .internalMessage)
      self.copy = try values.decodeIfPresent(Wire.ErrorCopy.self, forKey: .copy)
      self.name = try values.decode(String.self, forKey: .name)
      self.message = try values.decode(String.self, forKey: .message)
      self.stack = try values.decodeIfPresent(String.self, forKey: .stack)
      self.cause = values.contains(.cause) ? try values.decode(JSONValue.self, forKey: .cause) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encodeIfPresent(publicMessage, forKey: .publicMessage)
      try values.encodeIfPresent(internalMessage, forKey: .internalMessage)
      try values.encodeIfPresent(copy, forKey: .copy)
      try values.encode(name, forKey: .name)
      try values.encode(message, forKey: .message)
      try values.encodeIfPresent(stack, forKey: .stack)
      try values.encodeIfPresent(cause, forKey: .cause)
    }
  }

  public struct HostInterface: Codable, Hashable, Sendable {
    public var type: String
    public var id: String
    public var tools: [HostToolView]
    public var observability: Observability?

    public init(
      type: String = "host",
      id: String,
      tools: [HostToolView],
      observability: Observability? = nil
    ) {
      self.type = type
      self.id = id
      self.tools = tools
      self.observability = observability
    }
  }

  public struct HostToolView: Codable, Hashable, Sendable {
    public var name: String
    public var description: String
    public var kind: HostToolViewKind
    public var access: Wire.Access
    public var permission: Wire.Permission
    public var inputSchema: JSONObject
    public var outputSchema: JSONObject

    public init(
      name: String,
      description: String,
      kind: HostToolViewKind,
      access: Wire.Access,
      permission: Wire.Permission,
      inputSchema: JSONObject,
      outputSchema: JSONObject
    ) {
      self.name = name
      self.description = description
      self.kind = kind
      self.access = access
      self.permission = permission
      self.inputSchema = inputSchema
      self.outputSchema = outputSchema
    }
  }

  public enum HostToolViewKind: RawRepresentable, Codable, Hashable, Sendable {
    case function
    case agent
    case http
    case mcp
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "function": self = .function
      case "agent": self = .agent
      case "http": self = .http
      case "mcp": self = .mcp
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .function: "function"
      case .agent: "agent"
      case .http: "http"
      case .mcp: "mcp"
      case .unknown(let value): value
      }
    }
  }

  public struct ImageField: Codable, Hashable, Sendable {
    public var key: String
    public var reference: String

    public init(
      key: String,
      reference: String
    ) {
      self.key = key
      self.reference = reference
    }
  }

  public struct IndexProgress: Codable, Hashable, Sendable {
    public var done: Double
    public var total: Double

    public init(
      done: Double,
      total: Double
    ) {
      self.done = done
      self.total = total
    }
  }

  public enum IndexState: RawRepresentable, Codable, Hashable, Sendable {
    case model
    case fresh
    case stale
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "model": self = .model
      case "fresh": self = .fresh
      case "stale": self = .stale
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .model: "model"
      case .fresh: "fresh"
      case .stale: "stale"
      case .unknown(let value): value
      }
    }
  }

  public enum InkWaveDriver: RawRepresentable, Codable, Hashable, Sendable {
    case input
    case idle
    case tool
    case working
    case output
    case connecting
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "input": self = .input
      case "idle": self = .idle
      case "tool": self = .tool
      case "working": self = .working
      case "output": self = .output
      case "connecting": self = .connecting
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .input: "input"
      case .idle: "idle"
      case .tool: "tool"
      case .working: "working"
      case .output: "output"
      case .connecting: "connecting"
      case .unknown(let value): value
      }
    }
  }

  public enum InkWaveStatus: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case working
    case ready
    case disconnected
    case connecting
    case reconnecting
    case listening
    case speaking
    case connected
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "working": self = .working
      case "ready": self = .ready
      case "disconnected": self = .disconnected
      case "connecting": self = .connecting
      case "reconnecting": self = .reconnecting
      case "listening": self = .listening
      case "speaking": self = .speaking
      case "connected": self = .connected
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .working: "working"
      case .ready: "ready"
      case .disconnected: "disconnected"
      case .connecting: "connecting"
      case .reconnecting: "reconnecting"
      case .listening: "listening"
      case .speaking: "speaking"
      case .connected: "connected"
      case .unknown(let value): value
      }
    }
  }

  public struct Input: Codable, Hashable, Sendable {
    public var text: String?
    public var voice: [Wire.Attachment]?
    public var parts: [Wire.UserPart]?
    public var attachments: [Wire.Attachment]?
    public var answers: Answers?

    public init(
      text: String? = nil,
      voice: [Wire.Attachment]? = nil,
      parts: [Wire.UserPart]? = nil,
      attachments: [Wire.Attachment]? = nil,
      answers: Answers? = nil
    ) {
      self.text = text
      self.voice = voice
      self.parts = parts
      self.attachments = attachments
      self.answers = answers
    }
  }

  /// Told apart by `type`.
  public enum InteractionPart: Codable, Hashable, Sendable {
    case text(ToolOutputPartText)
    case file(Wire.HistoryMessagePartFile)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try ToolOutputPartText(from: decoder))
      case "image", "audio", "video", "document": self = .file(try Wire.HistoryMessagePartFile(from: decoder))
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

  public enum InterfaceStatus: RawRepresentable, Codable, Hashable, Sendable {
    case loading
    case error
    case ready
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "loading": self = .loading
      case "error": self = .error
      case "ready": self = .ready
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .loading: "loading"
      case .error: "error"
      case .ready: "ready"
      case .unknown(let value): value
      }
    }
  }

  public enum Is: Codable, Hashable, Sendable {
    case text(String)
    case number(Double)
    case bool(Bool)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(String.self) { self = .text(read); return }
      if let read = try? value.decode(Double.self) { self = .number(read); return }
      if let read = try? value.decode(Bool.self) { self = .bool(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .text(let read): try value.encode(read)
      case .number(let read): try value.encode(read)
      case .bool(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct IsEditableMessage: Codable, Hashable, Sendable {
    public var draft: UserTurnDraft

    public init(
      draft: UserTurnDraft
    ) {
      self.draft = draft
    }
  }

  public struct KeptOutgoingState: Codable, Hashable, Sendable {
    public var outgoing: [OutgoingMessage]

    public init(
      outgoing: [OutgoingMessage]
    ) {
      self.outgoing = outgoing
    }
  }

  public struct KeptPendingState: Codable, Hashable, Sendable {
    public var pendingMessages: [ComposerPendingMessage]

    public init(
      pendingMessages: [ComposerPendingMessage]
    ) {
      self.pendingMessages = pendingMessages
    }
  }

  public struct Labels: Codable, Hashable, Sendable {
    public var providerDecisionFailed: String?
    public var providerDecisionUnavailable: String?
    public var providerDecisionModelMissing: String?
    public var providerDecisionEnded: String?
    public var providerDecisionImagesOff: String?
    public var providerBudgetExhausted: String?
    public var providerAdapterVersion: String?
    public var providerAdapterMethods: String?
    public var providerAdapterSchemas: String?
    public var providerFallbackSlot: String?
    public var providerModelFallbackSlot: String?
    public var providerHostModel: String?
    public var turnMediaRefusedImage: String?
    public var turnMediaRefusedVideo: String?
    public var turnMediaRefusedFile: String?
    public var turnMediaRefusedTool: String?
    public var providerTurnProfile: String?
    public var providerModelBindingMissing: String?
    public var providerSessionClosed: String?
    public var providerSettledCall: String?
    public var providerSessionUnavailable: String?
    public var providerLiveInput: String?
    public var providerToolCancelMissing: String?
    public var providerKernelGate: String?
    public var providerEventInvalid: String?
    public var providerResponseIdentity: String?
    public var providerCredentialResolution: String?
    public var providerCredentialShape: String?
    public var providerStoredContinuation: String?
    public var providerContinuationMismatch: String?
    public var providerContinuationContract: String?
    public var providerStatelessHistory: String?
    public var providerEventsAfterCompletion: String?
    public var providerDuplicateCall: String?
    public var providerToolCancelLive: String?
    public var providerCompleteUnavailable: String?
    public var providerParallelTools: String?
    public var providerBindingIdentity: String?
    public var providerProfileType: String?
    public var providerEventType: String?
    public var providerFeature: String?
    public var providerInputKind: String?
    public var providerOutputKind: String?
    public var providerBuiltin: String?
    public var providerCredentialMissing: String?
    public var providerProfileConfiguration: String?
    public var continueInstruction: String?
    public var canaryBindNote: String?
    public var userDataNote: String?
    public var contextNote: String?
    public var taintBlocked: String?
    public var taintConfirm: String?
    public var taintReasonSteered: String?
    public var taintReasonTainted: String?
    public var taintDestinationBlocked: String?
    public var taintDestinationConfirm: String?
    public var advisoryNoticeElevated: String?
    public var advisoryNoticeHigh: String?
    public var advisoryGuidance: String?
    public var textTooLong: String?
    public var attachmentsTooManyFiles: String?
    public var attachmentsTooManyOfKind: String?
    public var attachmentsFileTooLarge: String?
    public var attachmentsTurnTooLarge: String?
    public var attachmentsNotAccepted: String?
    public var attachmentsMimeNotAllowed: String?
    public var attachmentsLimitsUnconfigured: String?
    public var quotaExhausted: String?
    public var quotaBusy: String?
    public var requestRefused: String?
    public var errorConfig: String?
    public var errorRequest: String?
    public var errorConflict: String?
    public var errorNotFound: String?
    public var errorInput: String?
    public var errorAction: String?
    public var errorAuth: String?
    public var errorRateLimit: String?
    public var errorBusy: String?
    public var errorUnsupported: String?
    public var errorUnavailable: String?
    public var errorBadResponse: String?
    public var errorNetwork: String?
    public var errorTimeout: String?
    public var errorSafety: String?
    public var errorBlocked: String?
    public var errorDeclined: String?
    public var errorFailed: String?
    public var errorCancelled: String?
    public var errorInternal: String?
    public var repairDefaultGuidance: String?
    public var repairItemsGuidance: String?
    public var repairItemsInstructions: String?
    public var repairAnswerTool: String?
    public var repairRewriteUnreadable: String?
    public var repairCutOffGuidance: String?
    public var repairReplyCutOff: String?
    public var repairCallCutOff: String?
    public var repairCallCutOffGuidance: String?
    public var repairNothingWritten: String?
    public var repairNothingWrittenGuidance: String?
    public var resumePartialReply: String?
    public var resumeReplyContinued: String?
    public var repairPromptHeader: String?
    public var repairPromptIntro: String?
    public var repairPromptInstructions: String?
    public var repairHistoryHeading: String?
    public var repairSectionPreviousOutput: String?
    public var repairSectionValidatorRejection: String?
    public var repairSectionRepairGuidance: String?
    public var repairSectionInstructions: String?
    public var turnLastStep: String?
    public var structuredAnswerTool: String?
    public var structuredAnswerMissing: String?
    public var structuredCutOff: String?
    public var structuredNotJson: String?
    public var compactionRequest: String?
    public var compactionProviderRequest: String?
    public var compactionToolCall: String?
    public var compactionToolResult: String?
    public var compactionToolFiles: String?
    public var decisionBoxImage: String?
    public var detectBlocked: String?
    public var detectCallBlocked: String?
    public var detectOutputBlocked: String?
    public var detectShownBlocked: String?
    public var detectHintIds: String?
    public var detectHintFinancial: String?
    public var detectHintNetwork: String?
    public var detectHintCredentials: String?
    public var detectHintEmail: String?
    public var detectHintPhone: String?
    public var detectHintBankAccount: String?
    public var detectHintInjection: String?
    public var detectHintCanaryLeak: String?
    public var detectHintPromptLeak: String?
    public var detectHintMarkerLeak: String?
    public var detectHintUngivenImages: String?
    public var detectHintUngivenLinks: String?
    public var detectHintToolLeak: String?
    public var detectHintOwn: String?
    public var egressDefaultRepairGuidance: String?
    public var egressRefusal: String?
    public var egressRefusalCut: String?
    public var egressRejection: String?
    public var egressRejectionFound: String?
    public var egressHintUnscannable: String?
    public var egressHintProviderToolLeak: String?
    public var thoughtOmittedImage: String?
    public var thoughtOmittedLink: String?
    public var thoughtOmittedInstructions: String?
    public var sessionAbandonGated: String?
    public var sessionGateLapsed: String?
    public var sessionToolDenied: String?
    public var sessionToolAborted: String?
    public var sessionSaidBeforeResult: String?
    public var sessionSignIn: String?
    public var signInLink: String?
    public var signInPending: String?
    public var signInDone: String?
    public var signInDeclined: String?
    public var signInExpired: String?
    public var signInOutOfScope: String?
    public var sessionGateExpired: String?
    public var sessionAnswersClosed: String?
    public var sessionProviderStateUnowned: String?
    public var sessionConversationUnknown: String?
    public var sessionFull: String?
    public var sessionBusy: String?
    public var sessionTurnEnded: String?
    public var sessionReplyUnreachable: String?
    public var sessionReplyLost: String?
    public var sessionSendInterrupted: String?
    public var sessionGatePending: String?
    public var sessionPartSkipped: String?
    public var sessionAppOutdated: String?
    public var liveSessionEnded: String?
    public var voiceUnsupported: String?
    public var voicePermission: String?
    public var voiceUnavailable: String?
    public var voiceFailed: String?
    public var voiceEmpty: String?
    public var stopCancelled: String?
    public var stopInterrupted: String?
    public var stopLength: String?
    public var stopFiltered: String?
    public var stopProviderError: String?
    public var stopStreamIncomplete: String?
    public var stopStepLimit: String?
    public var stopAnswerMissing: String?
    public var composerModel: String?
    public var composerEffort: String?
    public var toolAwaitingUser: String?
    public var askAgentDecides: String?
    public var askSomethingElse: String?
    public var askHard: String?
    public var askSoft: String?
    public var askFiles: String?
    public var askScale: String?
    public var askDateRange: String?
    public var askSkipped: String?
    public var askAnswer: String?
    public var askUnknownRef: String?
    public var askKindTextarea: String?
    public var askKindSelect: String?
    public var askKindScale: String?
    public var askKindNumber: String?
    public var askKindDate: String?
    public var askKindRanking: String?
    public var askKindAllocation: String?
    public var askKindConstraintList: String?
    public var askKindMediaUpload: String?
    public var askWrittenOption: String?
    public var askRefOption: String?
    public var askQuestionsField: String?
    public var askFieldTitle: String?
    public var askFieldPrompt: String?
    public var askFieldSubmitLabel: String?
    public var askFieldQuestionId: String?
    public var askFieldQuestionLabel: String?
    public var askFieldQuestionDescription: String?
    public var askFieldOptions: String?
    public var askFieldOptionId: String?
    public var askFieldOptionLabel: String?
    public var askFieldOptionDescription: String?
    public var askFieldRef: String?
    public var askFieldRefKind: String?
    public var askFieldRefId: String?
    public var askFieldTextareaPlaceholder: String?
    public var askFieldMultiple: String?
    public var askFieldMinLabel: String?
    public var askFieldMaxLabel: String?
    public var askFieldNumberMin: String?
    public var askFieldNumberMax: String?
    public var askFieldNumberStep: String?
    public var askFieldNumberPlaceholder: String?
    public var askFieldDateMin: String?
    public var askFieldDateMax: String?
    public var askFieldRange: String?
    public var askFieldTotal: String?
    public var askFieldAllocationStep: String?
    public var askFieldSlots: String?
    public var askFieldUploadMin: String?
    public var askFieldUploadMax: String?
    public var toolCompletedHidden: String?
    public var toolMediaNotKept: String?
    public var toolT2LoaderNeedsSnapshot: String?
    public var toolT2LoaderShape: String?
    public var toolT2LoaderOutputInvalid: String?
    public var toolExecutionUncertain: String?
    public var toolInputInvalid: String?
    public var toolInputHostFields: String?
    public var toolSameCall: String?
    public var toolFailing: String?
    public var toolHookFailed: String?
    public var toolInputInvalidAfterMutate: String?
    public var toolOutputInvalidAfterMutate: String?
    public var toolHandlerNoOutput: String?
    public var toolDidNotRun: String?
    public var toolUnreachable: String?
    public var toolPageNoAnswer: String?
    public var toolPageTimedOut: String?
    public var toolOutputInvalid: String?
    public var toolNotLoadedT2: String?
    public var toolWaitUnknown: String?
    public var toolAfterUnknown: String?
    public var toolWaitCycle: String?
    public var toolAfterField: String?
    public var toolReplacesField: String?
    public var toolReplacesUnknown: String?
    public var toolRenderableNumber: String?
    public var toolBackgroundField: String?
    public var toolBackgroundStarted: String?
    public var toolLateResult: String?
    public var toolNotVisible: String?
    public var toolBuiltinNotEnabled: String?
    public var toolProviderNative: String?
    public var toolNotRegistered: String?
    public var toolBuiltinNeedsSnapshot: String?
    public var toolNotAllowed: String?
    public var toolNotEligible: String?
    public var toolNotOffered: String?
    public var toolUnsupportedType: String?
    public var toolAgentCallLimit: String?
    public var toolAgentFailed: String?
    public var toolActivityFailed: String?
    public var protocolNotServed: String?
    public var protocolProfileType: String?
    public var protocolOptions: String?
    public var protocolOptionClash: String?
    public var protocolBaseOptions: String?
    public var protocolIdClash: String?
    public var protocolWsHeaders: String?
    public var protocolBuiltinUnwritten: String?
    public var protocolProviderMissing: String?
    public var protocolConnection: String?
    public var protocolPartSchema: String?
    public var protocolPartInvalid: String?
    public var protocolKeyInvalid: String?
    public var protocolNoKey: String?
    public var protocolReplyShape: String?
    public var protocolEndpointUrl: String?
    public var protocolEndpointHost: String?
    public var protocolHttp: String?
    public var protocolNoOperation: String?
    public var protocolDefinition: String?
    public var protocolProviderIdClash: String?
    public var protocolHistoryNeeded: String?

    public init(
      providerDecisionFailed: String? = nil,
      providerDecisionUnavailable: String? = nil,
      providerDecisionModelMissing: String? = nil,
      providerDecisionEnded: String? = nil,
      providerDecisionImagesOff: String? = nil,
      providerBudgetExhausted: String? = nil,
      providerAdapterVersion: String? = nil,
      providerAdapterMethods: String? = nil,
      providerAdapterSchemas: String? = nil,
      providerFallbackSlot: String? = nil,
      providerModelFallbackSlot: String? = nil,
      providerHostModel: String? = nil,
      turnMediaRefusedImage: String? = nil,
      turnMediaRefusedVideo: String? = nil,
      turnMediaRefusedFile: String? = nil,
      turnMediaRefusedTool: String? = nil,
      providerTurnProfile: String? = nil,
      providerModelBindingMissing: String? = nil,
      providerSessionClosed: String? = nil,
      providerSettledCall: String? = nil,
      providerSessionUnavailable: String? = nil,
      providerLiveInput: String? = nil,
      providerToolCancelMissing: String? = nil,
      providerKernelGate: String? = nil,
      providerEventInvalid: String? = nil,
      providerResponseIdentity: String? = nil,
      providerCredentialResolution: String? = nil,
      providerCredentialShape: String? = nil,
      providerStoredContinuation: String? = nil,
      providerContinuationMismatch: String? = nil,
      providerContinuationContract: String? = nil,
      providerStatelessHistory: String? = nil,
      providerEventsAfterCompletion: String? = nil,
      providerDuplicateCall: String? = nil,
      providerToolCancelLive: String? = nil,
      providerCompleteUnavailable: String? = nil,
      providerParallelTools: String? = nil,
      providerBindingIdentity: String? = nil,
      providerProfileType: String? = nil,
      providerEventType: String? = nil,
      providerFeature: String? = nil,
      providerInputKind: String? = nil,
      providerOutputKind: String? = nil,
      providerBuiltin: String? = nil,
      providerCredentialMissing: String? = nil,
      providerProfileConfiguration: String? = nil,
      continueInstruction: String? = nil,
      canaryBindNote: String? = nil,
      userDataNote: String? = nil,
      contextNote: String? = nil,
      taintBlocked: String? = nil,
      taintConfirm: String? = nil,
      taintReasonSteered: String? = nil,
      taintReasonTainted: String? = nil,
      taintDestinationBlocked: String? = nil,
      taintDestinationConfirm: String? = nil,
      advisoryNoticeElevated: String? = nil,
      advisoryNoticeHigh: String? = nil,
      advisoryGuidance: String? = nil,
      textTooLong: String? = nil,
      attachmentsTooManyFiles: String? = nil,
      attachmentsTooManyOfKind: String? = nil,
      attachmentsFileTooLarge: String? = nil,
      attachmentsTurnTooLarge: String? = nil,
      attachmentsNotAccepted: String? = nil,
      attachmentsMimeNotAllowed: String? = nil,
      attachmentsLimitsUnconfigured: String? = nil,
      quotaExhausted: String? = nil,
      quotaBusy: String? = nil,
      requestRefused: String? = nil,
      errorConfig: String? = nil,
      errorRequest: String? = nil,
      errorConflict: String? = nil,
      errorNotFound: String? = nil,
      errorInput: String? = nil,
      errorAction: String? = nil,
      errorAuth: String? = nil,
      errorRateLimit: String? = nil,
      errorBusy: String? = nil,
      errorUnsupported: String? = nil,
      errorUnavailable: String? = nil,
      errorBadResponse: String? = nil,
      errorNetwork: String? = nil,
      errorTimeout: String? = nil,
      errorSafety: String? = nil,
      errorBlocked: String? = nil,
      errorDeclined: String? = nil,
      errorFailed: String? = nil,
      errorCancelled: String? = nil,
      errorInternal: String? = nil,
      repairDefaultGuidance: String? = nil,
      repairItemsGuidance: String? = nil,
      repairItemsInstructions: String? = nil,
      repairAnswerTool: String? = nil,
      repairRewriteUnreadable: String? = nil,
      repairCutOffGuidance: String? = nil,
      repairReplyCutOff: String? = nil,
      repairCallCutOff: String? = nil,
      repairCallCutOffGuidance: String? = nil,
      repairNothingWritten: String? = nil,
      repairNothingWrittenGuidance: String? = nil,
      resumePartialReply: String? = nil,
      resumeReplyContinued: String? = nil,
      repairPromptHeader: String? = nil,
      repairPromptIntro: String? = nil,
      repairPromptInstructions: String? = nil,
      repairHistoryHeading: String? = nil,
      repairSectionPreviousOutput: String? = nil,
      repairSectionValidatorRejection: String? = nil,
      repairSectionRepairGuidance: String? = nil,
      repairSectionInstructions: String? = nil,
      turnLastStep: String? = nil,
      structuredAnswerTool: String? = nil,
      structuredAnswerMissing: String? = nil,
      structuredCutOff: String? = nil,
      structuredNotJson: String? = nil,
      compactionRequest: String? = nil,
      compactionProviderRequest: String? = nil,
      compactionToolCall: String? = nil,
      compactionToolResult: String? = nil,
      compactionToolFiles: String? = nil,
      decisionBoxImage: String? = nil,
      detectBlocked: String? = nil,
      detectCallBlocked: String? = nil,
      detectOutputBlocked: String? = nil,
      detectShownBlocked: String? = nil,
      detectHintIds: String? = nil,
      detectHintFinancial: String? = nil,
      detectHintNetwork: String? = nil,
      detectHintCredentials: String? = nil,
      detectHintEmail: String? = nil,
      detectHintPhone: String? = nil,
      detectHintBankAccount: String? = nil,
      detectHintInjection: String? = nil,
      detectHintCanaryLeak: String? = nil,
      detectHintPromptLeak: String? = nil,
      detectHintMarkerLeak: String? = nil,
      detectHintUngivenImages: String? = nil,
      detectHintUngivenLinks: String? = nil,
      detectHintToolLeak: String? = nil,
      detectHintOwn: String? = nil,
      egressDefaultRepairGuidance: String? = nil,
      egressRefusal: String? = nil,
      egressRefusalCut: String? = nil,
      egressRejection: String? = nil,
      egressRejectionFound: String? = nil,
      egressHintUnscannable: String? = nil,
      egressHintProviderToolLeak: String? = nil,
      thoughtOmittedImage: String? = nil,
      thoughtOmittedLink: String? = nil,
      thoughtOmittedInstructions: String? = nil,
      sessionAbandonGated: String? = nil,
      sessionGateLapsed: String? = nil,
      sessionToolDenied: String? = nil,
      sessionToolAborted: String? = nil,
      sessionSaidBeforeResult: String? = nil,
      sessionSignIn: String? = nil,
      signInLink: String? = nil,
      signInPending: String? = nil,
      signInDone: String? = nil,
      signInDeclined: String? = nil,
      signInExpired: String? = nil,
      signInOutOfScope: String? = nil,
      sessionGateExpired: String? = nil,
      sessionAnswersClosed: String? = nil,
      sessionProviderStateUnowned: String? = nil,
      sessionConversationUnknown: String? = nil,
      sessionFull: String? = nil,
      sessionBusy: String? = nil,
      sessionTurnEnded: String? = nil,
      sessionReplyUnreachable: String? = nil,
      sessionReplyLost: String? = nil,
      sessionSendInterrupted: String? = nil,
      sessionGatePending: String? = nil,
      sessionPartSkipped: String? = nil,
      sessionAppOutdated: String? = nil,
      liveSessionEnded: String? = nil,
      voiceUnsupported: String? = nil,
      voicePermission: String? = nil,
      voiceUnavailable: String? = nil,
      voiceFailed: String? = nil,
      voiceEmpty: String? = nil,
      stopCancelled: String? = nil,
      stopInterrupted: String? = nil,
      stopLength: String? = nil,
      stopFiltered: String? = nil,
      stopProviderError: String? = nil,
      stopStreamIncomplete: String? = nil,
      stopStepLimit: String? = nil,
      stopAnswerMissing: String? = nil,
      composerModel: String? = nil,
      composerEffort: String? = nil,
      toolAwaitingUser: String? = nil,
      askAgentDecides: String? = nil,
      askSomethingElse: String? = nil,
      askHard: String? = nil,
      askSoft: String? = nil,
      askFiles: String? = nil,
      askScale: String? = nil,
      askDateRange: String? = nil,
      askSkipped: String? = nil,
      askAnswer: String? = nil,
      askUnknownRef: String? = nil,
      askKindTextarea: String? = nil,
      askKindSelect: String? = nil,
      askKindScale: String? = nil,
      askKindNumber: String? = nil,
      askKindDate: String? = nil,
      askKindRanking: String? = nil,
      askKindAllocation: String? = nil,
      askKindConstraintList: String? = nil,
      askKindMediaUpload: String? = nil,
      askWrittenOption: String? = nil,
      askRefOption: String? = nil,
      askQuestionsField: String? = nil,
      askFieldTitle: String? = nil,
      askFieldPrompt: String? = nil,
      askFieldSubmitLabel: String? = nil,
      askFieldQuestionId: String? = nil,
      askFieldQuestionLabel: String? = nil,
      askFieldQuestionDescription: String? = nil,
      askFieldOptions: String? = nil,
      askFieldOptionId: String? = nil,
      askFieldOptionLabel: String? = nil,
      askFieldOptionDescription: String? = nil,
      askFieldRef: String? = nil,
      askFieldRefKind: String? = nil,
      askFieldRefId: String? = nil,
      askFieldTextareaPlaceholder: String? = nil,
      askFieldMultiple: String? = nil,
      askFieldMinLabel: String? = nil,
      askFieldMaxLabel: String? = nil,
      askFieldNumberMin: String? = nil,
      askFieldNumberMax: String? = nil,
      askFieldNumberStep: String? = nil,
      askFieldNumberPlaceholder: String? = nil,
      askFieldDateMin: String? = nil,
      askFieldDateMax: String? = nil,
      askFieldRange: String? = nil,
      askFieldTotal: String? = nil,
      askFieldAllocationStep: String? = nil,
      askFieldSlots: String? = nil,
      askFieldUploadMin: String? = nil,
      askFieldUploadMax: String? = nil,
      toolCompletedHidden: String? = nil,
      toolMediaNotKept: String? = nil,
      toolT2LoaderNeedsSnapshot: String? = nil,
      toolT2LoaderShape: String? = nil,
      toolT2LoaderOutputInvalid: String? = nil,
      toolExecutionUncertain: String? = nil,
      toolInputInvalid: String? = nil,
      toolInputHostFields: String? = nil,
      toolSameCall: String? = nil,
      toolFailing: String? = nil,
      toolHookFailed: String? = nil,
      toolInputInvalidAfterMutate: String? = nil,
      toolOutputInvalidAfterMutate: String? = nil,
      toolHandlerNoOutput: String? = nil,
      toolDidNotRun: String? = nil,
      toolUnreachable: String? = nil,
      toolPageNoAnswer: String? = nil,
      toolPageTimedOut: String? = nil,
      toolOutputInvalid: String? = nil,
      toolNotLoadedT2: String? = nil,
      toolWaitUnknown: String? = nil,
      toolAfterUnknown: String? = nil,
      toolWaitCycle: String? = nil,
      toolAfterField: String? = nil,
      toolReplacesField: String? = nil,
      toolReplacesUnknown: String? = nil,
      toolRenderableNumber: String? = nil,
      toolBackgroundField: String? = nil,
      toolBackgroundStarted: String? = nil,
      toolLateResult: String? = nil,
      toolNotVisible: String? = nil,
      toolBuiltinNotEnabled: String? = nil,
      toolProviderNative: String? = nil,
      toolNotRegistered: String? = nil,
      toolBuiltinNeedsSnapshot: String? = nil,
      toolNotAllowed: String? = nil,
      toolNotEligible: String? = nil,
      toolNotOffered: String? = nil,
      toolUnsupportedType: String? = nil,
      toolAgentCallLimit: String? = nil,
      toolAgentFailed: String? = nil,
      toolActivityFailed: String? = nil,
      protocolNotServed: String? = nil,
      protocolProfileType: String? = nil,
      protocolOptions: String? = nil,
      protocolOptionClash: String? = nil,
      protocolBaseOptions: String? = nil,
      protocolIdClash: String? = nil,
      protocolWsHeaders: String? = nil,
      protocolBuiltinUnwritten: String? = nil,
      protocolProviderMissing: String? = nil,
      protocolConnection: String? = nil,
      protocolPartSchema: String? = nil,
      protocolPartInvalid: String? = nil,
      protocolKeyInvalid: String? = nil,
      protocolNoKey: String? = nil,
      protocolReplyShape: String? = nil,
      protocolEndpointUrl: String? = nil,
      protocolEndpointHost: String? = nil,
      protocolHttp: String? = nil,
      protocolNoOperation: String? = nil,
      protocolDefinition: String? = nil,
      protocolProviderIdClash: String? = nil,
      protocolHistoryNeeded: String? = nil
    ) {
      self.providerDecisionFailed = providerDecisionFailed
      self.providerDecisionUnavailable = providerDecisionUnavailable
      self.providerDecisionModelMissing = providerDecisionModelMissing
      self.providerDecisionEnded = providerDecisionEnded
      self.providerDecisionImagesOff = providerDecisionImagesOff
      self.providerBudgetExhausted = providerBudgetExhausted
      self.providerAdapterVersion = providerAdapterVersion
      self.providerAdapterMethods = providerAdapterMethods
      self.providerAdapterSchemas = providerAdapterSchemas
      self.providerFallbackSlot = providerFallbackSlot
      self.providerModelFallbackSlot = providerModelFallbackSlot
      self.providerHostModel = providerHostModel
      self.turnMediaRefusedImage = turnMediaRefusedImage
      self.turnMediaRefusedVideo = turnMediaRefusedVideo
      self.turnMediaRefusedFile = turnMediaRefusedFile
      self.turnMediaRefusedTool = turnMediaRefusedTool
      self.providerTurnProfile = providerTurnProfile
      self.providerModelBindingMissing = providerModelBindingMissing
      self.providerSessionClosed = providerSessionClosed
      self.providerSettledCall = providerSettledCall
      self.providerSessionUnavailable = providerSessionUnavailable
      self.providerLiveInput = providerLiveInput
      self.providerToolCancelMissing = providerToolCancelMissing
      self.providerKernelGate = providerKernelGate
      self.providerEventInvalid = providerEventInvalid
      self.providerResponseIdentity = providerResponseIdentity
      self.providerCredentialResolution = providerCredentialResolution
      self.providerCredentialShape = providerCredentialShape
      self.providerStoredContinuation = providerStoredContinuation
      self.providerContinuationMismatch = providerContinuationMismatch
      self.providerContinuationContract = providerContinuationContract
      self.providerStatelessHistory = providerStatelessHistory
      self.providerEventsAfterCompletion = providerEventsAfterCompletion
      self.providerDuplicateCall = providerDuplicateCall
      self.providerToolCancelLive = providerToolCancelLive
      self.providerCompleteUnavailable = providerCompleteUnavailable
      self.providerParallelTools = providerParallelTools
      self.providerBindingIdentity = providerBindingIdentity
      self.providerProfileType = providerProfileType
      self.providerEventType = providerEventType
      self.providerFeature = providerFeature
      self.providerInputKind = providerInputKind
      self.providerOutputKind = providerOutputKind
      self.providerBuiltin = providerBuiltin
      self.providerCredentialMissing = providerCredentialMissing
      self.providerProfileConfiguration = providerProfileConfiguration
      self.continueInstruction = continueInstruction
      self.canaryBindNote = canaryBindNote
      self.userDataNote = userDataNote
      self.contextNote = contextNote
      self.taintBlocked = taintBlocked
      self.taintConfirm = taintConfirm
      self.taintReasonSteered = taintReasonSteered
      self.taintReasonTainted = taintReasonTainted
      self.taintDestinationBlocked = taintDestinationBlocked
      self.taintDestinationConfirm = taintDestinationConfirm
      self.advisoryNoticeElevated = advisoryNoticeElevated
      self.advisoryNoticeHigh = advisoryNoticeHigh
      self.advisoryGuidance = advisoryGuidance
      self.textTooLong = textTooLong
      self.attachmentsTooManyFiles = attachmentsTooManyFiles
      self.attachmentsTooManyOfKind = attachmentsTooManyOfKind
      self.attachmentsFileTooLarge = attachmentsFileTooLarge
      self.attachmentsTurnTooLarge = attachmentsTurnTooLarge
      self.attachmentsNotAccepted = attachmentsNotAccepted
      self.attachmentsMimeNotAllowed = attachmentsMimeNotAllowed
      self.attachmentsLimitsUnconfigured = attachmentsLimitsUnconfigured
      self.quotaExhausted = quotaExhausted
      self.quotaBusy = quotaBusy
      self.requestRefused = requestRefused
      self.errorConfig = errorConfig
      self.errorRequest = errorRequest
      self.errorConflict = errorConflict
      self.errorNotFound = errorNotFound
      self.errorInput = errorInput
      self.errorAction = errorAction
      self.errorAuth = errorAuth
      self.errorRateLimit = errorRateLimit
      self.errorBusy = errorBusy
      self.errorUnsupported = errorUnsupported
      self.errorUnavailable = errorUnavailable
      self.errorBadResponse = errorBadResponse
      self.errorNetwork = errorNetwork
      self.errorTimeout = errorTimeout
      self.errorSafety = errorSafety
      self.errorBlocked = errorBlocked
      self.errorDeclined = errorDeclined
      self.errorFailed = errorFailed
      self.errorCancelled = errorCancelled
      self.errorInternal = errorInternal
      self.repairDefaultGuidance = repairDefaultGuidance
      self.repairItemsGuidance = repairItemsGuidance
      self.repairItemsInstructions = repairItemsInstructions
      self.repairAnswerTool = repairAnswerTool
      self.repairRewriteUnreadable = repairRewriteUnreadable
      self.repairCutOffGuidance = repairCutOffGuidance
      self.repairReplyCutOff = repairReplyCutOff
      self.repairCallCutOff = repairCallCutOff
      self.repairCallCutOffGuidance = repairCallCutOffGuidance
      self.repairNothingWritten = repairNothingWritten
      self.repairNothingWrittenGuidance = repairNothingWrittenGuidance
      self.resumePartialReply = resumePartialReply
      self.resumeReplyContinued = resumeReplyContinued
      self.repairPromptHeader = repairPromptHeader
      self.repairPromptIntro = repairPromptIntro
      self.repairPromptInstructions = repairPromptInstructions
      self.repairHistoryHeading = repairHistoryHeading
      self.repairSectionPreviousOutput = repairSectionPreviousOutput
      self.repairSectionValidatorRejection = repairSectionValidatorRejection
      self.repairSectionRepairGuidance = repairSectionRepairGuidance
      self.repairSectionInstructions = repairSectionInstructions
      self.turnLastStep = turnLastStep
      self.structuredAnswerTool = structuredAnswerTool
      self.structuredAnswerMissing = structuredAnswerMissing
      self.structuredCutOff = structuredCutOff
      self.structuredNotJson = structuredNotJson
      self.compactionRequest = compactionRequest
      self.compactionProviderRequest = compactionProviderRequest
      self.compactionToolCall = compactionToolCall
      self.compactionToolResult = compactionToolResult
      self.compactionToolFiles = compactionToolFiles
      self.decisionBoxImage = decisionBoxImage
      self.detectBlocked = detectBlocked
      self.detectCallBlocked = detectCallBlocked
      self.detectOutputBlocked = detectOutputBlocked
      self.detectShownBlocked = detectShownBlocked
      self.detectHintIds = detectHintIds
      self.detectHintFinancial = detectHintFinancial
      self.detectHintNetwork = detectHintNetwork
      self.detectHintCredentials = detectHintCredentials
      self.detectHintEmail = detectHintEmail
      self.detectHintPhone = detectHintPhone
      self.detectHintBankAccount = detectHintBankAccount
      self.detectHintInjection = detectHintInjection
      self.detectHintCanaryLeak = detectHintCanaryLeak
      self.detectHintPromptLeak = detectHintPromptLeak
      self.detectHintMarkerLeak = detectHintMarkerLeak
      self.detectHintUngivenImages = detectHintUngivenImages
      self.detectHintUngivenLinks = detectHintUngivenLinks
      self.detectHintToolLeak = detectHintToolLeak
      self.detectHintOwn = detectHintOwn
      self.egressDefaultRepairGuidance = egressDefaultRepairGuidance
      self.egressRefusal = egressRefusal
      self.egressRefusalCut = egressRefusalCut
      self.egressRejection = egressRejection
      self.egressRejectionFound = egressRejectionFound
      self.egressHintUnscannable = egressHintUnscannable
      self.egressHintProviderToolLeak = egressHintProviderToolLeak
      self.thoughtOmittedImage = thoughtOmittedImage
      self.thoughtOmittedLink = thoughtOmittedLink
      self.thoughtOmittedInstructions = thoughtOmittedInstructions
      self.sessionAbandonGated = sessionAbandonGated
      self.sessionGateLapsed = sessionGateLapsed
      self.sessionToolDenied = sessionToolDenied
      self.sessionToolAborted = sessionToolAborted
      self.sessionSaidBeforeResult = sessionSaidBeforeResult
      self.sessionSignIn = sessionSignIn
      self.signInLink = signInLink
      self.signInPending = signInPending
      self.signInDone = signInDone
      self.signInDeclined = signInDeclined
      self.signInExpired = signInExpired
      self.signInOutOfScope = signInOutOfScope
      self.sessionGateExpired = sessionGateExpired
      self.sessionAnswersClosed = sessionAnswersClosed
      self.sessionProviderStateUnowned = sessionProviderStateUnowned
      self.sessionConversationUnknown = sessionConversationUnknown
      self.sessionFull = sessionFull
      self.sessionBusy = sessionBusy
      self.sessionTurnEnded = sessionTurnEnded
      self.sessionReplyUnreachable = sessionReplyUnreachable
      self.sessionReplyLost = sessionReplyLost
      self.sessionSendInterrupted = sessionSendInterrupted
      self.sessionGatePending = sessionGatePending
      self.sessionPartSkipped = sessionPartSkipped
      self.sessionAppOutdated = sessionAppOutdated
      self.liveSessionEnded = liveSessionEnded
      self.voiceUnsupported = voiceUnsupported
      self.voicePermission = voicePermission
      self.voiceUnavailable = voiceUnavailable
      self.voiceFailed = voiceFailed
      self.voiceEmpty = voiceEmpty
      self.stopCancelled = stopCancelled
      self.stopInterrupted = stopInterrupted
      self.stopLength = stopLength
      self.stopFiltered = stopFiltered
      self.stopProviderError = stopProviderError
      self.stopStreamIncomplete = stopStreamIncomplete
      self.stopStepLimit = stopStepLimit
      self.stopAnswerMissing = stopAnswerMissing
      self.composerModel = composerModel
      self.composerEffort = composerEffort
      self.toolAwaitingUser = toolAwaitingUser
      self.askAgentDecides = askAgentDecides
      self.askSomethingElse = askSomethingElse
      self.askHard = askHard
      self.askSoft = askSoft
      self.askFiles = askFiles
      self.askScale = askScale
      self.askDateRange = askDateRange
      self.askSkipped = askSkipped
      self.askAnswer = askAnswer
      self.askUnknownRef = askUnknownRef
      self.askKindTextarea = askKindTextarea
      self.askKindSelect = askKindSelect
      self.askKindScale = askKindScale
      self.askKindNumber = askKindNumber
      self.askKindDate = askKindDate
      self.askKindRanking = askKindRanking
      self.askKindAllocation = askKindAllocation
      self.askKindConstraintList = askKindConstraintList
      self.askKindMediaUpload = askKindMediaUpload
      self.askWrittenOption = askWrittenOption
      self.askRefOption = askRefOption
      self.askQuestionsField = askQuestionsField
      self.askFieldTitle = askFieldTitle
      self.askFieldPrompt = askFieldPrompt
      self.askFieldSubmitLabel = askFieldSubmitLabel
      self.askFieldQuestionId = askFieldQuestionId
      self.askFieldQuestionLabel = askFieldQuestionLabel
      self.askFieldQuestionDescription = askFieldQuestionDescription
      self.askFieldOptions = askFieldOptions
      self.askFieldOptionId = askFieldOptionId
      self.askFieldOptionLabel = askFieldOptionLabel
      self.askFieldOptionDescription = askFieldOptionDescription
      self.askFieldRef = askFieldRef
      self.askFieldRefKind = askFieldRefKind
      self.askFieldRefId = askFieldRefId
      self.askFieldTextareaPlaceholder = askFieldTextareaPlaceholder
      self.askFieldMultiple = askFieldMultiple
      self.askFieldMinLabel = askFieldMinLabel
      self.askFieldMaxLabel = askFieldMaxLabel
      self.askFieldNumberMin = askFieldNumberMin
      self.askFieldNumberMax = askFieldNumberMax
      self.askFieldNumberStep = askFieldNumberStep
      self.askFieldNumberPlaceholder = askFieldNumberPlaceholder
      self.askFieldDateMin = askFieldDateMin
      self.askFieldDateMax = askFieldDateMax
      self.askFieldRange = askFieldRange
      self.askFieldTotal = askFieldTotal
      self.askFieldAllocationStep = askFieldAllocationStep
      self.askFieldSlots = askFieldSlots
      self.askFieldUploadMin = askFieldUploadMin
      self.askFieldUploadMax = askFieldUploadMax
      self.toolCompletedHidden = toolCompletedHidden
      self.toolMediaNotKept = toolMediaNotKept
      self.toolT2LoaderNeedsSnapshot = toolT2LoaderNeedsSnapshot
      self.toolT2LoaderShape = toolT2LoaderShape
      self.toolT2LoaderOutputInvalid = toolT2LoaderOutputInvalid
      self.toolExecutionUncertain = toolExecutionUncertain
      self.toolInputInvalid = toolInputInvalid
      self.toolInputHostFields = toolInputHostFields
      self.toolSameCall = toolSameCall
      self.toolFailing = toolFailing
      self.toolHookFailed = toolHookFailed
      self.toolInputInvalidAfterMutate = toolInputInvalidAfterMutate
      self.toolOutputInvalidAfterMutate = toolOutputInvalidAfterMutate
      self.toolHandlerNoOutput = toolHandlerNoOutput
      self.toolDidNotRun = toolDidNotRun
      self.toolUnreachable = toolUnreachable
      self.toolPageNoAnswer = toolPageNoAnswer
      self.toolPageTimedOut = toolPageTimedOut
      self.toolOutputInvalid = toolOutputInvalid
      self.toolNotLoadedT2 = toolNotLoadedT2
      self.toolWaitUnknown = toolWaitUnknown
      self.toolAfterUnknown = toolAfterUnknown
      self.toolWaitCycle = toolWaitCycle
      self.toolAfterField = toolAfterField
      self.toolReplacesField = toolReplacesField
      self.toolReplacesUnknown = toolReplacesUnknown
      self.toolRenderableNumber = toolRenderableNumber
      self.toolBackgroundField = toolBackgroundField
      self.toolBackgroundStarted = toolBackgroundStarted
      self.toolLateResult = toolLateResult
      self.toolNotVisible = toolNotVisible
      self.toolBuiltinNotEnabled = toolBuiltinNotEnabled
      self.toolProviderNative = toolProviderNative
      self.toolNotRegistered = toolNotRegistered
      self.toolBuiltinNeedsSnapshot = toolBuiltinNeedsSnapshot
      self.toolNotAllowed = toolNotAllowed
      self.toolNotEligible = toolNotEligible
      self.toolNotOffered = toolNotOffered
      self.toolUnsupportedType = toolUnsupportedType
      self.toolAgentCallLimit = toolAgentCallLimit
      self.toolAgentFailed = toolAgentFailed
      self.toolActivityFailed = toolActivityFailed
      self.protocolNotServed = protocolNotServed
      self.protocolProfileType = protocolProfileType
      self.protocolOptions = protocolOptions
      self.protocolOptionClash = protocolOptionClash
      self.protocolBaseOptions = protocolBaseOptions
      self.protocolIdClash = protocolIdClash
      self.protocolWsHeaders = protocolWsHeaders
      self.protocolBuiltinUnwritten = protocolBuiltinUnwritten
      self.protocolProviderMissing = protocolProviderMissing
      self.protocolConnection = protocolConnection
      self.protocolPartSchema = protocolPartSchema
      self.protocolPartInvalid = protocolPartInvalid
      self.protocolKeyInvalid = protocolKeyInvalid
      self.protocolNoKey = protocolNoKey
      self.protocolReplyShape = protocolReplyShape
      self.protocolEndpointUrl = protocolEndpointUrl
      self.protocolEndpointHost = protocolEndpointHost
      self.protocolHttp = protocolHttp
      self.protocolNoOperation = protocolNoOperation
      self.protocolDefinition = protocolDefinition
      self.protocolProviderIdClash = protocolProviderIdClash
      self.protocolHistoryNeeded = protocolHistoryNeeded
    }

    private enum CodingKeys: String, CodingKey {
      case providerDecisionFailed = "provider.decision_failed"
      case providerDecisionUnavailable = "provider.decision_unavailable"
      case providerDecisionModelMissing = "provider.decision_model_missing"
      case providerDecisionEnded = "provider.decision_ended"
      case providerDecisionImagesOff = "provider.decision_images_off"
      case providerBudgetExhausted = "provider.budget_exhausted"
      case providerAdapterVersion = "provider.adapter_version"
      case providerAdapterMethods = "provider.adapter_methods"
      case providerAdapterSchemas = "provider.adapter_schemas"
      case providerFallbackSlot = "provider.fallback_slot"
      case providerModelFallbackSlot = "provider.model_fallback_slot"
      case providerHostModel = "provider.host_model"
      case turnMediaRefusedImage = "turn.media_refused_image"
      case turnMediaRefusedVideo = "turn.media_refused_video"
      case turnMediaRefusedFile = "turn.media_refused_file"
      case turnMediaRefusedTool = "turn.media_refused_tool"
      case providerTurnProfile = "provider.turn_profile"
      case providerModelBindingMissing = "provider.model_binding_missing"
      case providerSessionClosed = "provider.session_closed"
      case providerSettledCall = "provider.settled_call"
      case providerSessionUnavailable = "provider.session_unavailable"
      case providerLiveInput = "provider.live_input"
      case providerToolCancelMissing = "provider.tool_cancel_missing"
      case providerKernelGate = "provider.kernel_gate"
      case providerEventInvalid = "provider.event_invalid"
      case providerResponseIdentity = "provider.response_identity"
      case providerCredentialResolution = "provider.credential_resolution"
      case providerCredentialShape = "provider.credential_shape"
      case providerStoredContinuation = "provider.stored_continuation"
      case providerContinuationMismatch = "provider.continuation_mismatch"
      case providerContinuationContract = "provider.continuation_contract"
      case providerStatelessHistory = "provider.stateless_history"
      case providerEventsAfterCompletion = "provider.events_after_completion"
      case providerDuplicateCall = "provider.duplicate_call"
      case providerToolCancelLive = "provider.tool_cancel_live"
      case providerCompleteUnavailable = "provider.complete_unavailable"
      case providerParallelTools = "provider.parallel_tools"
      case providerBindingIdentity = "provider.binding_identity"
      case providerProfileType = "provider.profile_type"
      case providerEventType = "provider.event_type"
      case providerFeature = "provider.feature"
      case providerInputKind = "provider.input_kind"
      case providerOutputKind = "provider.output_kind"
      case providerBuiltin = "provider.builtin"
      case providerCredentialMissing = "provider.credential_missing"
      case providerProfileConfiguration = "provider.profile_configuration"
      case continueInstruction = "continue.instruction"
      case canaryBindNote = "canary.bind_note"
      case userDataNote = "user_data.note"
      case contextNote = "context.note"
      case taintBlocked = "taint.blocked"
      case taintConfirm = "taint.confirm"
      case taintReasonSteered = "taint.reason_steered"
      case taintReasonTainted = "taint.reason_tainted"
      case taintDestinationBlocked = "taint.destination_blocked"
      case taintDestinationConfirm = "taint.destination_confirm"
      case advisoryNoticeElevated = "advisory.notice_elevated"
      case advisoryNoticeHigh = "advisory.notice_high"
      case advisoryGuidance = "advisory.guidance"
      case textTooLong = "text.too_long"
      case attachmentsTooManyFiles = "attachments.too_many_files"
      case attachmentsTooManyOfKind = "attachments.too_many_of_kind"
      case attachmentsFileTooLarge = "attachments.file_too_large"
      case attachmentsTurnTooLarge = "attachments.turn_too_large"
      case attachmentsNotAccepted = "attachments.not_accepted"
      case attachmentsMimeNotAllowed = "attachments.mime_not_allowed"
      case attachmentsLimitsUnconfigured = "attachments.limits_unconfigured"
      case quotaExhausted = "quota.exhausted"
      case quotaBusy = "quota.busy"
      case requestRefused = "request.refused"
      case errorConfig = "error.config"
      case errorRequest = "error.request"
      case errorConflict = "error.conflict"
      case errorNotFound = "error.not_found"
      case errorInput = "error.input"
      case errorAction = "error.action"
      case errorAuth = "error.auth"
      case errorRateLimit = "error.rate_limit"
      case errorBusy = "error.busy"
      case errorUnsupported = "error.unsupported"
      case errorUnavailable = "error.unavailable"
      case errorBadResponse = "error.bad_response"
      case errorNetwork = "error.network"
      case errorTimeout = "error.timeout"
      case errorSafety = "error.safety"
      case errorBlocked = "error.blocked"
      case errorDeclined = "error.declined"
      case errorFailed = "error.failed"
      case errorCancelled = "error.cancelled"
      case errorInternal = "error.internal"
      case repairDefaultGuidance = "repair.default_guidance"
      case repairItemsGuidance = "repair.items_guidance"
      case repairItemsInstructions = "repair.items_instructions"
      case repairAnswerTool = "repair.answer_tool"
      case repairRewriteUnreadable = "repair.rewrite_unreadable"
      case repairCutOffGuidance = "repair.cut_off_guidance"
      case repairReplyCutOff = "repair.reply_cut_off"
      case repairCallCutOff = "repair.call_cut_off"
      case repairCallCutOffGuidance = "repair.call_cut_off_guidance"
      case repairNothingWritten = "repair.nothing_written"
      case repairNothingWrittenGuidance = "repair.nothing_written_guidance"
      case resumePartialReply = "resume.partial_reply"
      case resumeReplyContinued = "resume.reply_continued"
      case repairPromptHeader = "repair.prompt_header"
      case repairPromptIntro = "repair.prompt_intro"
      case repairPromptInstructions = "repair.prompt_instructions"
      case repairHistoryHeading = "repair.history_heading"
      case repairSectionPreviousOutput = "repair.section_previous_output"
      case repairSectionValidatorRejection = "repair.section_validator_rejection"
      case repairSectionRepairGuidance = "repair.section_repair_guidance"
      case repairSectionInstructions = "repair.section_instructions"
      case turnLastStep = "turn.last_step"
      case structuredAnswerTool = "structured.answer_tool"
      case structuredAnswerMissing = "structured.answer_missing"
      case structuredCutOff = "structured.cut_off"
      case structuredNotJson = "structured.not_json"
      case compactionRequest = "compaction.request"
      case compactionProviderRequest = "compaction.provider_request"
      case compactionToolCall = "compaction.tool_call"
      case compactionToolResult = "compaction.tool_result"
      case compactionToolFiles = "compaction.tool_files"
      case decisionBoxImage = "decision.box_image"
      case detectBlocked = "detect.blocked"
      case detectCallBlocked = "detect.call_blocked"
      case detectOutputBlocked = "detect.output_blocked"
      case detectShownBlocked = "detect.shown_blocked"
      case detectHintIds = "detect.hint.ids"
      case detectHintFinancial = "detect.hint.financial"
      case detectHintNetwork = "detect.hint.network"
      case detectHintCredentials = "detect.hint.credentials"
      case detectHintEmail = "detect.hint.email"
      case detectHintPhone = "detect.hint.phone"
      case detectHintBankAccount = "detect.hint.bank_account"
      case detectHintInjection = "detect.hint.injection"
      case detectHintCanaryLeak = "detect.hint.canary_leak"
      case detectHintPromptLeak = "detect.hint.prompt_leak"
      case detectHintMarkerLeak = "detect.hint.marker_leak"
      case detectHintUngivenImages = "detect.hint.ungiven_images"
      case detectHintUngivenLinks = "detect.hint.ungiven_links"
      case detectHintToolLeak = "detect.hint.tool_leak"
      case detectHintOwn = "detect.hint.own"
      case egressDefaultRepairGuidance = "egress.default_repair_guidance"
      case egressRefusal = "egress.refusal"
      case egressRefusalCut = "egress.refusal_cut"
      case egressRejection = "egress.rejection"
      case egressRejectionFound = "egress.rejection_found"
      case egressHintUnscannable = "egress.hint_unscannable"
      case egressHintProviderToolLeak = "egress.hint_provider_tool_leak"
      case thoughtOmittedImage = "thought.omitted_image"
      case thoughtOmittedLink = "thought.omitted_link"
      case thoughtOmittedInstructions = "thought.omitted_instructions"
      case sessionAbandonGated = "session.abandon_gated"
      case sessionGateLapsed = "session.gate_lapsed"
      case sessionToolDenied = "session.tool_denied"
      case sessionToolAborted = "session.tool_aborted"
      case sessionSaidBeforeResult = "session.said_before_result"
      case sessionSignIn = "session.sign_in"
      case signInLink = "sign_in.link"
      case signInPending = "sign_in.pending"
      case signInDone = "sign_in.done"
      case signInDeclined = "sign_in.declined"
      case signInExpired = "sign_in.expired"
      case signInOutOfScope = "sign_in.out_of_scope"
      case sessionGateExpired = "session.gate_expired"
      case sessionAnswersClosed = "session.answers_closed"
      case sessionProviderStateUnowned = "session.provider_state_unowned"
      case sessionConversationUnknown = "session.conversation_unknown"
      case sessionFull = "session.full"
      case sessionBusy = "session.busy"
      case sessionTurnEnded = "session.turn_ended"
      case sessionReplyUnreachable = "session.reply_unreachable"
      case sessionReplyLost = "session.reply_lost"
      case sessionSendInterrupted = "session.send_interrupted"
      case sessionGatePending = "session.gate_pending"
      case sessionPartSkipped = "session.part_skipped"
      case sessionAppOutdated = "session.app_outdated"
      case liveSessionEnded = "live.session_ended"
      case voiceUnsupported = "voice.unsupported"
      case voicePermission = "voice.permission"
      case voiceUnavailable = "voice.unavailable"
      case voiceFailed = "voice.failed"
      case voiceEmpty = "voice.empty"
      case stopCancelled = "stop.cancelled"
      case stopInterrupted = "stop.interrupted"
      case stopLength = "stop.length"
      case stopFiltered = "stop.filtered"
      case stopProviderError = "stop.provider_error"
      case stopStreamIncomplete = "stop.stream_incomplete"
      case stopStepLimit = "stop.step_limit"
      case stopAnswerMissing = "stop.answer_missing"
      case composerModel = "composer.model"
      case composerEffort = "composer.effort"
      case toolAwaitingUser = "tool.awaiting_user"
      case askAgentDecides = "ask.agent_decides"
      case askSomethingElse = "ask.something_else"
      case askHard = "ask.hard"
      case askSoft = "ask.soft"
      case askFiles = "ask.files"
      case askScale = "ask.scale"
      case askDateRange = "ask.date_range"
      case askSkipped = "ask.skipped"
      case askAnswer = "ask.answer"
      case askUnknownRef = "ask.unknown_ref"
      case askKindTextarea = "ask.kind_textarea"
      case askKindSelect = "ask.kind_select"
      case askKindScale = "ask.kind_scale"
      case askKindNumber = "ask.kind_number"
      case askKindDate = "ask.kind_date"
      case askKindRanking = "ask.kind_ranking"
      case askKindAllocation = "ask.kind_allocation"
      case askKindConstraintList = "ask.kind_constraint_list"
      case askKindMediaUpload = "ask.kind_media_upload"
      case askWrittenOption = "ask.written_option"
      case askRefOption = "ask.ref_option"
      case askQuestionsField = "ask.questions_field"
      case askFieldTitle = "ask.field_title"
      case askFieldPrompt = "ask.field_prompt"
      case askFieldSubmitLabel = "ask.field_submit_label"
      case askFieldQuestionId = "ask.field_question_id"
      case askFieldQuestionLabel = "ask.field_question_label"
      case askFieldQuestionDescription = "ask.field_question_description"
      case askFieldOptions = "ask.field_options"
      case askFieldOptionId = "ask.field_option_id"
      case askFieldOptionLabel = "ask.field_option_label"
      case askFieldOptionDescription = "ask.field_option_description"
      case askFieldRef = "ask.field_ref"
      case askFieldRefKind = "ask.field_ref_kind"
      case askFieldRefId = "ask.field_ref_id"
      case askFieldTextareaPlaceholder = "ask.field_textarea_placeholder"
      case askFieldMultiple = "ask.field_multiple"
      case askFieldMinLabel = "ask.field_min_label"
      case askFieldMaxLabel = "ask.field_max_label"
      case askFieldNumberMin = "ask.field_number_min"
      case askFieldNumberMax = "ask.field_number_max"
      case askFieldNumberStep = "ask.field_number_step"
      case askFieldNumberPlaceholder = "ask.field_number_placeholder"
      case askFieldDateMin = "ask.field_date_min"
      case askFieldDateMax = "ask.field_date_max"
      case askFieldRange = "ask.field_range"
      case askFieldTotal = "ask.field_total"
      case askFieldAllocationStep = "ask.field_allocation_step"
      case askFieldSlots = "ask.field_slots"
      case askFieldUploadMin = "ask.field_upload_min"
      case askFieldUploadMax = "ask.field_upload_max"
      case toolCompletedHidden = "tool.completed_hidden"
      case toolMediaNotKept = "tool.media_not_kept"
      case toolT2LoaderNeedsSnapshot = "tool.t2_loader_needs_snapshot"
      case toolT2LoaderShape = "tool.t2_loader_shape"
      case toolT2LoaderOutputInvalid = "tool.t2_loader_output_invalid"
      case toolExecutionUncertain = "tool.execution_uncertain"
      case toolInputInvalid = "tool.input_invalid"
      case toolInputHostFields = "tool.input_host_fields"
      case toolSameCall = "tool.same_call"
      case toolFailing = "tool.failing"
      case toolHookFailed = "tool.hook_failed"
      case toolInputInvalidAfterMutate = "tool.input_invalid_after_mutate"
      case toolOutputInvalidAfterMutate = "tool.output_invalid_after_mutate"
      case toolHandlerNoOutput = "tool.handler_no_output"
      case toolDidNotRun = "tool.did_not_run"
      case toolUnreachable = "tool.unreachable"
      case toolPageNoAnswer = "tool.page_no_answer"
      case toolPageTimedOut = "tool.page_timed_out"
      case toolOutputInvalid = "tool.output_invalid"
      case toolNotLoadedT2 = "tool.not_loaded_t2"
      case toolWaitUnknown = "tool.wait_unknown"
      case toolAfterUnknown = "tool.after_unknown"
      case toolWaitCycle = "tool.wait_cycle"
      case toolAfterField = "tool.after_field"
      case toolReplacesField = "tool.replaces_field"
      case toolReplacesUnknown = "tool.replaces_unknown"
      case toolRenderableNumber = "tool.renderable_number"
      case toolBackgroundField = "tool.background_field"
      case toolBackgroundStarted = "tool.background_started"
      case toolLateResult = "tool.late_result"
      case toolNotVisible = "tool.not_visible"
      case toolBuiltinNotEnabled = "tool.builtin_not_enabled"
      case toolProviderNative = "tool.provider_native"
      case toolNotRegistered = "tool.not_registered"
      case toolBuiltinNeedsSnapshot = "tool.builtin_needs_snapshot"
      case toolNotAllowed = "tool.not_allowed"
      case toolNotEligible = "tool.not_eligible"
      case toolNotOffered = "tool.not_offered"
      case toolUnsupportedType = "tool.unsupported_type"
      case toolAgentCallLimit = "tool.agent_call_limit"
      case toolAgentFailed = "tool.agent_failed"
      case toolActivityFailed = "tool.activity_failed"
      case protocolNotServed = "protocol.not_served"
      case protocolProfileType = "protocol.profile_type"
      case protocolOptions = "protocol.options"
      case protocolOptionClash = "protocol.option_clash"
      case protocolBaseOptions = "protocol.base_options"
      case protocolIdClash = "protocol.id_clash"
      case protocolWsHeaders = "protocol.ws_headers"
      case protocolBuiltinUnwritten = "protocol.builtin_unwritten"
      case protocolProviderMissing = "protocol.provider_missing"
      case protocolConnection = "protocol.connection"
      case protocolPartSchema = "protocol.part_schema"
      case protocolPartInvalid = "protocol.part_invalid"
      case protocolKeyInvalid = "protocol.key_invalid"
      case protocolNoKey = "protocol.no_key"
      case protocolReplyShape = "protocol.reply_shape"
      case protocolEndpointUrl = "protocol.endpoint_url"
      case protocolEndpointHost = "protocol.endpoint_host"
      case protocolHttp = "protocol.http"
      case protocolNoOperation = "protocol.no_operation"
      case protocolDefinition = "protocol.definition"
      case protocolProviderIdClash = "protocol.provider_id_clash"
      case protocolHistoryNeeded = "protocol.history_needed"
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.providerDecisionFailed = try values.decodeIfPresent(String.self, forKey: .providerDecisionFailed)
      self.providerDecisionUnavailable = try values.decodeIfPresent(String.self, forKey: .providerDecisionUnavailable)
      self.providerDecisionModelMissing = try values.decodeIfPresent(String.self, forKey: .providerDecisionModelMissing)
      self.providerDecisionEnded = try values.decodeIfPresent(String.self, forKey: .providerDecisionEnded)
      self.providerDecisionImagesOff = try values.decodeIfPresent(String.self, forKey: .providerDecisionImagesOff)
      self.providerBudgetExhausted = try values.decodeIfPresent(String.self, forKey: .providerBudgetExhausted)
      self.providerAdapterVersion = try values.decodeIfPresent(String.self, forKey: .providerAdapterVersion)
      self.providerAdapterMethods = try values.decodeIfPresent(String.self, forKey: .providerAdapterMethods)
      self.providerAdapterSchemas = try values.decodeIfPresent(String.self, forKey: .providerAdapterSchemas)
      self.providerFallbackSlot = try values.decodeIfPresent(String.self, forKey: .providerFallbackSlot)
      self.providerModelFallbackSlot = try values.decodeIfPresent(String.self, forKey: .providerModelFallbackSlot)
      self.providerHostModel = try values.decodeIfPresent(String.self, forKey: .providerHostModel)
      self.turnMediaRefusedImage = try values.decodeIfPresent(String.self, forKey: .turnMediaRefusedImage)
      self.turnMediaRefusedVideo = try values.decodeIfPresent(String.self, forKey: .turnMediaRefusedVideo)
      self.turnMediaRefusedFile = try values.decodeIfPresent(String.self, forKey: .turnMediaRefusedFile)
      self.turnMediaRefusedTool = try values.decodeIfPresent(String.self, forKey: .turnMediaRefusedTool)
      self.providerTurnProfile = try values.decodeIfPresent(String.self, forKey: .providerTurnProfile)
      self.providerModelBindingMissing = try values.decodeIfPresent(String.self, forKey: .providerModelBindingMissing)
      self.providerSessionClosed = try values.decodeIfPresent(String.self, forKey: .providerSessionClosed)
      self.providerSettledCall = try values.decodeIfPresent(String.self, forKey: .providerSettledCall)
      self.providerSessionUnavailable = try values.decodeIfPresent(String.self, forKey: .providerSessionUnavailable)
      self.providerLiveInput = try values.decodeIfPresent(String.self, forKey: .providerLiveInput)
      self.providerToolCancelMissing = try values.decodeIfPresent(String.self, forKey: .providerToolCancelMissing)
      self.providerKernelGate = try values.decodeIfPresent(String.self, forKey: .providerKernelGate)
      self.providerEventInvalid = try values.decodeIfPresent(String.self, forKey: .providerEventInvalid)
      self.providerResponseIdentity = try values.decodeIfPresent(String.self, forKey: .providerResponseIdentity)
      self.providerCredentialResolution = try values.decodeIfPresent(String.self, forKey: .providerCredentialResolution)
      self.providerCredentialShape = try values.decodeIfPresent(String.self, forKey: .providerCredentialShape)
      self.providerStoredContinuation = try values.decodeIfPresent(String.self, forKey: .providerStoredContinuation)
      self.providerContinuationMismatch = try values.decodeIfPresent(String.self, forKey: .providerContinuationMismatch)
      self.providerContinuationContract = try values.decodeIfPresent(String.self, forKey: .providerContinuationContract)
      self.providerStatelessHistory = try values.decodeIfPresent(String.self, forKey: .providerStatelessHistory)
      self.providerEventsAfterCompletion = try values.decodeIfPresent(String.self, forKey: .providerEventsAfterCompletion)
      self.providerDuplicateCall = try values.decodeIfPresent(String.self, forKey: .providerDuplicateCall)
      self.providerToolCancelLive = try values.decodeIfPresent(String.self, forKey: .providerToolCancelLive)
      self.providerCompleteUnavailable = try values.decodeIfPresent(String.self, forKey: .providerCompleteUnavailable)
      self.providerParallelTools = try values.decodeIfPresent(String.self, forKey: .providerParallelTools)
      self.providerBindingIdentity = try values.decodeIfPresent(String.self, forKey: .providerBindingIdentity)
      self.providerProfileType = try values.decodeIfPresent(String.self, forKey: .providerProfileType)
      self.providerEventType = try values.decodeIfPresent(String.self, forKey: .providerEventType)
      self.providerFeature = try values.decodeIfPresent(String.self, forKey: .providerFeature)
      self.providerInputKind = try values.decodeIfPresent(String.self, forKey: .providerInputKind)
      self.providerOutputKind = try values.decodeIfPresent(String.self, forKey: .providerOutputKind)
      self.providerBuiltin = try values.decodeIfPresent(String.self, forKey: .providerBuiltin)
      self.providerCredentialMissing = try values.decodeIfPresent(String.self, forKey: .providerCredentialMissing)
      self.providerProfileConfiguration = try values.decodeIfPresent(String.self, forKey: .providerProfileConfiguration)
      self.continueInstruction = try values.decodeIfPresent(String.self, forKey: .continueInstruction)
      self.canaryBindNote = try values.decodeIfPresent(String.self, forKey: .canaryBindNote)
      self.userDataNote = try values.decodeIfPresent(String.self, forKey: .userDataNote)
      self.contextNote = try values.decodeIfPresent(String.self, forKey: .contextNote)
      self.taintBlocked = try values.decodeIfPresent(String.self, forKey: .taintBlocked)
      self.taintConfirm = try values.decodeIfPresent(String.self, forKey: .taintConfirm)
      self.taintReasonSteered = try values.decodeIfPresent(String.self, forKey: .taintReasonSteered)
      self.taintReasonTainted = try values.decodeIfPresent(String.self, forKey: .taintReasonTainted)
      self.taintDestinationBlocked = try values.decodeIfPresent(String.self, forKey: .taintDestinationBlocked)
      self.taintDestinationConfirm = try values.decodeIfPresent(String.self, forKey: .taintDestinationConfirm)
      self.advisoryNoticeElevated = try values.decodeIfPresent(String.self, forKey: .advisoryNoticeElevated)
      self.advisoryNoticeHigh = try values.decodeIfPresent(String.self, forKey: .advisoryNoticeHigh)
      self.advisoryGuidance = try values.decodeIfPresent(String.self, forKey: .advisoryGuidance)
      self.textTooLong = try values.decodeIfPresent(String.self, forKey: .textTooLong)
      self.attachmentsTooManyFiles = try values.decodeIfPresent(String.self, forKey: .attachmentsTooManyFiles)
      self.attachmentsTooManyOfKind = try values.decodeIfPresent(String.self, forKey: .attachmentsTooManyOfKind)
      self.attachmentsFileTooLarge = try values.decodeIfPresent(String.self, forKey: .attachmentsFileTooLarge)
      self.attachmentsTurnTooLarge = try values.decodeIfPresent(String.self, forKey: .attachmentsTurnTooLarge)
      self.attachmentsNotAccepted = try values.decodeIfPresent(String.self, forKey: .attachmentsNotAccepted)
      self.attachmentsMimeNotAllowed = try values.decodeIfPresent(String.self, forKey: .attachmentsMimeNotAllowed)
      self.attachmentsLimitsUnconfigured = try values.decodeIfPresent(String.self, forKey: .attachmentsLimitsUnconfigured)
      self.quotaExhausted = try values.decodeIfPresent(String.self, forKey: .quotaExhausted)
      self.quotaBusy = try values.decodeIfPresent(String.self, forKey: .quotaBusy)
      self.requestRefused = try values.decodeIfPresent(String.self, forKey: .requestRefused)
      self.errorConfig = try values.decodeIfPresent(String.self, forKey: .errorConfig)
      self.errorRequest = try values.decodeIfPresent(String.self, forKey: .errorRequest)
      self.errorConflict = try values.decodeIfPresent(String.self, forKey: .errorConflict)
      self.errorNotFound = try values.decodeIfPresent(String.self, forKey: .errorNotFound)
      self.errorInput = try values.decodeIfPresent(String.self, forKey: .errorInput)
      self.errorAction = try values.decodeIfPresent(String.self, forKey: .errorAction)
      self.errorAuth = try values.decodeIfPresent(String.self, forKey: .errorAuth)
      self.errorRateLimit = try values.decodeIfPresent(String.self, forKey: .errorRateLimit)
      self.errorBusy = try values.decodeIfPresent(String.self, forKey: .errorBusy)
      self.errorUnsupported = try values.decodeIfPresent(String.self, forKey: .errorUnsupported)
      self.errorUnavailable = try values.decodeIfPresent(String.self, forKey: .errorUnavailable)
      self.errorBadResponse = try values.decodeIfPresent(String.self, forKey: .errorBadResponse)
      self.errorNetwork = try values.decodeIfPresent(String.self, forKey: .errorNetwork)
      self.errorTimeout = try values.decodeIfPresent(String.self, forKey: .errorTimeout)
      self.errorSafety = try values.decodeIfPresent(String.self, forKey: .errorSafety)
      self.errorBlocked = try values.decodeIfPresent(String.self, forKey: .errorBlocked)
      self.errorDeclined = try values.decodeIfPresent(String.self, forKey: .errorDeclined)
      self.errorFailed = try values.decodeIfPresent(String.self, forKey: .errorFailed)
      self.errorCancelled = try values.decodeIfPresent(String.self, forKey: .errorCancelled)
      self.errorInternal = try values.decodeIfPresent(String.self, forKey: .errorInternal)
      self.repairDefaultGuidance = try values.decodeIfPresent(String.self, forKey: .repairDefaultGuidance)
      self.repairItemsGuidance = try values.decodeIfPresent(String.self, forKey: .repairItemsGuidance)
      self.repairItemsInstructions = try values.decodeIfPresent(String.self, forKey: .repairItemsInstructions)
      self.repairAnswerTool = try values.decodeIfPresent(String.self, forKey: .repairAnswerTool)
      self.repairRewriteUnreadable = try values.decodeIfPresent(String.self, forKey: .repairRewriteUnreadable)
      self.repairCutOffGuidance = try values.decodeIfPresent(String.self, forKey: .repairCutOffGuidance)
      self.repairReplyCutOff = try values.decodeIfPresent(String.self, forKey: .repairReplyCutOff)
      self.repairCallCutOff = try values.decodeIfPresent(String.self, forKey: .repairCallCutOff)
      self.repairCallCutOffGuidance = try values.decodeIfPresent(String.self, forKey: .repairCallCutOffGuidance)
      self.repairNothingWritten = try values.decodeIfPresent(String.self, forKey: .repairNothingWritten)
      self.repairNothingWrittenGuidance = try values.decodeIfPresent(String.self, forKey: .repairNothingWrittenGuidance)
      self.resumePartialReply = try values.decodeIfPresent(String.self, forKey: .resumePartialReply)
      self.resumeReplyContinued = try values.decodeIfPresent(String.self, forKey: .resumeReplyContinued)
      self.repairPromptHeader = try values.decodeIfPresent(String.self, forKey: .repairPromptHeader)
      self.repairPromptIntro = try values.decodeIfPresent(String.self, forKey: .repairPromptIntro)
      self.repairPromptInstructions = try values.decodeIfPresent(String.self, forKey: .repairPromptInstructions)
      self.repairHistoryHeading = try values.decodeIfPresent(String.self, forKey: .repairHistoryHeading)
      self.repairSectionPreviousOutput = try values.decodeIfPresent(String.self, forKey: .repairSectionPreviousOutput)
      self.repairSectionValidatorRejection = try values.decodeIfPresent(String.self, forKey: .repairSectionValidatorRejection)
      self.repairSectionRepairGuidance = try values.decodeIfPresent(String.self, forKey: .repairSectionRepairGuidance)
      self.repairSectionInstructions = try values.decodeIfPresent(String.self, forKey: .repairSectionInstructions)
      self.turnLastStep = try values.decodeIfPresent(String.self, forKey: .turnLastStep)
      self.structuredAnswerTool = try values.decodeIfPresent(String.self, forKey: .structuredAnswerTool)
      self.structuredAnswerMissing = try values.decodeIfPresent(String.self, forKey: .structuredAnswerMissing)
      self.structuredCutOff = try values.decodeIfPresent(String.self, forKey: .structuredCutOff)
      self.structuredNotJson = try values.decodeIfPresent(String.self, forKey: .structuredNotJson)
      self.compactionRequest = try values.decodeIfPresent(String.self, forKey: .compactionRequest)
      self.compactionProviderRequest = try values.decodeIfPresent(String.self, forKey: .compactionProviderRequest)
      self.compactionToolCall = try values.decodeIfPresent(String.self, forKey: .compactionToolCall)
      self.compactionToolResult = try values.decodeIfPresent(String.self, forKey: .compactionToolResult)
      self.compactionToolFiles = try values.decodeIfPresent(String.self, forKey: .compactionToolFiles)
      self.decisionBoxImage = try values.decodeIfPresent(String.self, forKey: .decisionBoxImage)
      self.detectBlocked = try values.decodeIfPresent(String.self, forKey: .detectBlocked)
      self.detectCallBlocked = try values.decodeIfPresent(String.self, forKey: .detectCallBlocked)
      self.detectOutputBlocked = try values.decodeIfPresent(String.self, forKey: .detectOutputBlocked)
      self.detectShownBlocked = try values.decodeIfPresent(String.self, forKey: .detectShownBlocked)
      self.detectHintIds = try values.decodeIfPresent(String.self, forKey: .detectHintIds)
      self.detectHintFinancial = try values.decodeIfPresent(String.self, forKey: .detectHintFinancial)
      self.detectHintNetwork = try values.decodeIfPresent(String.self, forKey: .detectHintNetwork)
      self.detectHintCredentials = try values.decodeIfPresent(String.self, forKey: .detectHintCredentials)
      self.detectHintEmail = try values.decodeIfPresent(String.self, forKey: .detectHintEmail)
      self.detectHintPhone = try values.decodeIfPresent(String.self, forKey: .detectHintPhone)
      self.detectHintBankAccount = try values.decodeIfPresent(String.self, forKey: .detectHintBankAccount)
      self.detectHintInjection = try values.decodeIfPresent(String.self, forKey: .detectHintInjection)
      self.detectHintCanaryLeak = try values.decodeIfPresent(String.self, forKey: .detectHintCanaryLeak)
      self.detectHintPromptLeak = try values.decodeIfPresent(String.self, forKey: .detectHintPromptLeak)
      self.detectHintMarkerLeak = try values.decodeIfPresent(String.self, forKey: .detectHintMarkerLeak)
      self.detectHintUngivenImages = try values.decodeIfPresent(String.self, forKey: .detectHintUngivenImages)
      self.detectHintUngivenLinks = try values.decodeIfPresent(String.self, forKey: .detectHintUngivenLinks)
      self.detectHintToolLeak = try values.decodeIfPresent(String.self, forKey: .detectHintToolLeak)
      self.detectHintOwn = try values.decodeIfPresent(String.self, forKey: .detectHintOwn)
      self.egressDefaultRepairGuidance = try values.decodeIfPresent(String.self, forKey: .egressDefaultRepairGuidance)
      self.egressRefusal = try values.decodeIfPresent(String.self, forKey: .egressRefusal)
      self.egressRefusalCut = try values.decodeIfPresent(String.self, forKey: .egressRefusalCut)
      self.egressRejection = try values.decodeIfPresent(String.self, forKey: .egressRejection)
      self.egressRejectionFound = try values.decodeIfPresent(String.self, forKey: .egressRejectionFound)
      self.egressHintUnscannable = try values.decodeIfPresent(String.self, forKey: .egressHintUnscannable)
      self.egressHintProviderToolLeak = try values.decodeIfPresent(String.self, forKey: .egressHintProviderToolLeak)
      self.thoughtOmittedImage = try values.decodeIfPresent(String.self, forKey: .thoughtOmittedImage)
      self.thoughtOmittedLink = try values.decodeIfPresent(String.self, forKey: .thoughtOmittedLink)
      self.thoughtOmittedInstructions = try values.decodeIfPresent(String.self, forKey: .thoughtOmittedInstructions)
      self.sessionAbandonGated = try values.decodeIfPresent(String.self, forKey: .sessionAbandonGated)
      self.sessionGateLapsed = try values.decodeIfPresent(String.self, forKey: .sessionGateLapsed)
      self.sessionToolDenied = try values.decodeIfPresent(String.self, forKey: .sessionToolDenied)
      self.sessionToolAborted = try values.decodeIfPresent(String.self, forKey: .sessionToolAborted)
      self.sessionSaidBeforeResult = try values.decodeIfPresent(String.self, forKey: .sessionSaidBeforeResult)
      self.sessionSignIn = try values.decodeIfPresent(String.self, forKey: .sessionSignIn)
      self.signInLink = try values.decodeIfPresent(String.self, forKey: .signInLink)
      self.signInPending = try values.decodeIfPresent(String.self, forKey: .signInPending)
      self.signInDone = try values.decodeIfPresent(String.self, forKey: .signInDone)
      self.signInDeclined = try values.decodeIfPresent(String.self, forKey: .signInDeclined)
      self.signInExpired = try values.decodeIfPresent(String.self, forKey: .signInExpired)
      self.signInOutOfScope = try values.decodeIfPresent(String.self, forKey: .signInOutOfScope)
      self.sessionGateExpired = try values.decodeIfPresent(String.self, forKey: .sessionGateExpired)
      self.sessionAnswersClosed = try values.decodeIfPresent(String.self, forKey: .sessionAnswersClosed)
      self.sessionProviderStateUnowned = try values.decodeIfPresent(String.self, forKey: .sessionProviderStateUnowned)
      self.sessionConversationUnknown = try values.decodeIfPresent(String.self, forKey: .sessionConversationUnknown)
      self.sessionFull = try values.decodeIfPresent(String.self, forKey: .sessionFull)
      self.sessionBusy = try values.decodeIfPresent(String.self, forKey: .sessionBusy)
      self.sessionTurnEnded = try values.decodeIfPresent(String.self, forKey: .sessionTurnEnded)
      self.sessionReplyUnreachable = try values.decodeIfPresent(String.self, forKey: .sessionReplyUnreachable)
      self.sessionReplyLost = try values.decodeIfPresent(String.self, forKey: .sessionReplyLost)
      self.sessionSendInterrupted = try values.decodeIfPresent(String.self, forKey: .sessionSendInterrupted)
      self.sessionGatePending = try values.decodeIfPresent(String.self, forKey: .sessionGatePending)
      self.sessionPartSkipped = try values.decodeIfPresent(String.self, forKey: .sessionPartSkipped)
      self.sessionAppOutdated = try values.decodeIfPresent(String.self, forKey: .sessionAppOutdated)
      self.liveSessionEnded = try values.decodeIfPresent(String.self, forKey: .liveSessionEnded)
      self.voiceUnsupported = try values.decodeIfPresent(String.self, forKey: .voiceUnsupported)
      self.voicePermission = try values.decodeIfPresent(String.self, forKey: .voicePermission)
      self.voiceUnavailable = try values.decodeIfPresent(String.self, forKey: .voiceUnavailable)
      self.voiceFailed = try values.decodeIfPresent(String.self, forKey: .voiceFailed)
      self.voiceEmpty = try values.decodeIfPresent(String.self, forKey: .voiceEmpty)
      self.stopCancelled = try values.decodeIfPresent(String.self, forKey: .stopCancelled)
      self.stopInterrupted = try values.decodeIfPresent(String.self, forKey: .stopInterrupted)
      self.stopLength = try values.decodeIfPresent(String.self, forKey: .stopLength)
      self.stopFiltered = try values.decodeIfPresent(String.self, forKey: .stopFiltered)
      self.stopProviderError = try values.decodeIfPresent(String.self, forKey: .stopProviderError)
      self.stopStreamIncomplete = try values.decodeIfPresent(String.self, forKey: .stopStreamIncomplete)
      self.stopStepLimit = try values.decodeIfPresent(String.self, forKey: .stopStepLimit)
      self.stopAnswerMissing = try values.decodeIfPresent(String.self, forKey: .stopAnswerMissing)
      self.composerModel = try values.decodeIfPresent(String.self, forKey: .composerModel)
      self.composerEffort = try values.decodeIfPresent(String.self, forKey: .composerEffort)
      self.toolAwaitingUser = try values.decodeIfPresent(String.self, forKey: .toolAwaitingUser)
      self.askAgentDecides = try values.decodeIfPresent(String.self, forKey: .askAgentDecides)
      self.askSomethingElse = try values.decodeIfPresent(String.self, forKey: .askSomethingElse)
      self.askHard = try values.decodeIfPresent(String.self, forKey: .askHard)
      self.askSoft = try values.decodeIfPresent(String.self, forKey: .askSoft)
      self.askFiles = try values.decodeIfPresent(String.self, forKey: .askFiles)
      self.askScale = try values.decodeIfPresent(String.self, forKey: .askScale)
      self.askDateRange = try values.decodeIfPresent(String.self, forKey: .askDateRange)
      self.askSkipped = try values.decodeIfPresent(String.self, forKey: .askSkipped)
      self.askAnswer = try values.decodeIfPresent(String.self, forKey: .askAnswer)
      self.askUnknownRef = try values.decodeIfPresent(String.self, forKey: .askUnknownRef)
      self.askKindTextarea = try values.decodeIfPresent(String.self, forKey: .askKindTextarea)
      self.askKindSelect = try values.decodeIfPresent(String.self, forKey: .askKindSelect)
      self.askKindScale = try values.decodeIfPresent(String.self, forKey: .askKindScale)
      self.askKindNumber = try values.decodeIfPresent(String.self, forKey: .askKindNumber)
      self.askKindDate = try values.decodeIfPresent(String.self, forKey: .askKindDate)
      self.askKindRanking = try values.decodeIfPresent(String.self, forKey: .askKindRanking)
      self.askKindAllocation = try values.decodeIfPresent(String.self, forKey: .askKindAllocation)
      self.askKindConstraintList = try values.decodeIfPresent(String.self, forKey: .askKindConstraintList)
      self.askKindMediaUpload = try values.decodeIfPresent(String.self, forKey: .askKindMediaUpload)
      self.askWrittenOption = try values.decodeIfPresent(String.self, forKey: .askWrittenOption)
      self.askRefOption = try values.decodeIfPresent(String.self, forKey: .askRefOption)
      self.askQuestionsField = try values.decodeIfPresent(String.self, forKey: .askQuestionsField)
      self.askFieldTitle = try values.decodeIfPresent(String.self, forKey: .askFieldTitle)
      self.askFieldPrompt = try values.decodeIfPresent(String.self, forKey: .askFieldPrompt)
      self.askFieldSubmitLabel = try values.decodeIfPresent(String.self, forKey: .askFieldSubmitLabel)
      self.askFieldQuestionId = try values.decodeIfPresent(String.self, forKey: .askFieldQuestionId)
      self.askFieldQuestionLabel = try values.decodeIfPresent(String.self, forKey: .askFieldQuestionLabel)
      self.askFieldQuestionDescription = try values.decodeIfPresent(String.self, forKey: .askFieldQuestionDescription)
      self.askFieldOptions = try values.decodeIfPresent(String.self, forKey: .askFieldOptions)
      self.askFieldOptionId = try values.decodeIfPresent(String.self, forKey: .askFieldOptionId)
      self.askFieldOptionLabel = try values.decodeIfPresent(String.self, forKey: .askFieldOptionLabel)
      self.askFieldOptionDescription = try values.decodeIfPresent(String.self, forKey: .askFieldOptionDescription)
      self.askFieldRef = try values.decodeIfPresent(String.self, forKey: .askFieldRef)
      self.askFieldRefKind = try values.decodeIfPresent(String.self, forKey: .askFieldRefKind)
      self.askFieldRefId = try values.decodeIfPresent(String.self, forKey: .askFieldRefId)
      self.askFieldTextareaPlaceholder = try values.decodeIfPresent(String.self, forKey: .askFieldTextareaPlaceholder)
      self.askFieldMultiple = try values.decodeIfPresent(String.self, forKey: .askFieldMultiple)
      self.askFieldMinLabel = try values.decodeIfPresent(String.self, forKey: .askFieldMinLabel)
      self.askFieldMaxLabel = try values.decodeIfPresent(String.self, forKey: .askFieldMaxLabel)
      self.askFieldNumberMin = try values.decodeIfPresent(String.self, forKey: .askFieldNumberMin)
      self.askFieldNumberMax = try values.decodeIfPresent(String.self, forKey: .askFieldNumberMax)
      self.askFieldNumberStep = try values.decodeIfPresent(String.self, forKey: .askFieldNumberStep)
      self.askFieldNumberPlaceholder = try values.decodeIfPresent(String.self, forKey: .askFieldNumberPlaceholder)
      self.askFieldDateMin = try values.decodeIfPresent(String.self, forKey: .askFieldDateMin)
      self.askFieldDateMax = try values.decodeIfPresent(String.self, forKey: .askFieldDateMax)
      self.askFieldRange = try values.decodeIfPresent(String.self, forKey: .askFieldRange)
      self.askFieldTotal = try values.decodeIfPresent(String.self, forKey: .askFieldTotal)
      self.askFieldAllocationStep = try values.decodeIfPresent(String.self, forKey: .askFieldAllocationStep)
      self.askFieldSlots = try values.decodeIfPresent(String.self, forKey: .askFieldSlots)
      self.askFieldUploadMin = try values.decodeIfPresent(String.self, forKey: .askFieldUploadMin)
      self.askFieldUploadMax = try values.decodeIfPresent(String.self, forKey: .askFieldUploadMax)
      self.toolCompletedHidden = try values.decodeIfPresent(String.self, forKey: .toolCompletedHidden)
      self.toolMediaNotKept = try values.decodeIfPresent(String.self, forKey: .toolMediaNotKept)
      self.toolT2LoaderNeedsSnapshot = try values.decodeIfPresent(String.self, forKey: .toolT2LoaderNeedsSnapshot)
      self.toolT2LoaderShape = try values.decodeIfPresent(String.self, forKey: .toolT2LoaderShape)
      self.toolT2LoaderOutputInvalid = try values.decodeIfPresent(String.self, forKey: .toolT2LoaderOutputInvalid)
      self.toolExecutionUncertain = try values.decodeIfPresent(String.self, forKey: .toolExecutionUncertain)
      self.toolInputInvalid = try values.decodeIfPresent(String.self, forKey: .toolInputInvalid)
      self.toolInputHostFields = try values.decodeIfPresent(String.self, forKey: .toolInputHostFields)
      self.toolSameCall = try values.decodeIfPresent(String.self, forKey: .toolSameCall)
      self.toolFailing = try values.decodeIfPresent(String.self, forKey: .toolFailing)
      self.toolHookFailed = try values.decodeIfPresent(String.self, forKey: .toolHookFailed)
      self.toolInputInvalidAfterMutate = try values.decodeIfPresent(String.self, forKey: .toolInputInvalidAfterMutate)
      self.toolOutputInvalidAfterMutate = try values.decodeIfPresent(String.self, forKey: .toolOutputInvalidAfterMutate)
      self.toolHandlerNoOutput = try values.decodeIfPresent(String.self, forKey: .toolHandlerNoOutput)
      self.toolDidNotRun = try values.decodeIfPresent(String.self, forKey: .toolDidNotRun)
      self.toolUnreachable = try values.decodeIfPresent(String.self, forKey: .toolUnreachable)
      self.toolPageNoAnswer = try values.decodeIfPresent(String.self, forKey: .toolPageNoAnswer)
      self.toolPageTimedOut = try values.decodeIfPresent(String.self, forKey: .toolPageTimedOut)
      self.toolOutputInvalid = try values.decodeIfPresent(String.self, forKey: .toolOutputInvalid)
      self.toolNotLoadedT2 = try values.decodeIfPresent(String.self, forKey: .toolNotLoadedT2)
      self.toolWaitUnknown = try values.decodeIfPresent(String.self, forKey: .toolWaitUnknown)
      self.toolAfterUnknown = try values.decodeIfPresent(String.self, forKey: .toolAfterUnknown)
      self.toolWaitCycle = try values.decodeIfPresent(String.self, forKey: .toolWaitCycle)
      self.toolAfterField = try values.decodeIfPresent(String.self, forKey: .toolAfterField)
      self.toolReplacesField = try values.decodeIfPresent(String.self, forKey: .toolReplacesField)
      self.toolReplacesUnknown = try values.decodeIfPresent(String.self, forKey: .toolReplacesUnknown)
      self.toolRenderableNumber = try values.decodeIfPresent(String.self, forKey: .toolRenderableNumber)
      self.toolBackgroundField = try values.decodeIfPresent(String.self, forKey: .toolBackgroundField)
      self.toolBackgroundStarted = try values.decodeIfPresent(String.self, forKey: .toolBackgroundStarted)
      self.toolLateResult = try values.decodeIfPresent(String.self, forKey: .toolLateResult)
      self.toolNotVisible = try values.decodeIfPresent(String.self, forKey: .toolNotVisible)
      self.toolBuiltinNotEnabled = try values.decodeIfPresent(String.self, forKey: .toolBuiltinNotEnabled)
      self.toolProviderNative = try values.decodeIfPresent(String.self, forKey: .toolProviderNative)
      self.toolNotRegistered = try values.decodeIfPresent(String.self, forKey: .toolNotRegistered)
      self.toolBuiltinNeedsSnapshot = try values.decodeIfPresent(String.self, forKey: .toolBuiltinNeedsSnapshot)
      self.toolNotAllowed = try values.decodeIfPresent(String.self, forKey: .toolNotAllowed)
      self.toolNotEligible = try values.decodeIfPresent(String.self, forKey: .toolNotEligible)
      self.toolNotOffered = try values.decodeIfPresent(String.self, forKey: .toolNotOffered)
      self.toolUnsupportedType = try values.decodeIfPresent(String.self, forKey: .toolUnsupportedType)
      self.toolAgentCallLimit = try values.decodeIfPresent(String.self, forKey: .toolAgentCallLimit)
      self.toolAgentFailed = try values.decodeIfPresent(String.self, forKey: .toolAgentFailed)
      self.toolActivityFailed = try values.decodeIfPresent(String.self, forKey: .toolActivityFailed)
      self.protocolNotServed = try values.decodeIfPresent(String.self, forKey: .protocolNotServed)
      self.protocolProfileType = try values.decodeIfPresent(String.self, forKey: .protocolProfileType)
      self.protocolOptions = try values.decodeIfPresent(String.self, forKey: .protocolOptions)
      self.protocolOptionClash = try values.decodeIfPresent(String.self, forKey: .protocolOptionClash)
      self.protocolBaseOptions = try values.decodeIfPresent(String.self, forKey: .protocolBaseOptions)
      self.protocolIdClash = try values.decodeIfPresent(String.self, forKey: .protocolIdClash)
      self.protocolWsHeaders = try values.decodeIfPresent(String.self, forKey: .protocolWsHeaders)
      self.protocolBuiltinUnwritten = try values.decodeIfPresent(String.self, forKey: .protocolBuiltinUnwritten)
      self.protocolProviderMissing = try values.decodeIfPresent(String.self, forKey: .protocolProviderMissing)
      self.protocolConnection = try values.decodeIfPresent(String.self, forKey: .protocolConnection)
      self.protocolPartSchema = try values.decodeIfPresent(String.self, forKey: .protocolPartSchema)
      self.protocolPartInvalid = try values.decodeIfPresent(String.self, forKey: .protocolPartInvalid)
      self.protocolKeyInvalid = try values.decodeIfPresent(String.self, forKey: .protocolKeyInvalid)
      self.protocolNoKey = try values.decodeIfPresent(String.self, forKey: .protocolNoKey)
      self.protocolReplyShape = try values.decodeIfPresent(String.self, forKey: .protocolReplyShape)
      self.protocolEndpointUrl = try values.decodeIfPresent(String.self, forKey: .protocolEndpointUrl)
      self.protocolEndpointHost = try values.decodeIfPresent(String.self, forKey: .protocolEndpointHost)
      self.protocolHttp = try values.decodeIfPresent(String.self, forKey: .protocolHttp)
      self.protocolNoOperation = try values.decodeIfPresent(String.self, forKey: .protocolNoOperation)
      self.protocolDefinition = try values.decodeIfPresent(String.self, forKey: .protocolDefinition)
      self.protocolProviderIdClash = try values.decodeIfPresent(String.self, forKey: .protocolProviderIdClash)
      self.protocolHistoryNeeded = try values.decodeIfPresent(String.self, forKey: .protocolHistoryNeeded)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(providerDecisionFailed, forKey: .providerDecisionFailed)
      try values.encodeIfPresent(providerDecisionUnavailable, forKey: .providerDecisionUnavailable)
      try values.encodeIfPresent(providerDecisionModelMissing, forKey: .providerDecisionModelMissing)
      try values.encodeIfPresent(providerDecisionEnded, forKey: .providerDecisionEnded)
      try values.encodeIfPresent(providerDecisionImagesOff, forKey: .providerDecisionImagesOff)
      try values.encodeIfPresent(providerBudgetExhausted, forKey: .providerBudgetExhausted)
      try values.encodeIfPresent(providerAdapterVersion, forKey: .providerAdapterVersion)
      try values.encodeIfPresent(providerAdapterMethods, forKey: .providerAdapterMethods)
      try values.encodeIfPresent(providerAdapterSchemas, forKey: .providerAdapterSchemas)
      try values.encodeIfPresent(providerFallbackSlot, forKey: .providerFallbackSlot)
      try values.encodeIfPresent(providerModelFallbackSlot, forKey: .providerModelFallbackSlot)
      try values.encodeIfPresent(providerHostModel, forKey: .providerHostModel)
      try values.encodeIfPresent(turnMediaRefusedImage, forKey: .turnMediaRefusedImage)
      try values.encodeIfPresent(turnMediaRefusedVideo, forKey: .turnMediaRefusedVideo)
      try values.encodeIfPresent(turnMediaRefusedFile, forKey: .turnMediaRefusedFile)
      try values.encodeIfPresent(turnMediaRefusedTool, forKey: .turnMediaRefusedTool)
      try values.encodeIfPresent(providerTurnProfile, forKey: .providerTurnProfile)
      try values.encodeIfPresent(providerModelBindingMissing, forKey: .providerModelBindingMissing)
      try values.encodeIfPresent(providerSessionClosed, forKey: .providerSessionClosed)
      try values.encodeIfPresent(providerSettledCall, forKey: .providerSettledCall)
      try values.encodeIfPresent(providerSessionUnavailable, forKey: .providerSessionUnavailable)
      try values.encodeIfPresent(providerLiveInput, forKey: .providerLiveInput)
      try values.encodeIfPresent(providerToolCancelMissing, forKey: .providerToolCancelMissing)
      try values.encodeIfPresent(providerKernelGate, forKey: .providerKernelGate)
      try values.encodeIfPresent(providerEventInvalid, forKey: .providerEventInvalid)
      try values.encodeIfPresent(providerResponseIdentity, forKey: .providerResponseIdentity)
      try values.encodeIfPresent(providerCredentialResolution, forKey: .providerCredentialResolution)
      try values.encodeIfPresent(providerCredentialShape, forKey: .providerCredentialShape)
      try values.encodeIfPresent(providerStoredContinuation, forKey: .providerStoredContinuation)
      try values.encodeIfPresent(providerContinuationMismatch, forKey: .providerContinuationMismatch)
      try values.encodeIfPresent(providerContinuationContract, forKey: .providerContinuationContract)
      try values.encodeIfPresent(providerStatelessHistory, forKey: .providerStatelessHistory)
      try values.encodeIfPresent(providerEventsAfterCompletion, forKey: .providerEventsAfterCompletion)
      try values.encodeIfPresent(providerDuplicateCall, forKey: .providerDuplicateCall)
      try values.encodeIfPresent(providerToolCancelLive, forKey: .providerToolCancelLive)
      try values.encodeIfPresent(providerCompleteUnavailable, forKey: .providerCompleteUnavailable)
      try values.encodeIfPresent(providerParallelTools, forKey: .providerParallelTools)
      try values.encodeIfPresent(providerBindingIdentity, forKey: .providerBindingIdentity)
      try values.encodeIfPresent(providerProfileType, forKey: .providerProfileType)
      try values.encodeIfPresent(providerEventType, forKey: .providerEventType)
      try values.encodeIfPresent(providerFeature, forKey: .providerFeature)
      try values.encodeIfPresent(providerInputKind, forKey: .providerInputKind)
      try values.encodeIfPresent(providerOutputKind, forKey: .providerOutputKind)
      try values.encodeIfPresent(providerBuiltin, forKey: .providerBuiltin)
      try values.encodeIfPresent(providerCredentialMissing, forKey: .providerCredentialMissing)
      try values.encodeIfPresent(providerProfileConfiguration, forKey: .providerProfileConfiguration)
      try values.encodeIfPresent(continueInstruction, forKey: .continueInstruction)
      try values.encodeIfPresent(canaryBindNote, forKey: .canaryBindNote)
      try values.encodeIfPresent(userDataNote, forKey: .userDataNote)
      try values.encodeIfPresent(contextNote, forKey: .contextNote)
      try values.encodeIfPresent(taintBlocked, forKey: .taintBlocked)
      try values.encodeIfPresent(taintConfirm, forKey: .taintConfirm)
      try values.encodeIfPresent(taintReasonSteered, forKey: .taintReasonSteered)
      try values.encodeIfPresent(taintReasonTainted, forKey: .taintReasonTainted)
      try values.encodeIfPresent(taintDestinationBlocked, forKey: .taintDestinationBlocked)
      try values.encodeIfPresent(taintDestinationConfirm, forKey: .taintDestinationConfirm)
      try values.encodeIfPresent(advisoryNoticeElevated, forKey: .advisoryNoticeElevated)
      try values.encodeIfPresent(advisoryNoticeHigh, forKey: .advisoryNoticeHigh)
      try values.encodeIfPresent(advisoryGuidance, forKey: .advisoryGuidance)
      try values.encodeIfPresent(textTooLong, forKey: .textTooLong)
      try values.encodeIfPresent(attachmentsTooManyFiles, forKey: .attachmentsTooManyFiles)
      try values.encodeIfPresent(attachmentsTooManyOfKind, forKey: .attachmentsTooManyOfKind)
      try values.encodeIfPresent(attachmentsFileTooLarge, forKey: .attachmentsFileTooLarge)
      try values.encodeIfPresent(attachmentsTurnTooLarge, forKey: .attachmentsTurnTooLarge)
      try values.encodeIfPresent(attachmentsNotAccepted, forKey: .attachmentsNotAccepted)
      try values.encodeIfPresent(attachmentsMimeNotAllowed, forKey: .attachmentsMimeNotAllowed)
      try values.encodeIfPresent(attachmentsLimitsUnconfigured, forKey: .attachmentsLimitsUnconfigured)
      try values.encodeIfPresent(quotaExhausted, forKey: .quotaExhausted)
      try values.encodeIfPresent(quotaBusy, forKey: .quotaBusy)
      try values.encodeIfPresent(requestRefused, forKey: .requestRefused)
      try values.encodeIfPresent(errorConfig, forKey: .errorConfig)
      try values.encodeIfPresent(errorRequest, forKey: .errorRequest)
      try values.encodeIfPresent(errorConflict, forKey: .errorConflict)
      try values.encodeIfPresent(errorNotFound, forKey: .errorNotFound)
      try values.encodeIfPresent(errorInput, forKey: .errorInput)
      try values.encodeIfPresent(errorAction, forKey: .errorAction)
      try values.encodeIfPresent(errorAuth, forKey: .errorAuth)
      try values.encodeIfPresent(errorRateLimit, forKey: .errorRateLimit)
      try values.encodeIfPresent(errorBusy, forKey: .errorBusy)
      try values.encodeIfPresent(errorUnsupported, forKey: .errorUnsupported)
      try values.encodeIfPresent(errorUnavailable, forKey: .errorUnavailable)
      try values.encodeIfPresent(errorBadResponse, forKey: .errorBadResponse)
      try values.encodeIfPresent(errorNetwork, forKey: .errorNetwork)
      try values.encodeIfPresent(errorTimeout, forKey: .errorTimeout)
      try values.encodeIfPresent(errorSafety, forKey: .errorSafety)
      try values.encodeIfPresent(errorBlocked, forKey: .errorBlocked)
      try values.encodeIfPresent(errorDeclined, forKey: .errorDeclined)
      try values.encodeIfPresent(errorFailed, forKey: .errorFailed)
      try values.encodeIfPresent(errorCancelled, forKey: .errorCancelled)
      try values.encodeIfPresent(errorInternal, forKey: .errorInternal)
      try values.encodeIfPresent(repairDefaultGuidance, forKey: .repairDefaultGuidance)
      try values.encodeIfPresent(repairItemsGuidance, forKey: .repairItemsGuidance)
      try values.encodeIfPresent(repairItemsInstructions, forKey: .repairItemsInstructions)
      try values.encodeIfPresent(repairAnswerTool, forKey: .repairAnswerTool)
      try values.encodeIfPresent(repairRewriteUnreadable, forKey: .repairRewriteUnreadable)
      try values.encodeIfPresent(repairCutOffGuidance, forKey: .repairCutOffGuidance)
      try values.encodeIfPresent(repairReplyCutOff, forKey: .repairReplyCutOff)
      try values.encodeIfPresent(repairCallCutOff, forKey: .repairCallCutOff)
      try values.encodeIfPresent(repairCallCutOffGuidance, forKey: .repairCallCutOffGuidance)
      try values.encodeIfPresent(repairNothingWritten, forKey: .repairNothingWritten)
      try values.encodeIfPresent(repairNothingWrittenGuidance, forKey: .repairNothingWrittenGuidance)
      try values.encodeIfPresent(resumePartialReply, forKey: .resumePartialReply)
      try values.encodeIfPresent(resumeReplyContinued, forKey: .resumeReplyContinued)
      try values.encodeIfPresent(repairPromptHeader, forKey: .repairPromptHeader)
      try values.encodeIfPresent(repairPromptIntro, forKey: .repairPromptIntro)
      try values.encodeIfPresent(repairPromptInstructions, forKey: .repairPromptInstructions)
      try values.encodeIfPresent(repairHistoryHeading, forKey: .repairHistoryHeading)
      try values.encodeIfPresent(repairSectionPreviousOutput, forKey: .repairSectionPreviousOutput)
      try values.encodeIfPresent(repairSectionValidatorRejection, forKey: .repairSectionValidatorRejection)
      try values.encodeIfPresent(repairSectionRepairGuidance, forKey: .repairSectionRepairGuidance)
      try values.encodeIfPresent(repairSectionInstructions, forKey: .repairSectionInstructions)
      try values.encodeIfPresent(turnLastStep, forKey: .turnLastStep)
      try values.encodeIfPresent(structuredAnswerTool, forKey: .structuredAnswerTool)
      try values.encodeIfPresent(structuredAnswerMissing, forKey: .structuredAnswerMissing)
      try values.encodeIfPresent(structuredCutOff, forKey: .structuredCutOff)
      try values.encodeIfPresent(structuredNotJson, forKey: .structuredNotJson)
      try values.encodeIfPresent(compactionRequest, forKey: .compactionRequest)
      try values.encodeIfPresent(compactionProviderRequest, forKey: .compactionProviderRequest)
      try values.encodeIfPresent(compactionToolCall, forKey: .compactionToolCall)
      try values.encodeIfPresent(compactionToolResult, forKey: .compactionToolResult)
      try values.encodeIfPresent(compactionToolFiles, forKey: .compactionToolFiles)
      try values.encodeIfPresent(decisionBoxImage, forKey: .decisionBoxImage)
      try values.encodeIfPresent(detectBlocked, forKey: .detectBlocked)
      try values.encodeIfPresent(detectCallBlocked, forKey: .detectCallBlocked)
      try values.encodeIfPresent(detectOutputBlocked, forKey: .detectOutputBlocked)
      try values.encodeIfPresent(detectShownBlocked, forKey: .detectShownBlocked)
      try values.encodeIfPresent(detectHintIds, forKey: .detectHintIds)
      try values.encodeIfPresent(detectHintFinancial, forKey: .detectHintFinancial)
      try values.encodeIfPresent(detectHintNetwork, forKey: .detectHintNetwork)
      try values.encodeIfPresent(detectHintCredentials, forKey: .detectHintCredentials)
      try values.encodeIfPresent(detectHintEmail, forKey: .detectHintEmail)
      try values.encodeIfPresent(detectHintPhone, forKey: .detectHintPhone)
      try values.encodeIfPresent(detectHintBankAccount, forKey: .detectHintBankAccount)
      try values.encodeIfPresent(detectHintInjection, forKey: .detectHintInjection)
      try values.encodeIfPresent(detectHintCanaryLeak, forKey: .detectHintCanaryLeak)
      try values.encodeIfPresent(detectHintPromptLeak, forKey: .detectHintPromptLeak)
      try values.encodeIfPresent(detectHintMarkerLeak, forKey: .detectHintMarkerLeak)
      try values.encodeIfPresent(detectHintUngivenImages, forKey: .detectHintUngivenImages)
      try values.encodeIfPresent(detectHintUngivenLinks, forKey: .detectHintUngivenLinks)
      try values.encodeIfPresent(detectHintToolLeak, forKey: .detectHintToolLeak)
      try values.encodeIfPresent(detectHintOwn, forKey: .detectHintOwn)
      try values.encodeIfPresent(egressDefaultRepairGuidance, forKey: .egressDefaultRepairGuidance)
      try values.encodeIfPresent(egressRefusal, forKey: .egressRefusal)
      try values.encodeIfPresent(egressRefusalCut, forKey: .egressRefusalCut)
      try values.encodeIfPresent(egressRejection, forKey: .egressRejection)
      try values.encodeIfPresent(egressRejectionFound, forKey: .egressRejectionFound)
      try values.encodeIfPresent(egressHintUnscannable, forKey: .egressHintUnscannable)
      try values.encodeIfPresent(egressHintProviderToolLeak, forKey: .egressHintProviderToolLeak)
      try values.encodeIfPresent(thoughtOmittedImage, forKey: .thoughtOmittedImage)
      try values.encodeIfPresent(thoughtOmittedLink, forKey: .thoughtOmittedLink)
      try values.encodeIfPresent(thoughtOmittedInstructions, forKey: .thoughtOmittedInstructions)
      try values.encodeIfPresent(sessionAbandonGated, forKey: .sessionAbandonGated)
      try values.encodeIfPresent(sessionGateLapsed, forKey: .sessionGateLapsed)
      try values.encodeIfPresent(sessionToolDenied, forKey: .sessionToolDenied)
      try values.encodeIfPresent(sessionToolAborted, forKey: .sessionToolAborted)
      try values.encodeIfPresent(sessionSaidBeforeResult, forKey: .sessionSaidBeforeResult)
      try values.encodeIfPresent(sessionSignIn, forKey: .sessionSignIn)
      try values.encodeIfPresent(signInLink, forKey: .signInLink)
      try values.encodeIfPresent(signInPending, forKey: .signInPending)
      try values.encodeIfPresent(signInDone, forKey: .signInDone)
      try values.encodeIfPresent(signInDeclined, forKey: .signInDeclined)
      try values.encodeIfPresent(signInExpired, forKey: .signInExpired)
      try values.encodeIfPresent(signInOutOfScope, forKey: .signInOutOfScope)
      try values.encodeIfPresent(sessionGateExpired, forKey: .sessionGateExpired)
      try values.encodeIfPresent(sessionAnswersClosed, forKey: .sessionAnswersClosed)
      try values.encodeIfPresent(sessionProviderStateUnowned, forKey: .sessionProviderStateUnowned)
      try values.encodeIfPresent(sessionConversationUnknown, forKey: .sessionConversationUnknown)
      try values.encodeIfPresent(sessionFull, forKey: .sessionFull)
      try values.encodeIfPresent(sessionBusy, forKey: .sessionBusy)
      try values.encodeIfPresent(sessionTurnEnded, forKey: .sessionTurnEnded)
      try values.encodeIfPresent(sessionReplyUnreachable, forKey: .sessionReplyUnreachable)
      try values.encodeIfPresent(sessionReplyLost, forKey: .sessionReplyLost)
      try values.encodeIfPresent(sessionSendInterrupted, forKey: .sessionSendInterrupted)
      try values.encodeIfPresent(sessionGatePending, forKey: .sessionGatePending)
      try values.encodeIfPresent(sessionPartSkipped, forKey: .sessionPartSkipped)
      try values.encodeIfPresent(sessionAppOutdated, forKey: .sessionAppOutdated)
      try values.encodeIfPresent(liveSessionEnded, forKey: .liveSessionEnded)
      try values.encodeIfPresent(voiceUnsupported, forKey: .voiceUnsupported)
      try values.encodeIfPresent(voicePermission, forKey: .voicePermission)
      try values.encodeIfPresent(voiceUnavailable, forKey: .voiceUnavailable)
      try values.encodeIfPresent(voiceFailed, forKey: .voiceFailed)
      try values.encodeIfPresent(voiceEmpty, forKey: .voiceEmpty)
      try values.encodeIfPresent(stopCancelled, forKey: .stopCancelled)
      try values.encodeIfPresent(stopInterrupted, forKey: .stopInterrupted)
      try values.encodeIfPresent(stopLength, forKey: .stopLength)
      try values.encodeIfPresent(stopFiltered, forKey: .stopFiltered)
      try values.encodeIfPresent(stopProviderError, forKey: .stopProviderError)
      try values.encodeIfPresent(stopStreamIncomplete, forKey: .stopStreamIncomplete)
      try values.encodeIfPresent(stopStepLimit, forKey: .stopStepLimit)
      try values.encodeIfPresent(stopAnswerMissing, forKey: .stopAnswerMissing)
      try values.encodeIfPresent(composerModel, forKey: .composerModel)
      try values.encodeIfPresent(composerEffort, forKey: .composerEffort)
      try values.encodeIfPresent(toolAwaitingUser, forKey: .toolAwaitingUser)
      try values.encodeIfPresent(askAgentDecides, forKey: .askAgentDecides)
      try values.encodeIfPresent(askSomethingElse, forKey: .askSomethingElse)
      try values.encodeIfPresent(askHard, forKey: .askHard)
      try values.encodeIfPresent(askSoft, forKey: .askSoft)
      try values.encodeIfPresent(askFiles, forKey: .askFiles)
      try values.encodeIfPresent(askScale, forKey: .askScale)
      try values.encodeIfPresent(askDateRange, forKey: .askDateRange)
      try values.encodeIfPresent(askSkipped, forKey: .askSkipped)
      try values.encodeIfPresent(askAnswer, forKey: .askAnswer)
      try values.encodeIfPresent(askUnknownRef, forKey: .askUnknownRef)
      try values.encodeIfPresent(askKindTextarea, forKey: .askKindTextarea)
      try values.encodeIfPresent(askKindSelect, forKey: .askKindSelect)
      try values.encodeIfPresent(askKindScale, forKey: .askKindScale)
      try values.encodeIfPresent(askKindNumber, forKey: .askKindNumber)
      try values.encodeIfPresent(askKindDate, forKey: .askKindDate)
      try values.encodeIfPresent(askKindRanking, forKey: .askKindRanking)
      try values.encodeIfPresent(askKindAllocation, forKey: .askKindAllocation)
      try values.encodeIfPresent(askKindConstraintList, forKey: .askKindConstraintList)
      try values.encodeIfPresent(askKindMediaUpload, forKey: .askKindMediaUpload)
      try values.encodeIfPresent(askWrittenOption, forKey: .askWrittenOption)
      try values.encodeIfPresent(askRefOption, forKey: .askRefOption)
      try values.encodeIfPresent(askQuestionsField, forKey: .askQuestionsField)
      try values.encodeIfPresent(askFieldTitle, forKey: .askFieldTitle)
      try values.encodeIfPresent(askFieldPrompt, forKey: .askFieldPrompt)
      try values.encodeIfPresent(askFieldSubmitLabel, forKey: .askFieldSubmitLabel)
      try values.encodeIfPresent(askFieldQuestionId, forKey: .askFieldQuestionId)
      try values.encodeIfPresent(askFieldQuestionLabel, forKey: .askFieldQuestionLabel)
      try values.encodeIfPresent(askFieldQuestionDescription, forKey: .askFieldQuestionDescription)
      try values.encodeIfPresent(askFieldOptions, forKey: .askFieldOptions)
      try values.encodeIfPresent(askFieldOptionId, forKey: .askFieldOptionId)
      try values.encodeIfPresent(askFieldOptionLabel, forKey: .askFieldOptionLabel)
      try values.encodeIfPresent(askFieldOptionDescription, forKey: .askFieldOptionDescription)
      try values.encodeIfPresent(askFieldRef, forKey: .askFieldRef)
      try values.encodeIfPresent(askFieldRefKind, forKey: .askFieldRefKind)
      try values.encodeIfPresent(askFieldRefId, forKey: .askFieldRefId)
      try values.encodeIfPresent(askFieldTextareaPlaceholder, forKey: .askFieldTextareaPlaceholder)
      try values.encodeIfPresent(askFieldMultiple, forKey: .askFieldMultiple)
      try values.encodeIfPresent(askFieldMinLabel, forKey: .askFieldMinLabel)
      try values.encodeIfPresent(askFieldMaxLabel, forKey: .askFieldMaxLabel)
      try values.encodeIfPresent(askFieldNumberMin, forKey: .askFieldNumberMin)
      try values.encodeIfPresent(askFieldNumberMax, forKey: .askFieldNumberMax)
      try values.encodeIfPresent(askFieldNumberStep, forKey: .askFieldNumberStep)
      try values.encodeIfPresent(askFieldNumberPlaceholder, forKey: .askFieldNumberPlaceholder)
      try values.encodeIfPresent(askFieldDateMin, forKey: .askFieldDateMin)
      try values.encodeIfPresent(askFieldDateMax, forKey: .askFieldDateMax)
      try values.encodeIfPresent(askFieldRange, forKey: .askFieldRange)
      try values.encodeIfPresent(askFieldTotal, forKey: .askFieldTotal)
      try values.encodeIfPresent(askFieldAllocationStep, forKey: .askFieldAllocationStep)
      try values.encodeIfPresent(askFieldSlots, forKey: .askFieldSlots)
      try values.encodeIfPresent(askFieldUploadMin, forKey: .askFieldUploadMin)
      try values.encodeIfPresent(askFieldUploadMax, forKey: .askFieldUploadMax)
      try values.encodeIfPresent(toolCompletedHidden, forKey: .toolCompletedHidden)
      try values.encodeIfPresent(toolMediaNotKept, forKey: .toolMediaNotKept)
      try values.encodeIfPresent(toolT2LoaderNeedsSnapshot, forKey: .toolT2LoaderNeedsSnapshot)
      try values.encodeIfPresent(toolT2LoaderShape, forKey: .toolT2LoaderShape)
      try values.encodeIfPresent(toolT2LoaderOutputInvalid, forKey: .toolT2LoaderOutputInvalid)
      try values.encodeIfPresent(toolExecutionUncertain, forKey: .toolExecutionUncertain)
      try values.encodeIfPresent(toolInputInvalid, forKey: .toolInputInvalid)
      try values.encodeIfPresent(toolInputHostFields, forKey: .toolInputHostFields)
      try values.encodeIfPresent(toolSameCall, forKey: .toolSameCall)
      try values.encodeIfPresent(toolFailing, forKey: .toolFailing)
      try values.encodeIfPresent(toolHookFailed, forKey: .toolHookFailed)
      try values.encodeIfPresent(toolInputInvalidAfterMutate, forKey: .toolInputInvalidAfterMutate)
      try values.encodeIfPresent(toolOutputInvalidAfterMutate, forKey: .toolOutputInvalidAfterMutate)
      try values.encodeIfPresent(toolHandlerNoOutput, forKey: .toolHandlerNoOutput)
      try values.encodeIfPresent(toolDidNotRun, forKey: .toolDidNotRun)
      try values.encodeIfPresent(toolUnreachable, forKey: .toolUnreachable)
      try values.encodeIfPresent(toolPageNoAnswer, forKey: .toolPageNoAnswer)
      try values.encodeIfPresent(toolPageTimedOut, forKey: .toolPageTimedOut)
      try values.encodeIfPresent(toolOutputInvalid, forKey: .toolOutputInvalid)
      try values.encodeIfPresent(toolNotLoadedT2, forKey: .toolNotLoadedT2)
      try values.encodeIfPresent(toolWaitUnknown, forKey: .toolWaitUnknown)
      try values.encodeIfPresent(toolAfterUnknown, forKey: .toolAfterUnknown)
      try values.encodeIfPresent(toolWaitCycle, forKey: .toolWaitCycle)
      try values.encodeIfPresent(toolAfterField, forKey: .toolAfterField)
      try values.encodeIfPresent(toolReplacesField, forKey: .toolReplacesField)
      try values.encodeIfPresent(toolReplacesUnknown, forKey: .toolReplacesUnknown)
      try values.encodeIfPresent(toolRenderableNumber, forKey: .toolRenderableNumber)
      try values.encodeIfPresent(toolBackgroundField, forKey: .toolBackgroundField)
      try values.encodeIfPresent(toolBackgroundStarted, forKey: .toolBackgroundStarted)
      try values.encodeIfPresent(toolLateResult, forKey: .toolLateResult)
      try values.encodeIfPresent(toolNotVisible, forKey: .toolNotVisible)
      try values.encodeIfPresent(toolBuiltinNotEnabled, forKey: .toolBuiltinNotEnabled)
      try values.encodeIfPresent(toolProviderNative, forKey: .toolProviderNative)
      try values.encodeIfPresent(toolNotRegistered, forKey: .toolNotRegistered)
      try values.encodeIfPresent(toolBuiltinNeedsSnapshot, forKey: .toolBuiltinNeedsSnapshot)
      try values.encodeIfPresent(toolNotAllowed, forKey: .toolNotAllowed)
      try values.encodeIfPresent(toolNotEligible, forKey: .toolNotEligible)
      try values.encodeIfPresent(toolNotOffered, forKey: .toolNotOffered)
      try values.encodeIfPresent(toolUnsupportedType, forKey: .toolUnsupportedType)
      try values.encodeIfPresent(toolAgentCallLimit, forKey: .toolAgentCallLimit)
      try values.encodeIfPresent(toolAgentFailed, forKey: .toolAgentFailed)
      try values.encodeIfPresent(toolActivityFailed, forKey: .toolActivityFailed)
      try values.encodeIfPresent(protocolNotServed, forKey: .protocolNotServed)
      try values.encodeIfPresent(protocolProfileType, forKey: .protocolProfileType)
      try values.encodeIfPresent(protocolOptions, forKey: .protocolOptions)
      try values.encodeIfPresent(protocolOptionClash, forKey: .protocolOptionClash)
      try values.encodeIfPresent(protocolBaseOptions, forKey: .protocolBaseOptions)
      try values.encodeIfPresent(protocolIdClash, forKey: .protocolIdClash)
      try values.encodeIfPresent(protocolWsHeaders, forKey: .protocolWsHeaders)
      try values.encodeIfPresent(protocolBuiltinUnwritten, forKey: .protocolBuiltinUnwritten)
      try values.encodeIfPresent(protocolProviderMissing, forKey: .protocolProviderMissing)
      try values.encodeIfPresent(protocolConnection, forKey: .protocolConnection)
      try values.encodeIfPresent(protocolPartSchema, forKey: .protocolPartSchema)
      try values.encodeIfPresent(protocolPartInvalid, forKey: .protocolPartInvalid)
      try values.encodeIfPresent(protocolKeyInvalid, forKey: .protocolKeyInvalid)
      try values.encodeIfPresent(protocolNoKey, forKey: .protocolNoKey)
      try values.encodeIfPresent(protocolReplyShape, forKey: .protocolReplyShape)
      try values.encodeIfPresent(protocolEndpointUrl, forKey: .protocolEndpointUrl)
      try values.encodeIfPresent(protocolEndpointHost, forKey: .protocolEndpointHost)
      try values.encodeIfPresent(protocolHttp, forKey: .protocolHttp)
      try values.encodeIfPresent(protocolNoOperation, forKey: .protocolNoOperation)
      try values.encodeIfPresent(protocolDefinition, forKey: .protocolDefinition)
      try values.encodeIfPresent(protocolProviderIdClash, forKey: .protocolProviderIdClash)
      try values.encodeIfPresent(protocolHistoryNeeded, forKey: .protocolHistoryNeeded)
    }
  }

  public struct ListRow: Codable, Hashable, Sendable {
    public var title: String
    public var description: String
    public var href: String?
    public var tags: [String]
    public var extras: [[JSONValue]]

    public init(
      title: String,
      description: String,
      href: String? = nil,
      tags: [String],
      extras: [[JSONValue]]
    ) {
      self.title = title
      self.description = description
      self.href = href
      self.tags = tags
      self.extras = extras
    }
  }

  public struct LiveActiveTool: Codable, Hashable, Sendable {
    public var name: String
    public var activity: String?

    public init(
      name: String,
      activity: String? = nil
    ) {
      self.name = name
      self.activity = activity
    }
  }

  public struct LiveCallCaption: Codable, Hashable, Sendable {
    public var working: Bool
    public var interimUser: String
    public var interimAgent: String
    public var lastFinished: LiveFinishedStep?
    public var openLines: OpenLines

    public init(
      working: Bool,
      interimUser: String,
      interimAgent: String,
      lastFinished: LiveFinishedStep?,
      openLines: OpenLines
    ) {
      self.working = working
      self.interimUser = interimUser
      self.interimAgent = interimAgent
      self.lastFinished = lastFinished
      self.openLines = openLines
    }

    private enum CodingKeys: String, CodingKey {
      case working, interimUser, interimAgent, lastFinished, openLines
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.working = try values.decode(Bool.self, forKey: .working)
      self.interimUser = try values.decode(String.self, forKey: .interimUser)
      self.interimAgent = try values.decode(String.self, forKey: .interimAgent)
      self.lastFinished = try values.decode(LiveFinishedStep?.self, forKey: .lastFinished)
      self.openLines = try values.decode(OpenLines.self, forKey: .openLines)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(working, forKey: .working)
      try values.encode(interimUser, forKey: .interimUser)
      try values.encode(interimAgent, forKey: .interimAgent)
      try values.encode(lastFinished, forKey: .lastFinished)
      try values.encode(openLines, forKey: .openLines)
    }
  }

  /// Told apart by `cause`.
  public enum LiveCallEnding: Codable, Hashable, Sendable {
    case cancelled
    case user
    case agent(LiveCallEndingAgent)
    case failed(LiveCallEndingFailed)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "cause" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "cancelled": self = .cancelled
      case "user": self = .user
      case "agent": self = .agent(try LiveCallEndingAgent(from: decoder))
      case "failed": self = .failed(try LiveCallEndingFailed(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .cancelled:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("cancelled", forKey: .key)
      case .user:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("user", forKey: .key)
      case .agent(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("agent", forKey: .key)
        try value.encode(to: encoder)
      case .failed(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("failed", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct LiveCallEndingAgent: Codable, Hashable, Sendable {
    public var session: Session?

    public init(
      session: Session? = nil
    ) {
      self.session = session
    }
  }

  public struct LiveCallEndingFailed: Codable, Hashable, Sendable {
    public var failure: ClientFailure

    public init(
      failure: ClientFailure
    ) {
      self.failure = failure
    }
  }

  public struct LiveCallPress: Codable, Hashable, Sendable {
    public var does: Does
    public var label: String
    public var canPress: Bool

    public init(
      does: Does,
      label: String,
      canPress: Bool
    ) {
      self.does = does
      self.label = label
      self.canPress = canPress
    }
  }

  public struct LiveCallSettings: Codable, Hashable, Sendable {
    public var iface: Wire.ProfileInterface
    public var options: [String: String]?
    public var context: JSONValue?
    public var stated: Wire.Stated?
    public var finishedStepHoldMs: Double?
    public var reconnectDelaysMs: [Double]?
    public var connectTimeoutMs: Double?
    public var resumeOnEnded: Bool?
    public var model: String?
    public var effort: String?
    public var connection: LiveOpening?
    public var audio: LiveCallSettingsAudio?
    public var video: Video?

    public init(
      iface: Wire.ProfileInterface,
      options: [String: String]? = nil,
      context: JSONValue? = nil,
      stated: Wire.Stated? = nil,
      finishedStepHoldMs: Double? = nil,
      reconnectDelaysMs: [Double]? = nil,
      connectTimeoutMs: Double? = nil,
      resumeOnEnded: Bool? = nil,
      model: String? = nil,
      effort: String? = nil,
      connection: LiveOpening? = nil,
      audio: LiveCallSettingsAudio? = nil,
      video: Video? = nil
    ) {
      self.iface = iface
      self.options = options
      self.context = context
      self.stated = stated
      self.finishedStepHoldMs = finishedStepHoldMs
      self.reconnectDelaysMs = reconnectDelaysMs
      self.connectTimeoutMs = connectTimeoutMs
      self.resumeOnEnded = resumeOnEnded
      self.model = model
      self.effort = effort
      self.connection = connection
      self.audio = audio
      self.video = video
    }

    private enum CodingKeys: String, CodingKey {
      case iface, options, context, stated, finishedStepHoldMs, reconnectDelaysMs, connectTimeoutMs, resumeOnEnded, model, effort, connection, audio, video
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.iface = try values.decode(Wire.ProfileInterface.self, forKey: .iface)
      self.options = try values.decodeIfPresent([String: String].self, forKey: .options)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
      self.stated = try values.decodeIfPresent(Wire.Stated.self, forKey: .stated)
      self.finishedStepHoldMs = try values.decodeIfPresent(Double.self, forKey: .finishedStepHoldMs)
      self.reconnectDelaysMs = try values.decodeIfPresent([Double].self, forKey: .reconnectDelaysMs)
      self.connectTimeoutMs = try values.decodeIfPresent(Double.self, forKey: .connectTimeoutMs)
      self.resumeOnEnded = try values.decodeIfPresent(Bool.self, forKey: .resumeOnEnded)
      self.model = try values.decodeIfPresent(String.self, forKey: .model)
      self.effort = try values.decodeIfPresent(String.self, forKey: .effort)
      self.connection = try values.decodeIfPresent(LiveOpening.self, forKey: .connection)
      self.audio = try values.decodeIfPresent(LiveCallSettingsAudio.self, forKey: .audio)
      self.video = try values.decodeIfPresent(Video.self, forKey: .video)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(iface, forKey: .iface)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
      try values.encodeIfPresent(stated, forKey: .stated)
      try values.encodeIfPresent(finishedStepHoldMs, forKey: .finishedStepHoldMs)
      try values.encodeIfPresent(reconnectDelaysMs, forKey: .reconnectDelaysMs)
      try values.encodeIfPresent(connectTimeoutMs, forKey: .connectTimeoutMs)
      try values.encodeIfPresent(resumeOnEnded, forKey: .resumeOnEnded)
      try values.encodeIfPresent(model, forKey: .model)
      try values.encodeIfPresent(effort, forKey: .effort)
      try values.encodeIfPresent(connection, forKey: .connection)
      try values.encodeIfPresent(audio, forKey: .audio)
      try values.encodeIfPresent(video, forKey: .video)
    }
  }

  public struct LiveCallSettingsAudio: Codable, Hashable, Sendable {
    public var bargeInRms: Double?
    public var inputSampleRate: Double?
    public var outputSampleRate: Double?
    public var microphone: MicrophoneSettings?

    public init(
      bargeInRms: Double? = nil,
      inputSampleRate: Double? = nil,
      outputSampleRate: Double? = nil,
      microphone: MicrophoneSettings? = nil
    ) {
      self.bargeInRms = bargeInRms
      self.inputSampleRate = inputSampleRate
      self.outputSampleRate = outputSampleRate
      self.microphone = microphone
    }
  }

  public struct LiveCaptionLine: Codable, Hashable, Sendable {
    public var id: String
    public var role: Role
    public var blocks: [Wire.TranscriptBlock]

    public init(
      id: String,
      role: Role,
      blocks: [Wire.TranscriptBlock]
    ) {
      self.id = id
      self.role = role
      self.blocks = blocks
    }
  }

  public struct LiveCaptionState: Codable, Hashable, Sendable {
    public var turns: [LiveCaptionTurn]
    public var interimUser: String
    public var interimAgent: String
    public var working: Bool
    public var lastFinished: LiveFinishedStep?
    public var openLines: OpenLines

    public init(
      turns: [LiveCaptionTurn],
      interimUser: String,
      interimAgent: String,
      working: Bool,
      lastFinished: LiveFinishedStep?,
      openLines: OpenLines
    ) {
      self.turns = turns
      self.interimUser = interimUser
      self.interimAgent = interimAgent
      self.working = working
      self.lastFinished = lastFinished
      self.openLines = openLines
    }

    private enum CodingKeys: String, CodingKey {
      case turns, interimUser, interimAgent, working, lastFinished, openLines
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.turns = try values.decode([LiveCaptionTurn].self, forKey: .turns)
      self.interimUser = try values.decode(String.self, forKey: .interimUser)
      self.interimAgent = try values.decode(String.self, forKey: .interimAgent)
      self.working = try values.decode(Bool.self, forKey: .working)
      self.lastFinished = try values.decode(LiveFinishedStep?.self, forKey: .lastFinished)
      self.openLines = try values.decode(OpenLines.self, forKey: .openLines)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(turns, forKey: .turns)
      try values.encode(interimUser, forKey: .interimUser)
      try values.encode(interimAgent, forKey: .interimAgent)
      try values.encode(working, forKey: .working)
      try values.encode(lastFinished, forKey: .lastFinished)
      try values.encode(openLines, forKey: .openLines)
    }
  }

  public struct LiveCaptionTranscript: Codable, Hashable, Sendable {
    public var blocks: [Wire.TranscriptBlock]
    public var callStarts: [String]

    public init(
      blocks: [Wire.TranscriptBlock],
      callStarts: [String]
    ) {
      self.blocks = blocks
      self.callStarts = callStarts
    }
  }

  /// Told apart by `role`.
  public enum LiveCaptionTurn: Codable, Hashable, Sendable {
    case words(LiveCaptionTurnWords)
    case work(LiveCaptionTurnWork)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "role" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "user", "agent": self = .words(try LiveCaptionTurnWords(from: decoder))
      case "work": self = .work(try LiveCaptionTurnWork(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .words(let value):
        try value.encode(to: encoder)
      case .work(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("work", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var id: String? {
      switch self {
      case .words(let value): value.id
      case .work(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }

    public var line: LiveLineRef? {
      switch self {
      case .words(let value): value.line
      case .work(let value): value.line
      case .unknown: nil
      }
    }
  }

  public struct LiveCaptionTurnWords: Codable, Hashable, Sendable {
    public var id: String
    public var line: LiveLineRef
    public var role: Role
    public var text: String

    public init(
      id: String,
      line: LiveLineRef,
      role: Role,
      text: String
    ) {
      self.id = id
      self.line = line
      self.role = role
      self.text = text
    }
  }

  public struct LiveCaptionTurnWork: Codable, Hashable, Sendable {
    public var id: String
    public var line: LiveLineRef
    public var events: [LiveWorkEvent]

    public init(
      id: String,
      line: LiveLineRef,
      events: [LiveWorkEvent]
    ) {
      self.id = id
      self.line = line
      self.events = events
    }
  }

  public struct LiveClockStartCall: Codable, Hashable, Sendable {
    public var sessionActive: Bool
    public var connectedAt: Double?

    public init(
      sessionActive: Bool,
      connectedAt: Double?
    ) {
      self.sessionActive = sessionActive
      self.connectedAt = connectedAt
    }

    private enum CodingKeys: String, CodingKey {
      case sessionActive, connectedAt
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.sessionActive = try values.decode(Bool.self, forKey: .sessionActive)
      self.connectedAt = try values.decode(Double?.self, forKey: .connectedAt)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(sessionActive, forKey: .sessionActive)
      try values.encode(connectedAt, forKey: .connectedAt)
    }
  }

  public enum LiveControlId: RawRepresentable, Codable, Hashable, Sendable {
    case video
    case captions
    case call
    case mic
    case snapshot
    case minimize
    case expand
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "video": self = .video
      case "captions": self = .captions
      case "call": self = .call
      case "mic": self = .mic
      case "snapshot": self = .snapshot
      case "minimize": self = .minimize
      case "expand": self = .expand
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .video: "video"
      case .captions: "captions"
      case .call: "call"
      case .mic: "mic"
      case .snapshot: "snapshot"
      case .minimize: "minimize"
      case .expand: "expand"
      case .unknown(let value): value
      }
    }
  }

  public struct LiveControlIdsCall: Codable, Hashable, Sendable {
    public var voiceAvailable: Bool
    public var videoAvailable: Bool

    public init(
      voiceAvailable: Bool,
      videoAvailable: Bool
    ) {
      self.voiceAvailable = voiceAvailable
      self.videoAvailable = videoAvailable
    }
  }

  public struct LiveControlIdsHas: Codable, Hashable, Sendable {
    public var minimize: Bool
    public var captions: Bool
    public var expand: Bool
    public var snapshot: Bool?

    public init(
      minimize: Bool,
      captions: Bool,
      expand: Bool,
      snapshot: Bool? = nil
    ) {
      self.minimize = minimize
      self.captions = captions
      self.expand = expand
      self.snapshot = snapshot
    }
  }

  public struct LiveControlStates: Codable, Hashable, Sendable {
    public var isActive: Bool
    public var mic: LiveToggle
    public var camera: LiveToggle
    public var hasFlip: Bool
    public var hasSnapshot: Bool
    public var call: LiveCallPress

    public init(
      isActive: Bool,
      mic: LiveToggle,
      camera: LiveToggle,
      hasFlip: Bool,
      hasSnapshot: Bool,
      call: LiveCallPress
    ) {
      self.isActive = isActive
      self.mic = mic
      self.camera = camera
      self.hasFlip = hasFlip
      self.hasSnapshot = hasSnapshot
      self.call = call
    }
  }

  public struct LiveControlStatesCall: Codable, Hashable, Sendable {
    public var sessionActive: Bool
    public var isMuted: Bool
    public var isVideoOn: Bool
    public var snapshotAvailable: Bool
    public var canRestart: Bool

    public init(
      sessionActive: Bool,
      isMuted: Bool,
      isVideoOn: Bool,
      snapshotAvailable: Bool,
      canRestart: Bool
    ) {
      self.sessionActive = sessionActive
      self.isMuted = isMuted
      self.isVideoOn = isVideoOn
      self.snapshotAvailable = snapshotAvailable
      self.canRestart = canRestart
    }
  }

  public enum LiveFacingMode: RawRepresentable, Codable, Hashable, Sendable {
    case user
    case environment
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "user": self = .user
      case "environment": self = .environment
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .user: "user"
      case .environment: "environment"
      case .unknown(let value): value
      }
    }
  }

  public struct LiveFinishedStep: Codable, Hashable, Sendable {
    public var callId: String
    public var name: String
    public var activityPast: String?

    public init(
      callId: String,
      name: String,
      activityPast: String? = nil
    ) {
      self.callId = callId
      self.name = name
      self.activityPast = activityPast
    }
  }

  public struct LiveFramePointInPreviewView: Codable, Hashable, Sendable {
    public var frameWidth: Double
    public var frameHeight: Double
    public var aspectRatio: Double
    public var fit: LiveVideoFit
    public var mirrored: Bool

    public init(
      frameWidth: Double,
      frameHeight: Double,
      aspectRatio: Double,
      fit: LiveVideoFit,
      mirrored: Bool
    ) {
      self.frameWidth = frameWidth
      self.frameHeight = frameHeight
      self.aspectRatio = aspectRatio
      self.fit = fit
      self.mirrored = mirrored
    }
  }

  /// Told apart by `kind`.
  public enum LiveLineRef: Codable, Hashable, Sendable {
    case named(LiveLineRefNamed)
    case unnamed
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "named": self = .named(try LiveLineRefNamed(from: decoder))
      case "unnamed": self = .unnamed
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .named(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("named", forKey: .key)
        try value.encode(to: encoder)
      case .unnamed:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("unnamed", forKey: .key)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct LiveLineRefNamed: Codable, Hashable, Sendable {
    public var id: String

    public init(
      id: String
    ) {
      self.id = id
    }
  }

  public struct LiveOpening: Codable, Hashable, Sendable {
    public var profile: String?
    public var openMessage: JSONObject?
    public var relayUrl: String?

    public init(
      profile: String? = nil,
      openMessage: JSONObject? = nil,
      relayUrl: String? = nil
    ) {
      self.profile = profile
      self.openMessage = openMessage
      self.relayUrl = relayUrl
    }
  }

  public struct LivePicture: Codable, Hashable, Sendable {
    public var id: String
    public var mimeType: String
    public var data: String
    public var width: Double
    public var height: Double
    public var capturedAt: Double
    public var facingMode: LiveFacingMode

    public init(
      id: String,
      mimeType: String,
      data: String,
      width: Double,
      height: Double,
      capturedAt: Double,
      facingMode: LiveFacingMode
    ) {
      self.id = id
      self.mimeType = mimeType
      self.data = data
      self.width = width
      self.height = height
      self.capturedAt = capturedAt
      self.facingMode = facingMode
    }
  }

  public struct LiveSessionInfo: Codable, Hashable, Sendable {
    public var sessionId: String?
    public var profile: String?

    public init(
      sessionId: String? = nil,
      profile: String? = nil
    ) {
      self.sessionId = sessionId
      self.profile = profile
    }
  }

  public enum LiveSessionStatus: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case working
    case ready
    case disconnected
    case connecting
    case reconnecting
    case listening
    case speaking
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "working": self = .working
      case "ready": self = .ready
      case "disconnected": self = .disconnected
      case "connecting": self = .connecting
      case "reconnecting": self = .reconnecting
      case "listening": self = .listening
      case "speaking": self = .speaking
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .working: "working"
      case .ready: "ready"
      case .disconnected: "disconnected"
      case .connecting: "connecting"
      case .reconnecting: "reconnecting"
      case .listening: "listening"
      case .speaking: "speaking"
      case .unknown(let value): value
      }
    }
  }

  public enum LiveState: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case connecting
    case reconnecting
    case listening
    case speaking
    case callingTool
    case requestingMic
    case connected
    case muted
    case ended
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "connecting": self = .connecting
      case "reconnecting": self = .reconnecting
      case "listening": self = .listening
      case "speaking": self = .speaking
      case "calling_tool": self = .callingTool
      case "requesting_mic": self = .requestingMic
      case "connected": self = .connected
      case "muted": self = .muted
      case "ended": self = .ended
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .connecting: "connecting"
      case .reconnecting: "reconnecting"
      case .listening: "listening"
      case .speaking: "speaking"
      case .callingTool: "calling_tool"
      case .requestingMic: "requesting_mic"
      case .connected: "connected"
      case .muted: "muted"
      case .ended: "ended"
      case .unknown(let value): value
      }
    }
  }

  public enum LiveStateConnectPhase: RawRepresentable, Codable, Hashable, Sendable {
    case microphone
    case socket
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "microphone": self = .microphone
      case "socket": self = .socket
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .microphone: "microphone"
      case .socket: "socket"
      case .unknown(let value): value
      }
    }
  }

  public struct LiveToggle: Codable, Hashable, Sendable {
    public var isOn: Bool
    public var label: String
    public var tip: String

    public init(
      isOn: Bool,
      label: String,
      tip: String
    ) {
      self.isOn = isOn
      self.label = label
      self.tip = tip
    }
  }

  public struct LiveToolGatePrompt: Codable, Hashable, Sendable {
    public var callId: String
    public var toolName: String
    public var input: JSONObject
    public var gate: Wire.ToolGate

    public init(
      callId: String,
      toolName: String,
      input: JSONObject,
      gate: Wire.ToolGate
    ) {
      self.callId = callId
      self.toolName = toolName
      self.input = input
      self.gate = gate
    }
  }

  public enum LiveVideoFit: RawRepresentable, Codable, Hashable, Sendable {
    case cover
    case contain
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "cover": self = .cover
      case "contain": self = .contain
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .cover: "cover"
      case .contain: "contain"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `type`.
  public enum LiveWorkEvent: Codable, Hashable, Sendable {
    case thought(Wire.UserTextPartText)
    case citation(Wire.ChatLineCitation)
    case clientRenderable(Wire.ChatLineClientRenderable)
    case tool(LiveWorkEventTool)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "thought": self = .thought(try Wire.UserTextPartText(from: decoder))
      case "citation": self = .citation(try Wire.ChatLineCitation(from: decoder))
      case "client_renderable": self = .clientRenderable(try Wire.ChatLineClientRenderable(from: decoder))
      case "tool": self = .tool(try LiveWorkEventTool(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .thought(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("thought", forKey: .key)
        try value.encode(to: encoder)
      case .citation(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("citation", forKey: .key)
        try value.encode(to: encoder)
      case .clientRenderable(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("client_renderable", forKey: .key)
        try value.encode(to: encoder)
      case .tool(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct LiveWorkEventTool: Codable, Hashable, Sendable {
    public var tool: ToolCallEvent
    public var errorInternal: String?

    public init(
      tool: ToolCallEvent,
      errorInternal: String? = nil
    ) {
      self.tool = tool
      self.errorInternal = errorInternal
    }
  }

  public struct MarkArea: Codable, Hashable, Sendable {
    public var start: Int
    public var span: Int

    public init(
      start: Int,
      span: Int
    ) {
      self.start = start
      self.span = span
    }
  }

  public struct MediaBlock: Codable, Hashable, Sendable {
    public var kind: String
    public var mimeType: String
    public var data: String?
    public var uri: String?
    public var type: Wire.UserFileType?
    public var fromTool: Bool?
    public var sent: Bool?
    public var description: String?
    public var metadata: JSONObject?
    public var id: String
    public var host: JSONValue?

    public init(
      kind: String = "media",
      mimeType: String,
      data: String? = nil,
      uri: String? = nil,
      type: Wire.UserFileType? = nil,
      fromTool: Bool? = nil,
      sent: Bool? = nil,
      description: String? = nil,
      metadata: JSONObject? = nil,
      id: String,
      host: JSONValue? = nil
    ) {
      self.kind = kind
      self.mimeType = mimeType
      self.data = data
      self.uri = uri
      self.type = type
      self.fromTool = fromTool
      self.sent = sent
      self.description = description
      self.metadata = metadata
      self.id = id
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case kind, mimeType, data, uri, type, fromTool, sent, description, metadata, id, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(String.self, forKey: .kind)
      self.mimeType = try values.decode(String.self, forKey: .mimeType)
      self.data = try values.decodeIfPresent(String.self, forKey: .data)
      self.uri = try values.decodeIfPresent(String.self, forKey: .uri)
      self.type = try values.decodeIfPresent(Wire.UserFileType.self, forKey: .type)
      self.fromTool = try values.decodeIfPresent(Bool.self, forKey: .fromTool)
      self.sent = try values.decodeIfPresent(Bool.self, forKey: .sent)
      self.description = try values.decodeIfPresent(String.self, forKey: .description)
      self.metadata = try values.decodeIfPresent(JSONObject.self, forKey: .metadata)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = values.contains(.host) ? try values.decode(JSONValue.self, forKey: .host) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encode(mimeType, forKey: .mimeType)
      try values.encodeIfPresent(data, forKey: .data)
      try values.encodeIfPresent(uri, forKey: .uri)
      try values.encodeIfPresent(type, forKey: .type)
      try values.encodeIfPresent(fromTool, forKey: .fromTool)
      try values.encodeIfPresent(sent, forKey: .sent)
      try values.encodeIfPresent(description, forKey: .description)
      try values.encodeIfPresent(metadata, forKey: .metadata)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  public enum MessageTextKey: RawRepresentable, Codable, Hashable, Sendable {
    case genAiInputMessages
    case genAiOutputMessages
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "gen_ai.input.messages": self = .genAiInputMessages
      case "gen_ai.output.messages": self = .genAiOutputMessages
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .genAiInputMessages: "gen_ai.input.messages"
      case .genAiOutputMessages: "gen_ai.output.messages"
      case .unknown(let value): value
      }
    }
  }

  public struct MicrophoneSettings: Codable, Hashable, Sendable {
    public var echoCancellation: Bool?
    public var noiseSuppression: Bool?
    public var autoGainControl: Bool?

    public init(
      echoCancellation: Bool? = nil,
      noiseSuppression: Bool? = nil,
      autoGainControl: Bool? = nil
    ) {
      self.echoCancellation = echoCancellation
      self.noiseSuppression = noiseSuppression
      self.autoGainControl = autoGainControl
    }
  }

  public enum MimeType: RawRepresentable, Codable, Hashable, Sendable {
    case imagePng
    case imageJpeg
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "image/png": self = .imagePng
      case "image/jpeg": self = .imageJpeg
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .imagePng: "image/png"
      case .imageJpeg: "image/jpeg"
      case .unknown(let value): value
      }
    }
  }

  public enum NameAppears: RawRepresentable, Codable, Hashable, Sendable {
    case atStart
    case withContent
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "at-start": self = .atStart
      case "with-content": self = .withContent
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .atStart: "at-start"
      case .withContent: "with-content"
      case .unknown(let value): value
      }
    }
  }

  public struct NamedDocument: Codable, Hashable, Sendable {
    public var words: String
    public var hasFile: Bool
    public var from: String?

    public init(
      words: String,
      hasFile: Bool,
      from: String? = nil
    ) {
      self.words = words
      self.hasFile = hasFile
      self.from = from
    }
  }

  public struct NamedFile: Codable, Hashable, Sendable {
    public var mimeType: String
    public var description: String?
    public var fromTool: Bool?
    public var sent: Bool?

    public init(
      mimeType: String,
      description: String? = nil,
      fromTool: Bool? = nil,
      sent: Bool? = nil
    ) {
      self.mimeType = mimeType
      self.description = description
      self.fromTool = fromTool
      self.sent = sent
    }
  }

  public struct NotSentMessage: Codable, Hashable, Sendable {
    public var id: String
    public var at: Double
    public var draft: UserTurnDraft
    public var failure: ClientFailure?

    public init(
      id: String,
      at: Double,
      draft: UserTurnDraft,
      failure: ClientFailure? = nil
    ) {
      self.id = id
      self.at = at
      self.draft = draft
      self.failure = failure
    }
  }

  public struct NotSentNotice: Codable, Hashable, Sendable {
    public var id: String
    public var reason: String
    public var isEditable: Bool

    public init(
      id: String,
      reason: String,
      isEditable: Bool
    ) {
      self.id = id
      self.reason = reason
      self.isEditable = isEditable
    }
  }

  public enum Number: RawRepresentable, Codable, Hashable, Sendable {
    case greaterThan
    case lessThan
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "greaterThan": self = .greaterThan
      case "lessThan": self = .lessThan
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .greaterThan: "greaterThan"
      case .lessThan: "lessThan"
      case .unknown(let value): value
      }
    }
  }

  public struct NumberSeparators: Codable, Hashable, Sendable {
    public var decimal: String
    public var grouping: String

    public init(
      decimal: String,
      grouping: String
    ) {
      self.decimal = decimal
      self.grouping = grouping
    }
  }

  public struct Observability: Codable, Hashable, Sendable {
    public var record: Bool

    public init(
      record: Bool
    ) {
      self.record = record
    }
  }

  public struct OpenLines: Codable, Hashable, Sendable {
    public var user: LiveLineRef
    public var agent: LiveLineRef

    public init(
      user: LiveLineRef,
      agent: LiveLineRef
    ) {
      self.user = user
      self.agent = agent
    }
  }

  public enum Option: RawRepresentable, Codable, Hashable, Sendable {
    case isAnyOf
    case isNoneOf
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "isAnyOf": self = .isAnyOf
      case "isNoneOf": self = .isNoneOf
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .isAnyOf: "isAnyOf"
      case .isNoneOf: "isNoneOf"
      case .unknown(let value): value
      }
    }
  }

  public struct OptionPicker: Codable, Hashable, Sendable {
    public var name: String
    public var title: String
    public var choices: [Wire.Choice]
    public var value: String?

    public init(
      name: String,
      title: String,
      choices: [Wire.Choice],
      value: String?
    ) {
      self.name = name
      self.title = title
      self.choices = choices
      self.value = value
    }

    private enum CodingKeys: String, CodingKey {
      case name, title, choices, value
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.title = try values.decode(String.self, forKey: .title)
      self.choices = try values.decode([Wire.Choice].self, forKey: .choices)
      self.value = try values.decode(String?.self, forKey: .value)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encode(title, forKey: .title)
      try values.encode(choices, forKey: .choices)
      try values.encode(value, forKey: .value)
    }
  }

  /// Told apart by `status`.
  public enum OutgoingMessage: Codable, Hashable, Sendable {
    case sending(OutgoingMessageSending)
    case notSent(OutgoingMessageNotSent)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "status" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "sending": self = .sending(try OutgoingMessageSending(from: decoder))
      case "not_sent": self = .notSent(try OutgoingMessageNotSent(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .sending(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("sending", forKey: .key)
        try value.encode(to: encoder)
      case .notSent(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("not_sent", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var id: String? {
      switch self {
      case .sending(let value): value.id
      case .notSent(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }

    public var draft: UserTurnDraft? {
      switch self {
      case .sending(let value): value.draft
      case .notSent(let value): value.draft
      case .unknown: nil
      }
    }

    public var at: Double? {
      switch self {
      case .sending(let value): value.at
      case .notSent(let value): value.at
      case .unknown: nil
      }
    }

    public var blocks: [Wire.TranscriptBlock]? {
      switch self {
      case .sending(let value): value.blocks
      case .notSent(let value): value.blocks
      case .unknown: nil
      }
    }
  }

  public struct OutgoingMessageNotSent: Codable, Hashable, Sendable {
    public var id: String
    public var draft: UserTurnDraft
    public var at: Double
    public var blocks: [Wire.TranscriptBlock]
    public var failure: ClientFailure

    public init(
      id: String,
      draft: UserTurnDraft,
      at: Double,
      blocks: [Wire.TranscriptBlock],
      failure: ClientFailure
    ) {
      self.id = id
      self.draft = draft
      self.at = at
      self.blocks = blocks
      self.failure = failure
    }
  }

  public struct OutgoingMessageSending: Codable, Hashable, Sendable {
    public var id: String
    public var draft: UserTurnDraft
    public var at: Double
    public var blocks: [Wire.TranscriptBlock]

    public init(
      id: String,
      draft: UserTurnDraft,
      at: Double,
      blocks: [Wire.TranscriptBlock]
    ) {
      self.id = id
      self.draft = draft
      self.at = at
      self.blocks = blocks
    }
  }

  public struct PageDispatchResult: Codable, Hashable, Sendable {
    public var callId: String
    public var operationId: String
    public var grantId: String
    public var page: PagePart

    public init(
      callId: String,
      operationId: String,
      grantId: String,
      page: PagePart
    ) {
      self.callId = callId
      self.operationId = operationId
      self.grantId = grantId
      self.page = page
    }
  }

  public struct PagePart: Codable, Hashable, Sendable {
    public var output: JSONValue?
    public var failed: Wire.PageFailed?
    public var unanswered: Bool?

    public init(
      output: JSONValue? = nil,
      failed: Wire.PageFailed? = nil,
      unanswered: Bool? = nil
    ) {
      self.output = output
      self.failed = failed
      self.unanswered = unanswered
    }

    private enum CodingKeys: String, CodingKey {
      case output, failed, unanswered
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.failed = try values.decodeIfPresent(Wire.PageFailed.self, forKey: .failed)
      self.unanswered = try values.decodeIfPresent(Bool.self, forKey: .unanswered)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(output, forKey: .output)
      try values.encodeIfPresent(failed, forKey: .failed)
      try values.encodeIfPresent(unanswered, forKey: .unanswered)
    }
  }

  public struct PageToolMismatch: Codable, Hashable, Sendable {
    public var unanswered: [String]
    public var unused: [String]

    public init(
      unanswered: [String],
      unused: [String]
    ) {
      self.unanswered = unanswered
      self.unused = unused
    }
  }

  public struct PartBlocksPart: Codable, Hashable, Sendable {
    public var block: Wire.TranscriptBlock?
    public var blocks: [Wire.TranscriptBlock]?

    public init(
      block: Wire.TranscriptBlock? = nil,
      blocks: [Wire.TranscriptBlock]? = nil
    ) {
      self.block = block
      self.blocks = blocks
    }
  }

  public struct PendingAttachment: Codable, Hashable, Sendable {
    public var name: String
    public var mimeType: String
    public var sizeBytes: Double
    public var data: String?

    public init(
      name: String,
      mimeType: String,
      sizeBytes: Double,
      data: String? = nil
    ) {
      self.name = name
      self.mimeType = mimeType
      self.sizeBytes = sizeBytes
      self.data = data
    }
  }

  public struct PendingMessage: Codable, Hashable, Sendable {
    public var id: String
    public var draft: UserTurnDraft

    public init(
      id: String,
      draft: UserTurnDraft
    ) {
      self.id = id
      self.draft = draft
    }
  }

  public struct PendingPlan: Codable, Hashable, Sendable {
    public var state: PendingPlanState
    public var label: String
    public var description: String
    public var buttons: [Button]

    public init(
      state: PendingPlanState,
      label: String,
      description: String,
      buttons: [Button]
    ) {
      self.state = state
      self.label = label
      self.description = description
      self.buttons = buttons
    }
  }

  public enum PendingPlanState: RawRepresentable, Codable, Hashable, Sendable {
    case steer
    case queue
    case stash
    case saved
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "steer": self = .steer
      case "queue": self = .queue
      case "stash": self = .stash
      case "saved": self = .saved
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .steer: "steer"
      case .queue: "queue"
      case .stash: "stash"
      case .saved: "saved"
      case .unknown(let value): value
      }
    }
  }

  public enum PendingPress: RawRepresentable, Codable, Hashable, Sendable {
    case queue
    case sendNow
    case edit
    case moveUp
    case moveDown
    case remove
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "queue": self = .queue
      case "send_now": self = .sendNow
      case "edit": self = .edit
      case "move_up": self = .moveUp
      case "move_down": self = .moveDown
      case "remove": self = .remove
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .queue: "queue"
      case .sendNow: "send_now"
      case .edit: "edit"
      case .moveUp: "move_up"
      case .moveDown: "move_down"
      case .remove: "remove"
      case .unknown(let value): value
      }
    }
  }

  public struct PerInput: Codable, Hashable, Sendable {
    public var accept: [String]
    public var max: Double

    public init(
      accept: [String],
      max: Double
    ) {
      self.accept = accept
      self.max = max
    }
  }

  public enum Phase: RawRepresentable, Codable, Hashable, Sendable {
    case working
    case worked
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "working": self = .working
      case "worked": self = .worked
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .working: "working"
      case .worked: "worked"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `kind`.
  public enum PlainReading: Codable, Hashable, Sendable {
    case none
    case boolean(PlainReadingBoolean)
    case number(PlainReadingNumber)
    case link(PlainReadingLink)
    case date(PlainReadingDate)
    case dateTime(PlainReadingDate)
    case text(Wire.UserTextPartText)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "none": self = .none
      case "boolean": self = .boolean(try PlainReadingBoolean(from: decoder))
      case "number": self = .number(try PlainReadingNumber(from: decoder))
      case "link": self = .link(try PlainReadingLink(from: decoder))
      case "date": self = .date(try PlainReadingDate(from: decoder))
      case "date-time": self = .dateTime(try PlainReadingDate(from: decoder))
      case "text": self = .text(try Wire.UserTextPartText(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .none:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("none", forKey: .key)
      case .boolean(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("boolean", forKey: .key)
        try value.encode(to: encoder)
      case .number(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("number", forKey: .key)
        try value.encode(to: encoder)
      case .link(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("link", forKey: .key)
        try value.encode(to: encoder)
      case .date(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("date", forKey: .key)
        try value.encode(to: encoder)
      case .dateTime(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("date-time", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct PlainReadingBoolean: Codable, Hashable, Sendable {
    public var value: Bool

    public init(
      value: Bool
    ) {
      self.value = value
    }
  }

  public struct PlainReadingDate: Codable, Hashable, Sendable {
    public var date: Date

    public init(
      date: Date
    ) {
      self.date = date
    }
  }

  public struct PlainReadingLink: Codable, Hashable, Sendable {
    public var href: String

    public init(
      href: String
    ) {
      self.href = href
    }
  }

  public struct PlainReadingNumber: Codable, Hashable, Sendable {
    public var value: Double
    public var unit: String?

    public init(
      value: Double,
      unit: String? = nil
    ) {
      self.value = value
      self.unit = unit
    }
  }

  public struct QrModule: Codable, Hashable, Sendable {
    public var x: Double
    public var y: Double

    public init(
      x: Double,
      y: Double
    ) {
      self.x = x
      self.y = y
    }
  }

  public struct QrShape: Codable, Hashable, Sendable {
    public var size: Int
    public var modules: [QrModule]
    public var eyes: [QrModule]
    public var markArea: MarkArea?

    public init(
      size: Int,
      modules: [QrModule],
      eyes: [QrModule],
      markArea: MarkArea?
    ) {
      self.size = size
      self.modules = modules
      self.eyes = eyes
      self.markArea = markArea
    }

    private enum CodingKeys: String, CodingKey {
      case size, modules, eyes, markArea
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.size = try values.decode(Int.self, forKey: .size)
      self.modules = try values.decode([QrModule].self, forKey: .modules)
      self.eyes = try values.decode([QrModule].self, forKey: .eyes)
      self.markArea = try values.decode(MarkArea?.self, forKey: .markArea)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(size, forKey: .size)
      try values.encode(modules, forKey: .modules)
      try values.encode(eyes, forKey: .eyes)
      try values.encode(markArea, forKey: .markArea)
    }
  }

  public struct QrShapeOptions: Codable, Hashable, Sendable {
    public var hasMark: Bool

    public init(
      hasMark: Bool
    ) {
      self.hasMark = hasMark
    }
  }

  public struct QueryMatch: Codable, Hashable, Sendable {
    public var index: Int
    public var closeness: Double

    public init(
      index: Int,
      closeness: Double
    ) {
      self.index = index
      self.closeness = closeness
    }
  }

  public enum RefusedInputReason: RawRepresentable, Codable, Hashable, Sendable {
    case emptyInput
    case textOff
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "empty_input": self = .emptyInput
      case "text_off": self = .textOff
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .emptyInput: "empty_input"
      case .textOff: "text_off"
      case .unknown(let value): value
      }
    }
  }

  public struct ReplyFileName: Codable, Hashable, Sendable {
    public var name: String
    public var kind: String
    public var openLabel: String?

    public init(
      name: String,
      kind: String,
      openLabel: String? = nil
    ) {
      self.name = name
      self.kind = kind
      self.openLabel = openLabel
    }
  }

  /// Told apart by `kind`.
  public enum ReplyPart: Codable, Hashable, Sendable {
    case block(ReplyPartBlock)
    case tools(ReplyPartTools)
    case ask(ReplyPartAsk)
    case renderable(ReplyPartRenderable)
    case gallery(ReplyPartGallery)
    case sources(ReplyPartSources)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "block": self = .block(try ReplyPartBlock(from: decoder))
      case "tools": self = .tools(try ReplyPartTools(from: decoder))
      case "ask": self = .ask(try ReplyPartAsk(from: decoder))
      case "renderable": self = .renderable(try ReplyPartRenderable(from: decoder))
      case "gallery": self = .gallery(try ReplyPartGallery(from: decoder))
      case "sources": self = .sources(try ReplyPartSources(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .block(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("block", forKey: .key)
        try value.encode(to: encoder)
      case .tools(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tools", forKey: .key)
        try value.encode(to: encoder)
      case .ask(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ask", forKey: .key)
        try value.encode(to: encoder)
      case .renderable(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("renderable", forKey: .key)
        try value.encode(to: encoder)
      case .gallery(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("gallery", forKey: .key)
        try value.encode(to: encoder)
      case .sources(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("sources", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var key: String? {
      switch self {
      case .block(let value): value.key
      case .tools(let value): value.key
      case .ask(let value): value.key
      case .renderable(let value): value.key
      case .gallery(let value): value.key
      case .sources(let value): value.key
      case .unknown(let value): value["key"]?.string
      }
    }

    public var streaming: Bool? {
      switch self {
      case .block(let value): value.streaming
      case .tools(let value): value.streaming
      case .ask(let value): value.streaming
      case .renderable(let value): value.streaming
      case .gallery(let value): value.streaming
      case .sources(let value): value.streaming
      case .unknown: nil
      }
    }

    public var signedIn: [SignedInRow]? {
      switch self {
      case .block(let value): value.signedIn
      case .tools(let value): value.signedIn
      case .ask(let value): value.signedIn
      case .renderable(let value): value.signedIn
      case .gallery(let value): value.signedIn
      case .sources(let value): value.signedIn
      case .unknown: nil
      }
    }
  }

  public struct ReplyPartAsk: Codable, Hashable, Sendable {
    public var key: String
    public var streaming: Bool
    public var signedIn: [SignedInRow]
    public var asked: AwaitingToolContext
    public var call: ToolCallRow
    public var answers: AskSent?
    public var block: ToolBlock

    public init(
      key: String,
      streaming: Bool,
      signedIn: [SignedInRow],
      asked: AwaitingToolContext,
      call: ToolCallRow,
      answers: AskSent? = nil,
      block: ToolBlock
    ) {
      self.key = key
      self.streaming = streaming
      self.signedIn = signedIn
      self.asked = asked
      self.call = call
      self.answers = answers
      self.block = block
    }
  }

  public struct ReplyPartBlock: Codable, Hashable, Sendable {
    public var key: String
    public var streaming: Bool
    public var signedIn: [SignedInRow]
    public var block: Wire.TranscriptBlock

    public init(
      key: String,
      streaming: Bool,
      signedIn: [SignedInRow],
      block: Wire.TranscriptBlock
    ) {
      self.key = key
      self.streaming = streaming
      self.signedIn = signedIn
      self.block = block
    }
  }

  public struct ReplyPartGallery: Codable, Hashable, Sendable {
    public var key: String
    public var streaming: Bool
    public var signedIn: [SignedInRow]
    public var blocks: [MediaBlock]

    public init(
      key: String,
      streaming: Bool,
      signedIn: [SignedInRow],
      blocks: [MediaBlock]
    ) {
      self.key = key
      self.streaming = streaming
      self.signedIn = signedIn
      self.blocks = blocks
    }
  }

  public struct ReplyPartRenderable: Codable, Hashable, Sendable {
    public var key: String
    public var streaming: Bool
    public var signedIn: [SignedInRow]
    public var block: ClientRenderableBlock

    public init(
      key: String,
      streaming: Bool,
      signedIn: [SignedInRow],
      block: ClientRenderableBlock
    ) {
      self.key = key
      self.streaming = streaming
      self.signedIn = signedIn
      self.block = block
    }
  }

  public struct ReplyPartSources: Codable, Hashable, Sendable {
    public var key: String
    public var streaming: Bool
    public var signedIn: [SignedInRow]
    public var citations: [SourceCitation]
    public var blocks: [CitationBlock]

    public init(
      key: String,
      streaming: Bool,
      signedIn: [SignedInRow],
      citations: [SourceCitation],
      blocks: [CitationBlock]
    ) {
      self.key = key
      self.streaming = streaming
      self.signedIn = signedIn
      self.citations = citations
      self.blocks = blocks
    }
  }

  public struct ReplyPartTools: Codable, Hashable, Sendable {
    public var key: String
    public var streaming: Bool
    public var signedIn: [SignedInRow]
    public var blocks: [Block]
    public var calls: [ToolCallRow]

    public init(
      key: String,
      streaming: Bool,
      signedIn: [SignedInRow],
      blocks: [Block],
      calls: [ToolCallRow]
    ) {
      self.key = key
      self.streaming = streaming
      self.signedIn = signedIn
      self.blocks = blocks
      self.calls = calls
    }
  }

  public struct ReplyWork: Codable, Hashable, Sendable {
    public var phase: Phase
    public var since: Double?
    public var elapsedMs: Double?

    public init(
      phase: Phase,
      since: Double? = nil,
      elapsedMs: Double? = nil
    ) {
      self.phase = phase
      self.since = since
      self.elapsedMs = elapsedMs
    }
  }

  public struct RequestStanding: Codable, Hashable, Sendable {
    public var isReady: Bool
    public var note: String?

    public init(
      isReady: Bool,
      note: String? = nil
    ) {
      self.isReady = isReady
      self.note = note
    }
  }

  /// Told apart by `kind`.
  public enum ResultChart: Codable, Hashable, Sendable {
    case time(ResultChartTime)
    case category(ResultChartCategory)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "time": self = .time(try ResultChartTime(from: decoder))
      case "category": self = .category(try ResultChartCategory(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .time(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("time", forKey: .key)
        try value.encode(to: encoder)
      case .category(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("category", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var key: String? {
      switch self {
      case .time(let value): value.key
      case .category(let value): value.key
      case .unknown(let value): value["key"]?.string
      }
    }

    public var title: String? {
      switch self {
      case .time(let value): value.title
      case .category(let value): value.title
      case .unknown(let value): value["title"]?.string
      }
    }
  }

  public struct ResultChartCategory: Codable, Hashable, Sendable {
    public var key: String
    public var title: String
    public var series: ResultSeries
    public var rows: [Row]

    public init(
      key: String,
      title: String,
      series: ResultSeries,
      rows: [Row]
    ) {
      self.key = key
      self.title = title
      self.series = series
      self.rows = rows
    }
  }

  public struct ResultChartTime: Codable, Hashable, Sendable {
    public var key: String
    public var title: String
    public var x: String
    public var series: [ResultSeries]
    public var rows: [JSONValue]

    public init(
      key: String,
      title: String,
      x: String,
      series: [ResultSeries],
      rows: [JSONValue]
    ) {
      self.key = key
      self.title = title
      self.x = x
      self.series = series
      self.rows = rows
    }
  }

  public struct ResultFigure: Codable, Hashable, Sendable {
    public var key: String
    public var label: String
    public var value: Double
    public var unit: String?

    public init(
      key: String,
      label: String,
      value: Double,
      unit: String? = nil
    ) {
      self.key = key
      self.label = label
      self.value = value
      self.unit = unit
    }
  }

  public struct ResultImage: Codable, Hashable, Sendable {
    public var src: String
    public var alt: String

    public init(
      src: String,
      alt: String
    ) {
      self.src = src
      self.alt = alt
    }
  }

  public struct ResultLayout: Codable, Hashable, Sendable {
    public var figures: [ResultFigure]
    public var charts: [ResultChart]

    public init(
      figures: [ResultFigure],
      charts: [ResultChart]
    ) {
      self.figures = figures
      self.charts = charts
    }
  }

  public struct ResultMedia: Codable, Hashable, Sendable {
    public var type: String
    public var mimeType: String?
    public var data: String?
    public var uri: String?
    public var description: String?
    public var metadata: JSONObject?

    public init(
      type: String,
      mimeType: String? = nil,
      data: String? = nil,
      uri: String? = nil,
      description: String? = nil,
      metadata: JSONObject? = nil
    ) {
      self.type = type
      self.mimeType = mimeType
      self.data = data
      self.uri = uri
      self.description = description
      self.metadata = metadata
    }
  }

  public struct ResultMetaResult: Codable, Hashable, Sendable {
    public var model: String
    public var usage: Usage?
    public var elapsedMs: Double?
    public var tokens: String

    public init(
      model: String,
      usage: Usage? = nil,
      elapsedMs: Double? = nil,
      tokens: String
    ) {
      self.model = model
      self.usage = usage
      self.elapsedMs = elapsedMs
      self.tokens = tokens
    }
  }

  public struct ResultSeries: Codable, Hashable, Sendable {
    public var key: String
    public var label: String
    public var unit: String?

    public init(
      key: String,
      label: String,
      unit: String? = nil
    ) {
      self.key = key
      self.label = label
      self.unit = unit
    }
  }

  public struct ReturnedMedia: Codable, Hashable, Sendable {
    public var images: [ResultImage]
    public var audio: [ReturnedMediaAudio]

    public init(
      images: [ResultImage],
      audio: [ReturnedMediaAudio]
    ) {
      self.images = images
      self.audio = audio
    }
  }

  public struct ReturnedMediaAudio: Codable, Hashable, Sendable {
    public var src: String
    public var mimeType: String?

    public init(
      src: String,
      mimeType: String? = nil
    ) {
      self.src = src
      self.mimeType = mimeType
    }
  }

  public enum Role: RawRepresentable, Codable, Hashable, Sendable {
    case user
    case agent
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "user": self = .user
      case "agent": self = .agent
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .user: "user"
      case .agent: "agent"
      case .unknown(let value): value
      }
    }
  }

  public struct Row: Codable, Hashable, Sendable {
    public var label: String
    public var value: Double

    public init(
      label: String,
      value: Double
    ) {
      self.label = label
      self.value = value
    }
  }

  public struct RowHeading: Codable, Hashable, Sendable {
    public var title: String?
    public var tags: [String]
    public var rest: JSONValue?

    public init(
      title: String? = nil,
      tags: [String],
      rest: JSONValue? = nil
    ) {
      self.title = title
      self.tags = tags
      self.rest = rest
    }

    private enum CodingKeys: String, CodingKey {
      case title, tags, rest
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.title = try values.decodeIfPresent(String.self, forKey: .title)
      self.tags = try values.decode([String].self, forKey: .tags)
      self.rest = values.contains(.rest) ? try values.decode(JSONValue.self, forKey: .rest) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(title, forKey: .title)
      try values.encode(tags, forKey: .tags)
      try values.encodeIfPresent(rest, forKey: .rest)
    }
  }

  public struct RunScope: Codable, Hashable, Sendable {
    public var conversation: String?
    public var turnId: String?
    public var id: String?

    public init(
      conversation: String? = nil,
      turnId: String? = nil,
      id: String? = nil
    ) {
      self.conversation = conversation
      self.turnId = turnId
      self.id = id
    }
  }

  public struct RunningReply: Codable, Hashable, Sendable {
    public var since: Double
    public var prompt: [Wire.TranscriptBlock]
    public var heldUntil: Double

    public init(
      since: Double,
      prompt: [Wire.TranscriptBlock],
      heldUntil: Double
    ) {
      self.since = since
      self.prompt = prompt
      self.heldUntil = heldUntil
    }
  }

  public struct RunningTool: Codable, Hashable, Sendable {
    public var callId: String
    public var label: String
    public var tool: String
    public var unlabelledTool: String?

    public init(
      callId: String,
      label: String,
      tool: String,
      unlabelledTool: String? = nil
    ) {
      self.callId = callId
      self.label = label
      self.tool = tool
      self.unlabelledTool = unlabelledTool
    }
  }

  public struct Saved: Codable, Hashable, Sendable {
    public var landsAs: [String]

    public init(
      landsAs: [String]
    ) {
      self.landsAs = landsAs
    }
  }

  public enum ScalarValue: Codable, Hashable, Sendable {
    case number(Double)
    case bool(Bool)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(Double.self) { self = .number(read); return }
      if let read = try? value.decode(Bool.self) { self = .bool(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .number(let read): try value.encode(read)
      case .bool(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public struct SchemaBranch: Codable, Hashable, Sendable {
    public var label: String
    public var key: String
    public var `is`: Is?
    public var body: JSONValue?

    public init(
      label: String,
      key: String,
      `is`: Is? = nil,
      body: JSONValue? = nil
    ) {
      self.label = label
      self.key = key
      self.is = `is`
      self.body = body
    }

    private enum CodingKeys: String, CodingKey {
      case label, key, `is`, body
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.label = try values.decode(String.self, forKey: .label)
      self.key = try values.decode(String.self, forKey: .key)
      self.is = try values.decodeIfPresent(Is.self, forKey: .is)
      self.body = values.contains(.body) ? try values.decode(JSONValue.self, forKey: .body) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(label, forKey: .label)
      try values.encode(key, forKey: .key)
      try values.encodeIfPresent(`is`, forKey: .is)
      try values.encodeIfPresent(body, forKey: .body)
    }
  }

  /// Told apart by `kind`.
  public enum SchemaControl: Codable, Hashable, Sendable {
    case choice(SchemaControlChoice)
    case range(SchemaControlRange)
    case number(SchemaControlNumber)
    case `switch`
    case date
    case text(SchemaControlText)
    case choices(SchemaControlChoices)
    case words(SchemaControlWords)
    case rows(SchemaControlRows)
    case group(SchemaControlGroup)
    case branches(SchemaControlBranches)
    case json
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "choice": self = .choice(try SchemaControlChoice(from: decoder))
      case "range": self = .range(try SchemaControlRange(from: decoder))
      case "number": self = .number(try SchemaControlNumber(from: decoder))
      case "switch": self = .switch
      case "date": self = .date
      case "text": self = .text(try SchemaControlText(from: decoder))
      case "choices": self = .choices(try SchemaControlChoices(from: decoder))
      case "words": self = .words(try SchemaControlWords(from: decoder))
      case "rows": self = .rows(try SchemaControlRows(from: decoder))
      case "group": self = .group(try SchemaControlGroup(from: decoder))
      case "branches": self = .branches(try SchemaControlBranches(from: decoder))
      case "json": self = .json
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .choice(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("choice", forKey: .key)
        try value.encode(to: encoder)
      case .range(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("range", forKey: .key)
        try value.encode(to: encoder)
      case .number(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("number", forKey: .key)
        try value.encode(to: encoder)
      case .switch:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("switch", forKey: .key)
      case .date:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("date", forKey: .key)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .choices(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("choices", forKey: .key)
        try value.encode(to: encoder)
      case .words(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("words", forKey: .key)
        try value.encode(to: encoder)
      case .rows(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("rows", forKey: .key)
        try value.encode(to: encoder)
      case .group(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("group", forKey: .key)
        try value.encode(to: encoder)
      case .branches(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("branches", forKey: .key)
        try value.encode(to: encoder)
      case .json:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("json", forKey: .key)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct SchemaControlBranches: Codable, Hashable, Sendable {
    public var branches: [SchemaBranch]
    public var isMenu: Bool

    public init(
      branches: [SchemaBranch],
      isMenu: Bool
    ) {
      self.branches = branches
      self.isMenu = isMenu
    }
  }

  public struct SchemaControlChoice: Codable, Hashable, Sendable {
    public var options: [String]
    public var isMenu: Bool

    public init(
      options: [String],
      isMenu: Bool
    ) {
      self.options = options
      self.isMenu = isMenu
    }
  }

  public struct SchemaControlChoices: Codable, Hashable, Sendable {
    public var options: [String]

    public init(
      options: [String]
    ) {
      self.options = options
    }
  }

  public struct SchemaControlGroup: Codable, Hashable, Sendable {
    public var schema: JSONValue?

    public init(
      schema: JSONValue? = nil
    ) {
      self.schema = schema
    }

    private enum CodingKeys: String, CodingKey {
      case schema
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.schema = values.contains(.schema) ? try values.decode(JSONValue.self, forKey: .schema) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(schema, forKey: .schema)
    }
  }

  public struct SchemaControlNumber: Codable, Hashable, Sendable {
    public var isInteger: Bool
    public var min: Double?
    public var max: Double?

    public init(
      isInteger: Bool,
      min: Double? = nil,
      max: Double? = nil
    ) {
      self.isInteger = isInteger
      self.min = min
      self.max = max
    }
  }

  public struct SchemaControlRange: Codable, Hashable, Sendable {
    public var min: Double
    public var max: Double

    public init(
      min: Double,
      max: Double
    ) {
      self.min = min
      self.max = max
    }
  }

  public struct SchemaControlRows: Codable, Hashable, Sendable {
    public var item: JSONValue?

    public init(
      item: JSONValue? = nil
    ) {
      self.item = item
    }

    private enum CodingKeys: String, CodingKey {
      case item
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.item = values.contains(.item) ? try values.decode(JSONValue.self, forKey: .item) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(item, forKey: .item)
    }
  }

  public struct SchemaControlText: Codable, Hashable, Sendable {
    public var isLong: Bool
    public var type: TextType

    public init(
      isLong: Bool,
      type: TextType
    ) {
      self.isLong = isLong
      self.type = type
    }
  }

  public struct SchemaControlWords: Codable, Hashable, Sendable {
    public var areNumbers: Bool?

    public init(
      areNumbers: Bool? = nil
    ) {
      self.areNumbers = areNumbers
    }
  }

  public struct SchemaField: Codable, Hashable, Sendable {
    public var key: String
    public var label: String
    public var description: String?
    public var isRequired: Bool
    public var isNullable: Bool?
    public var control: SchemaControl

    public init(
      key: String,
      label: String,
      description: String? = nil,
      isRequired: Bool,
      isNullable: Bool? = nil,
      control: SchemaControl
    ) {
      self.key = key
      self.label = label
      self.description = description
      self.isRequired = isRequired
      self.isNullable = isNullable
      self.control = control
    }
  }

  public struct ScoreLevel: Codable, Hashable, Sendable {
    public var label: String
    public var name: String
    public var share: Double

    public init(
      label: String,
      name: String,
      share: Double
    ) {
      self.label = label
      self.name = name
      self.share = share
    }
  }

  public struct ScoreReading: Codable, Hashable, Sendable {
    public var levels: [ScoreLevel]
    public var nearest: Int
    public var place: Double

    public init(
      levels: [ScoreLevel],
      nearest: Int,
      place: Double
    ) {
      self.levels = levels
      self.nearest = nearest
      self.place = place
    }
  }

  public struct Section: Codable, Hashable, Sendable {
    public var key: String
    public var title: String
    public var value: JSONValue?
    public var units: JSONValue?

    public init(
      key: String,
      title: String,
      value: JSONValue? = nil,
      units: JSONValue? = nil
    ) {
      self.key = key
      self.title = title
      self.value = value
      self.units = units
    }

    private enum CodingKeys: String, CodingKey {
      case key, title, value, units
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.key = try values.decode(String.self, forKey: .key)
      self.title = try values.decode(String.self, forKey: .title)
      self.value = values.contains(.value) ? try values.decode(JSONValue.self, forKey: .value) : nil
      self.units = values.contains(.units) ? try values.decode(JSONValue.self, forKey: .units) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(key, forKey: .key)
      try values.encode(title, forKey: .title)
      try values.encodeIfPresent(value, forKey: .value)
      try values.encodeIfPresent(units, forKey: .units)
    }
  }

  public struct SendMenuItem: Codable, Hashable, Sendable {
    public var action: ComposerMenuAction
    public var label: String
    public var description: String

    public init(
      action: ComposerMenuAction,
      label: String,
      description: String
    ) {
      self.action = action
      self.label = label
      self.description = description
    }
  }

  public struct SendTextOptions: Codable, Hashable, Sendable {
    public var files: [ClientFile]?
    public var voice: [ClientFile]?
    public var model: String?
    public var effort: String?

    public init(
      files: [ClientFile]? = nil,
      voice: [ClientFile]? = nil,
      model: String? = nil,
      effort: String? = nil
    ) {
      self.files = files
      self.voice = voice
      self.model = model
      self.effort = effort
    }
  }

  public struct SentFile: Codable, Hashable, Sendable {
    public var type: Wire.UserFileType?
    public var name: String
    public var mimeType: String
    public var data: String?
    public var uri: String?
    public var metadata: JSONObject?

    public init(
      type: Wire.UserFileType? = nil,
      name: String,
      mimeType: String,
      data: String? = nil,
      uri: String? = nil,
      metadata: JSONObject? = nil
    ) {
      self.type = type
      self.name = name
      self.mimeType = mimeType
      self.data = data
      self.uri = uri
      self.metadata = metadata
    }
  }

  /// Told apart by `kind`.
  public enum SentPart: Codable, Hashable, Sendable {
    case pictures(SentPartPictures)
    case block(SentPartBlock)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "pictures": self = .pictures(try SentPartPictures(from: decoder))
      case "block": self = .block(try SentPartBlock(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .pictures(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("pictures", forKey: .key)
        try value.encode(to: encoder)
      case .block(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("block", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var key: String? {
      switch self {
      case .pictures(let value): value.key
      case .block(let value): value.key
      case .unknown(let value): value["key"]?.string
      }
    }
  }

  public struct SentPartBlock: Codable, Hashable, Sendable {
    public var key: String
    public var block: Wire.TranscriptBlock

    public init(
      key: String,
      block: Wire.TranscriptBlock
    ) {
      self.key = key
      self.block = block
    }
  }

  public struct SentPartPictures: Codable, Hashable, Sendable {
    public var key: String
    public var blocks: [UserAttachmentBlock]

    public init(
      key: String,
      blocks: [UserAttachmentBlock]
    ) {
      self.key = key
      self.blocks = blocks
    }
  }

  public struct SentTurn: Codable, Hashable, Sendable {
    public var blocks: [Wire.TranscriptBlock]

    public init(
      blocks: [Wire.TranscriptBlock]
    ) {
      self.blocks = blocks
    }
  }

  public struct Session: Codable, Hashable, Sendable {
    public var kind: String
    public var timeLeftMs: Double?
    public var ended: Wire.Ended
    public var message: String

    public init(
      kind: String = "ended",
      timeLeftMs: Double? = nil,
      ended: Wire.Ended,
      message: String
    ) {
      self.kind = kind
      self.timeLeftMs = timeLeftMs
      self.ended = ended
      self.message = message
    }
  }

  /// Told apart by `kind`.
  public enum Shape: Codable, Hashable, Sendable {
    case json
    case none
    case plain
    case tokens(ShapeTokens)
    case list(ShapeList)
    case table(ShapeTable)
    case rows(ShapeTokens)
    case fields(ShapeFields)
    case parts(ShapeParts)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "json": self = .json
      case "none": self = .none
      case "plain": self = .plain
      case "tokens": self = .tokens(try ShapeTokens(from: decoder))
      case "list": self = .list(try ShapeList(from: decoder))
      case "table": self = .table(try ShapeTable(from: decoder))
      case "rows": self = .rows(try ShapeTokens(from: decoder))
      case "fields": self = .fields(try ShapeFields(from: decoder))
      case "parts": self = .parts(try ShapeParts(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .json:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("json", forKey: .key)
      case .none:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("none", forKey: .key)
      case .plain:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("plain", forKey: .key)
      case .tokens(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tokens", forKey: .key)
        try value.encode(to: encoder)
      case .list(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("list", forKey: .key)
        try value.encode(to: encoder)
      case .table(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("table", forKey: .key)
        try value.encode(to: encoder)
      case .rows(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("rows", forKey: .key)
        try value.encode(to: encoder)
      case .fields(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("fields", forKey: .key)
        try value.encode(to: encoder)
      case .parts(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("parts", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct ShapeFields: Codable, Hashable, Sendable {
    public var row: JSONValue?

    public init(
      row: JSONValue? = nil
    ) {
      self.row = row
    }

    private enum CodingKeys: String, CodingKey {
      case row
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.row = values.contains(.row) ? try values.decode(JSONValue.self, forKey: .row) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(row, forKey: .row)
    }
  }

  public struct ShapeList: Codable, Hashable, Sendable {
    public var rows: [ListRow]

    public init(
      rows: [ListRow]
    ) {
      self.rows = rows
    }
  }

  public struct ShapeParts: Codable, Hashable, Sendable {
    public var parts: [InteractionPart]

    public init(
      parts: [InteractionPart]
    ) {
      self.parts = parts
    }
  }

  public struct ShapeTable: Codable, Hashable, Sendable {
    public var columns: [String]
    public var rows: [JSONValue]

    public init(
      columns: [String],
      rows: [JSONValue]
    ) {
      self.columns = columns
      self.rows = rows
    }
  }

  public struct ShapeTokens: Codable, Hashable, Sendable {
    public var items: [JSONValue]

    public init(
      items: [JSONValue]
    ) {
      self.items = items
    }
  }

  public struct ShownField: Codable, Hashable, Sendable {
    public var key: String
    public var label: String
    public var reading: ShownReading
    public var tokens: [String]?

    public init(
      key: String,
      label: String,
      reading: ShownReading,
      tokens: [String]? = nil
    ) {
      self.key = key
      self.label = label
      self.reading = reading
      self.tokens = tokens
    }
  }

  public struct ShownFold: Codable, Hashable, Sendable {
    public var key: String
    public var title: String
    public var tags: [String]
    public var value: JSONValue?
    public var units: JSONValue?
    public var startsOpen: Bool

    public init(
      key: String,
      title: String,
      tags: [String],
      value: JSONValue? = nil,
      units: JSONValue? = nil,
      startsOpen: Bool
    ) {
      self.key = key
      self.title = title
      self.tags = tags
      self.value = value
      self.units = units
      self.startsOpen = startsOpen
    }

    private enum CodingKeys: String, CodingKey {
      case key, title, tags, value, units, startsOpen
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.key = try values.decode(String.self, forKey: .key)
      self.title = try values.decode(String.self, forKey: .title)
      self.tags = try values.decode([String].self, forKey: .tags)
      self.value = values.contains(.value) ? try values.decode(JSONValue.self, forKey: .value) : nil
      self.units = values.contains(.units) ? try values.decode(JSONValue.self, forKey: .units) : nil
      self.startsOpen = try values.decode(Bool.self, forKey: .startsOpen)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(key, forKey: .key)
      try values.encode(title, forKey: .title)
      try values.encode(tags, forKey: .tags)
      try values.encodeIfPresent(value, forKey: .value)
      try values.encodeIfPresent(units, forKey: .units)
      try values.encode(startsOpen, forKey: .startsOpen)
    }
  }

  public struct ShownListRow: Codable, Hashable, Sendable {
    public var title: String
    public var description: String
    public var href: String?
    public var tags: [String]
    public var extras: [ShownField]

    public init(
      title: String,
      description: String,
      href: String? = nil,
      tags: [String],
      extras: [ShownField]
    ) {
      self.title = title
      self.description = description
      self.href = href
      self.tags = tags
      self.extras = extras
    }
  }

  /// Told apart by `kind`.
  public enum ShownNode: Codable, Hashable, Sendable {
    case json(Wire.UserTextPartText)
    case none(Wire.UserTextPartText)
    case plain(ShownNodePlain)
    case tokens(ShownNodeTokens)
    case list(ShownNodeList)
    case table(ShownNodeTable)
    case rows(ShownNodeRows)
    case fields(ShownNodeFields)
    case parts(ShownNodeParts)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "json": self = .json(try Wire.UserTextPartText(from: decoder))
      case "none": self = .none(try Wire.UserTextPartText(from: decoder))
      case "plain": self = .plain(try ShownNodePlain(from: decoder))
      case "tokens": self = .tokens(try ShownNodeTokens(from: decoder))
      case "list": self = .list(try ShownNodeList(from: decoder))
      case "table": self = .table(try ShownNodeTable(from: decoder))
      case "rows": self = .rows(try ShownNodeRows(from: decoder))
      case "fields": self = .fields(try ShownNodeFields(from: decoder))
      case "parts": self = .parts(try ShownNodeParts(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .json(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("json", forKey: .key)
        try value.encode(to: encoder)
      case .none(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("none", forKey: .key)
        try value.encode(to: encoder)
      case .plain(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("plain", forKey: .key)
        try value.encode(to: encoder)
      case .tokens(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tokens", forKey: .key)
        try value.encode(to: encoder)
      case .list(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("list", forKey: .key)
        try value.encode(to: encoder)
      case .table(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("table", forKey: .key)
        try value.encode(to: encoder)
      case .rows(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("rows", forKey: .key)
        try value.encode(to: encoder)
      case .fields(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("fields", forKey: .key)
        try value.encode(to: encoder)
      case .parts(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("parts", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct ShownNodeFields: Codable, Hashable, Sendable {
    public var fields: [ShownField]
    public var folds: [ShownFold]
    public var leadsWithFolds: Bool

    public init(
      fields: [ShownField],
      folds: [ShownFold],
      leadsWithFolds: Bool
    ) {
      self.fields = fields
      self.folds = folds
      self.leadsWithFolds = leadsWithFolds
    }
  }

  public struct ShownNodeList: Codable, Hashable, Sendable {
    public var rows: [ShownListRow]
    public var more: String?

    public init(
      rows: [ShownListRow],
      more: String? = nil
    ) {
      self.rows = rows
      self.more = more
    }
  }

  public struct ShownNodeParts: Codable, Hashable, Sendable {
    public var parts: [ShownPart]
    public var more: String?

    public init(
      parts: [ShownPart],
      more: String? = nil
    ) {
      self.parts = parts
      self.more = more
    }
  }

  public struct ShownNodePlain: Codable, Hashable, Sendable {
    public var reading: ShownReading

    public init(
      reading: ShownReading
    ) {
      self.reading = reading
    }
  }

  public struct ShownNodeRows: Codable, Hashable, Sendable {
    public var folds: [ShownFold]
    public var more: String?

    public init(
      folds: [ShownFold],
      more: String? = nil
    ) {
      self.folds = folds
      self.more = more
    }
  }

  public struct ShownNodeTable: Codable, Hashable, Sendable {
    public var headers: [String]
    public var rows: [[ShownReading]]
    public var more: String?

    public init(
      headers: [String],
      rows: [[ShownReading]],
      more: String? = nil
    ) {
      self.headers = headers
      self.rows = rows
      self.more = more
    }
  }

  public struct ShownNodeTokens: Codable, Hashable, Sendable {
    public var tokens: [String]
    public var more: String?

    public init(
      tokens: [String],
      more: String? = nil
    ) {
      self.tokens = tokens
      self.more = more
    }
  }

  public struct ShownPart: Codable, Hashable, Sendable {
    public var part: InteractionPart
    public var name: String?

    public init(
      part: InteractionPart,
      name: String? = nil
    ) {
      self.part = part
      self.name = name
    }
  }

  public struct ShownPayload: Codable, Hashable, Sendable {
    public var isStructured: Bool
    public var json: String
    public var largeNote: String?
    public var isBroken: Bool?
    public var node: ShownNode?

    public init(
      isStructured: Bool,
      json: String,
      largeNote: String? = nil,
      isBroken: Bool? = nil,
      node: ShownNode? = nil
    ) {
      self.isStructured = isStructured
      self.json = json
      self.largeNote = largeNote
      self.isBroken = isBroken
      self.node = node
    }
  }

  public struct ShownReading: Codable, Hashable, Sendable {
    public var kind: ShownReadingKind
    public var text: String

    public init(
      kind: ShownReadingKind,
      text: String
    ) {
      self.kind = kind
      self.text = text
    }
  }

  public enum ShownReadingKind: RawRepresentable, Codable, Hashable, Sendable {
    case text
    case none_
    case prose
    case link
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "text": self = .text
      case "none": self = .none_
      case "prose": self = .prose
      case "link": self = .link
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .text: "text"
      case .none_: "none"
      case .prose: "prose"
      case .link: "link"
      case .unknown(let value): value
      }
    }
  }

  public enum Shows: RawRepresentable, Codable, Hashable, Sendable {
    case empty
    case send
    case stop
    case menu
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "empty": self = .empty
      case "send": self = .send
      case "stop": self = .stop
      case "menu": self = .menu
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .empty: "empty"
      case .send: "send"
      case .stop: "stop"
      case .menu: "menu"
      case .unknown(let value): value
      }
    }
  }

  public struct SignInButtons: Codable, Hashable, Sendable {
    public var canSignIn: Bool
    public var canDecline: Bool

    public init(
      canSignIn: Bool,
      canDecline: Bool
    ) {
      self.canSignIn = canSignIn
      self.canDecline = canDecline
    }
  }

  public struct SignInButtonsForm: Codable, Hashable, Sendable {
    public var key: SignInKeyField?
    public var page: String?

    public init(
      key: SignInKeyField? = nil,
      page: String? = nil
    ) {
      self.key = key
      self.page = page
    }
  }

  public struct SignInForm: Codable, Hashable, Sendable {
    public var tag: String?
    public var detail: String
    public var resource: String?
    public var scopes: [String]
    public var key: SignInKeyField?
    public var page: String?
    public var unavailable: String?

    public init(
      tag: String? = nil,
      detail: String,
      resource: String? = nil,
      scopes: [String],
      key: SignInKeyField? = nil,
      page: String? = nil,
      unavailable: String? = nil
    ) {
      self.tag = tag
      self.detail = detail
      self.resource = resource
      self.scopes = scopes
      self.key = key
      self.page = page
      self.unavailable = unavailable
    }
  }

  public struct SignInKeyField: Codable, Hashable, Sendable {
    public var name: String
    public var placeholder: String
    public var note: String?

    public init(
      name: String,
      placeholder: String,
      note: String? = nil
    ) {
      self.name = name
      self.placeholder = placeholder
      self.note = note
    }
  }

  public struct SignInRow: Codable, Hashable, Sendable {
    public var key: String
    public var block: ToolBlock
    public var gate: Gate
    public var answering: Answering?

    public init(
      key: String,
      block: ToolBlock,
      gate: Gate,
      answering: Answering?
    ) {
      self.key = key
      self.block = block
      self.gate = gate
      self.answering = answering
    }

    private enum CodingKeys: String, CodingKey {
      case key, block, gate, answering
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.key = try values.decode(String.self, forKey: .key)
      self.block = try values.decode(ToolBlock.self, forKey: .block)
      self.gate = try values.decode(Gate.self, forKey: .gate)
      self.answering = try values.decode(Answering?.self, forKey: .answering)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(key, forKey: .key)
      try values.encode(block, forKey: .block)
      try values.encode(gate, forKey: .gate)
      try values.encode(answering, forKey: .answering)
    }
  }

  public struct SignedInRow: Codable, Hashable, Sendable {
    public var key: String
    public var tool: ToolCall
    public var signedIn: Wire.SignedIn

    public init(
      key: String,
      tool: ToolCall,
      signedIn: Wire.SignedIn
    ) {
      self.key = key
      self.tool = tool
      self.signedIn = signedIn
    }
  }

  public struct SourceCitation: Codable, Hashable, Sendable {
    public var key: String
    public var title: String
    public var href: String?
    public var site: String?

    public init(
      key: String,
      title: String,
      href: String? = nil,
      site: String? = nil
    ) {
      self.key = key
      self.title = title
      self.href = href
      self.site = site
    }
  }

  public struct SpaceBasis: Codable, Hashable, Sendable {
    public var mean: [Double]
    public var axes: [[Double]]
    public var spreads: [Double]
    public var scale: Double
    public var reach: Double

    public init(
      mean: [Double],
      axes: [[Double]],
      spreads: [Double],
      scale: Double,
      reach: Double
    ) {
      self.mean = mean
      self.axes = axes
      self.spreads = spreads
      self.scale = scale
      self.reach = reach
    }
  }

  public struct SpaceCluster: Codable, Hashable, Sendable {
    public var members: [Double]
    public var tone: Double

    public init(
      members: [Double],
      tone: Double
    ) {
      self.members = members
      self.tone = tone
    }
  }

  public struct SpaceDocument: Codable, Hashable, Sendable {
    public var index: Int
    public var position: [Double]
    public var cluster: Double

    public init(
      index: Int,
      position: [Double],
      cluster: Double
    ) {
      self.index = index
      self.position = position
      self.cluster = cluster
    }
  }

  public struct SpaceGeometry: Codable, Hashable, Sendable {
    public var segments: [Double]
    public var dots: [Double]

    public init(
      segments: [Double],
      dots: [Double]
    ) {
      self.segments = segments
      self.dots = dots
    }
  }

  public struct SpaceLink: Codable, Hashable, Sendable {
    public var a: Double
    public var b: Double
    public var similarity: Double

    public init(
      a: Double,
      b: Double,
      similarity: Double
    ) {
      self.a = a
      self.b = b
      self.similarity = similarity
    }
  }

  public struct SplitFields: Codable, Hashable, Sendable {
    public var plain: [[JSONValue]]
    public var sections: [Section]

    public init(
      plain: [[JSONValue]],
      sections: [Section]
    ) {
      self.plain = plain
      self.sections = sections
    }
  }

  public struct StageComposerFilesArgs: Codable, Hashable, Sendable {
    public var existing: [ClientFile]
    public var incoming: [ClientFile]
    public var maxFiles: Int?
    public var voiceCount: Double?
    public var check: Check?

    public init(
      existing: [ClientFile],
      incoming: [ClientFile],
      maxFiles: Int? = nil,
      voiceCount: Double? = nil,
      check: Check? = nil
    ) {
      self.existing = existing
      self.incoming = incoming
      self.maxFiles = maxFiles
      self.voiceCount = voiceCount
      self.check = check
    }
  }

  public struct StageComposerFilesResult: Codable, Hashable, Sendable {
    public var files: [ClientFile]
    public var dropped: Int
    public var issues: [AttachmentValidationIssue]

    public init(
      files: [ClientFile],
      dropped: Int,
      issues: [AttachmentValidationIssue]
    ) {
      self.files = files
      self.dropped = dropped
      self.issues = issues
    }
  }

  public struct StampWorkedWorked: Codable, Hashable, Sendable {
    public var workedMs: Double
    public var endedAt: Double

    public init(
      workedMs: Double,
      endedAt: Double
    ) {
      self.workedMs = workedMs
      self.endedAt = endedAt
    }
  }

  public struct StateComplete: Codable, Hashable, Sendable {
    public var at: Double
    public var name: String
    public var callId: String
    public var output: JSONValue?
    public var awaiting: Bool?
    public var readBack: String?
    public var parts: [ToolOutputPart]?
    public var modelRead: [Double]?
    public var hidden: Bool?
    public var activityPast: String?
    public var tokens: TurnTokens?
    public var loadedTools: [Wire.LoadedTool]?
    public var setBy: Wire.SetBy?

    public init(
      at: Double,
      name: String,
      callId: String,
      output: JSONValue? = nil,
      awaiting: Bool? = nil,
      readBack: String? = nil,
      parts: [ToolOutputPart]? = nil,
      modelRead: [Double]? = nil,
      hidden: Bool? = nil,
      activityPast: String? = nil,
      tokens: TurnTokens? = nil,
      loadedTools: [Wire.LoadedTool]? = nil,
      setBy: Wire.SetBy? = nil
    ) {
      self.at = at
      self.name = name
      self.callId = callId
      self.output = output
      self.awaiting = awaiting
      self.readBack = readBack
      self.parts = parts
      self.modelRead = modelRead
      self.hidden = hidden
      self.activityPast = activityPast
      self.tokens = tokens
      self.loadedTools = loadedTools
      self.setBy = setBy
    }

    private enum CodingKeys: String, CodingKey {
      case at, name, callId, output, awaiting, readBack, parts, modelRead, hidden, activityPast, tokens, loadedTools, setBy
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.at = try values.decode(Double.self, forKey: .at)
      self.name = try values.decode(String.self, forKey: .name)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.awaiting = try values.decodeIfPresent(Bool.self, forKey: .awaiting)
      self.readBack = try values.decodeIfPresent(String.self, forKey: .readBack)
      self.parts = try values.decodeIfPresent([ToolOutputPart].self, forKey: .parts)
      self.modelRead = try values.decodeIfPresent([Double].self, forKey: .modelRead)
      self.hidden = try values.decodeIfPresent(Bool.self, forKey: .hidden)
      self.activityPast = try values.decodeIfPresent(String.self, forKey: .activityPast)
      self.tokens = try values.decodeIfPresent(TurnTokens.self, forKey: .tokens)
      self.loadedTools = try values.decodeIfPresent([Wire.LoadedTool].self, forKey: .loadedTools)
      self.setBy = try values.decodeIfPresent(Wire.SetBy.self, forKey: .setBy)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(at, forKey: .at)
      try values.encode(name, forKey: .name)
      try values.encode(callId, forKey: .callId)
      try values.encodeIfPresent(output, forKey: .output)
      try values.encodeIfPresent(awaiting, forKey: .awaiting)
      try values.encodeIfPresent(readBack, forKey: .readBack)
      try values.encodeIfPresent(parts, forKey: .parts)
      try values.encodeIfPresent(modelRead, forKey: .modelRead)
      try values.encodeIfPresent(hidden, forKey: .hidden)
      try values.encodeIfPresent(activityPast, forKey: .activityPast)
      try values.encodeIfPresent(tokens, forKey: .tokens)
      try values.encodeIfPresent(loadedTools, forKey: .loadedTools)
      try values.encodeIfPresent(setBy, forKey: .setBy)
    }
  }

  public struct StateError: Codable, Hashable, Sendable {
    public var at: Double
    public var name: String
    public var callId: String
    public var failure: Wire.ToolFailure
    public var readBack: String?
    public var activityPast: String?
    public var tokens: TurnTokens?
    public var setBy: Wire.SetBy?

    public init(
      at: Double,
      name: String,
      callId: String,
      failure: Wire.ToolFailure,
      readBack: String? = nil,
      activityPast: String? = nil,
      tokens: TurnTokens? = nil,
      setBy: Wire.SetBy? = nil
    ) {
      self.at = at
      self.name = name
      self.callId = callId
      self.failure = failure
      self.readBack = readBack
      self.activityPast = activityPast
      self.tokens = tokens
      self.setBy = setBy
    }
  }

  public struct StateGate: Codable, Hashable, Sendable {
    public var at: Double
    public var name: String
    public var callId: String
    public var gate: Wire.ToolGate
    public var readBack: String?

    public init(
      at: Double,
      name: String,
      callId: String,
      gate: Wire.ToolGate,
      readBack: String? = nil
    ) {
      self.at = at
      self.name = name
      self.callId = callId
      self.gate = gate
      self.readBack = readBack
    }
  }

  public enum StepLayout: RawRepresentable, Codable, Hashable, Sendable {
    case trace
    case inline
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "trace": self = .trace
      case "inline": self = .inline
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .trace: "trace"
      case .inline: "inline"
      case .unknown(let value): value
      }
    }
  }

  public struct TableColumns: Codable, Hashable, Sendable {
    public var key: String
    public var weight: Double

    public init(
      key: String,
      weight: Double
    ) {
      self.key = key
      self.weight = weight
    }
  }

  public enum Text: RawRepresentable, Codable, Hashable, Sendable {
    case contains
    case notContains
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "contains": self = .contains
      case "notContains": self = .notContains
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .contains: "contains"
      case .notContains: "notContains"
      case .unknown(let value): value
      }
    }
  }

  public enum TextType: RawRepresentable, Codable, Hashable, Sendable {
    case text
    case email
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "text": self = .text
      case "email": self = .email
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .text: "text"
      case .email: "email"
      case .unknown(let value): value
      }
    }
  }

  public struct TheoremEarlierPage: Codable, Hashable, Sendable {
    public var transcript: [Wire.TranscriptBlock]
    public var earlier: String?

    public init(
      transcript: [Wire.TranscriptBlock],
      earlier: String? = nil
    ) {
      self.transcript = transcript
      self.earlier = earlier
    }
  }

  public struct TheoremHostCall: Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var input: JSONValue?
    public var events: [Wire.ChatLine]
    public var call: ToolCall?
    public var progress: JSONValue?
    public var isRunning: Bool
    public var failure: ClientFailure?
    public var answering: AnsweringGateAction?
    public var startedAt: Double
    public var elapsedMs: Double?

    public init(
      id: String,
      name: String,
      input: JSONValue? = nil,
      events: [Wire.ChatLine],
      call: ToolCall?,
      progress: JSONValue? = nil,
      isRunning: Bool,
      failure: ClientFailure?,
      answering: AnsweringGateAction?,
      startedAt: Double,
      elapsedMs: Double?
    ) {
      self.id = id
      self.name = name
      self.input = input
      self.events = events
      self.call = call
      self.progress = progress
      self.isRunning = isRunning
      self.failure = failure
      self.answering = answering
      self.startedAt = startedAt
      self.elapsedMs = elapsedMs
    }

    private enum CodingKeys: String, CodingKey {
      case id, name, input, events, call, progress, isRunning, failure, answering, startedAt, elapsedMs
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.id = try values.decode(String.self, forKey: .id)
      self.name = try values.decode(String.self, forKey: .name)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
      self.events = try values.decode([Wire.ChatLine].self, forKey: .events)
      self.call = try values.decode(ToolCall?.self, forKey: .call)
      self.progress = values.contains(.progress) ? try values.decode(JSONValue.self, forKey: .progress) : nil
      self.isRunning = try values.decode(Bool.self, forKey: .isRunning)
      self.failure = try values.decode(ClientFailure?.self, forKey: .failure)
      self.answering = try values.decode(AnsweringGateAction?.self, forKey: .answering)
      self.startedAt = try values.decode(Double.self, forKey: .startedAt)
      self.elapsedMs = try values.decode(Double?.self, forKey: .elapsedMs)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(id, forKey: .id)
      try values.encode(name, forKey: .name)
      try values.encodeIfPresent(input, forKey: .input)
      try values.encode(events, forKey: .events)
      try values.encode(call, forKey: .call)
      try values.encodeIfPresent(progress, forKey: .progress)
      try values.encode(isRunning, forKey: .isRunning)
      try values.encode(failure, forKey: .failure)
      try values.encode(answering, forKey: .answering)
      try values.encode(startedAt, forKey: .startedAt)
      try values.encode(elapsedMs, forKey: .elapsedMs)
    }
  }

  public struct TheoremHostCallRequest: Codable, Hashable, Sendable {
    public var name: String
    public var input: JSONValue?

    public init(
      name: String,
      input: JSONValue? = nil
    ) {
      self.name = name
      self.input = input
    }

    private enum CodingKeys: String, CodingKey {
      case name, input
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encodeIfPresent(input, forKey: .input)
    }
  }

  public struct TheoremInvokeRequest: Codable, Hashable, Sendable {
    public var gateId: String
    public var operationId: String
    public var decision: Wire.InvokeRequestDecision
    public var input: JSONValue?
    public var secret: String?
    public var page: PagePart?
    public var conversation: String?
    public var turnId: String?
    public var replay: Wire.InvokeRequestReplay?

    public init(
      gateId: String,
      operationId: String,
      decision: Wire.InvokeRequestDecision,
      input: JSONValue? = nil,
      secret: String? = nil,
      page: PagePart? = nil,
      conversation: String? = nil,
      turnId: String? = nil,
      replay: Wire.InvokeRequestReplay? = nil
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
      self.decision = try values.decode(Wire.InvokeRequestDecision.self, forKey: .decision)
      self.input = values.contains(.input) ? try values.decode(JSONValue.self, forKey: .input) : nil
      self.secret = try values.decodeIfPresent(String.self, forKey: .secret)
      self.page = try values.decodeIfPresent(PagePart.self, forKey: .page)
      self.conversation = try values.decodeIfPresent(String.self, forKey: .conversation)
      self.turnId = try values.decodeIfPresent(String.self, forKey: .turnId)
      self.replay = try values.decodeIfPresent(Wire.InvokeRequestReplay.self, forKey: .replay)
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

  public struct TheoremRewound: Codable, Hashable, Sendable {
    public var conversation: String
    public var view: Wire.ConversationView

    public init(
      conversation: String,
      view: Wire.ConversationView
    ) {
      self.conversation = conversation
      self.view = view
    }
  }

  public struct TheoremSteerRequest: Codable, Hashable, Sendable {
    public var turnId: String?
    public var id: String
    public var input: Input
    public var conversation: String?

    public init(
      turnId: String? = nil,
      id: String,
      input: Input,
      conversation: String? = nil
    ) {
      self.turnId = turnId
      self.id = id
      self.input = input
      self.conversation = conversation
    }
  }

  public struct TheoremTurnInput: Codable, Hashable, Sendable {
    public var text: String?
    public var parts: [Wire.UserPart]?
    public var answers: Answers?
    public var attachments: [Wire.Attachment]?
    public var voice: [Wire.Attachment]?
    public var options: [String: String]?
    public var context: JSONValue?

    public init(
      text: String? = nil,
      parts: [Wire.UserPart]? = nil,
      answers: Answers? = nil,
      attachments: [Wire.Attachment]? = nil,
      voice: [Wire.Attachment]? = nil,
      options: [String: String]? = nil,
      context: JSONValue? = nil
    ) {
      self.text = text
      self.parts = parts
      self.answers = answers
      self.attachments = attachments
      self.voice = voice
      self.options = options
      self.context = context
    }

    private enum CodingKeys: String, CodingKey {
      case text, parts, answers, attachments, voice, options, context
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.text = try values.decodeIfPresent(String.self, forKey: .text)
      self.parts = try values.decodeIfPresent([Wire.UserPart].self, forKey: .parts)
      self.answers = try values.decodeIfPresent(Answers.self, forKey: .answers)
      self.attachments = try values.decodeIfPresent([Wire.Attachment].self, forKey: .attachments)
      self.voice = try values.decodeIfPresent([Wire.Attachment].self, forKey: .voice)
      self.options = try values.decodeIfPresent([String: String].self, forKey: .options)
      self.context = values.contains(.context) ? try values.decode(JSONValue.self, forKey: .context) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(text, forKey: .text)
      try values.encodeIfPresent(parts, forKey: .parts)
      try values.encodeIfPresent(answers, forKey: .answers)
      try values.encodeIfPresent(attachments, forKey: .attachments)
      try values.encodeIfPresent(voice, forKey: .voice)
      try values.encodeIfPresent(options, forKey: .options)
      try values.encodeIfPresent(context, forKey: .context)
    }
  }

  public struct TheoremTurnRequest: Codable, Hashable, Sendable {
    public var input: TheoremTurnInput
    public var conversation: String?
    public var model: String?
    public var effort: String?
    public var stated: Wire.Stated?
    public var turnId: String?
    public var id: String?
    public var abandon: [Wire.Abandon]?
    public var replay: Wire.TurnRequestReplay?
    public var transcript: [Wire.TranscriptBlock]?

    public init(
      input: TheoremTurnInput,
      conversation: String? = nil,
      model: String? = nil,
      effort: String? = nil,
      stated: Wire.Stated? = nil,
      turnId: String? = nil,
      id: String? = nil,
      abandon: [Wire.Abandon]? = nil,
      replay: Wire.TurnRequestReplay? = nil,
      transcript: [Wire.TranscriptBlock]? = nil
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

  public struct TimePoint: Codable, Hashable, Sendable {
    public var at: Double
    public var tick: String
    public var when: String
    public var values: [Double?]

    public init(
      at: Double,
      tick: String,
      when: String,
      values: [Double?]
    ) {
      self.at = at
      self.tick = tick
      self.when = when
      self.values = values
    }
  }

  public struct TimeReading: Codable, Hashable, Sendable {
    public var value: String
    public var note: String
    public var points: [TimePoint]
    public var ticks: [Double]

    public init(
      value: String,
      note: String,
      points: [TimePoint],
      ticks: [Double]
    ) {
      self.value = value
      self.note = note
      self.points = points
      self.ticks = ticks
    }
  }

  public struct TimeSeriesValues: Codable, Hashable, Sendable {
    public var unit: String?
    public var values: [Double?]

    public init(
      unit: String? = nil,
      values: [Double?]
    ) {
      self.unit = unit
      self.values = values
    }
  }

  public enum Tone: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case warning
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "warning": self = .warning
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .warning: "warning"
      case .unknown(let value): value
      }
    }
  }

  public struct ToolBlock: Codable, Hashable, Sendable {
    public var kind: String
    public var tool: ToolCall
    public var id: String
    public var host: JSONValue?

    public init(
      kind: String = "tool",
      tool: ToolCall,
      id: String,
      host: JSONValue? = nil
    ) {
      self.kind = kind
      self.tool = tool
      self.id = id
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case kind, tool, id, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(String.self, forKey: .kind)
      self.tool = try values.decode(ToolCall.self, forKey: .tool)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = values.contains(.host) ? try values.decode(JSONValue.self, forKey: .host) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encode(tool, forKey: .tool)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  public struct ToolCall: Codable, Hashable, Sendable {
    public var operationId: String?
    public var name: String
    public var callId: String
    public var arguments: JSONObject
    public var draft: String?
    public var reasoning: [Wire.Reasoning]?
    public var stepId: String?
    public var renders: Wire.Renders?
    public var edited: Wire.Edited?
    public var activity: String?
    public var activityPast: String?
    public var access: Wire.Access?
    public var outputDraft: String?
    public var state: ToolCallState?
    public var startedAt: Double?
    public var endedAt: Double?
    public var detached: Wire.Detached?
    public var steps: [ToolCall]?
    public var signedIn: Wire.SignedIn?

    public init(
      operationId: String? = nil,
      name: String,
      callId: String,
      arguments: JSONObject,
      draft: String? = nil,
      reasoning: [Wire.Reasoning]? = nil,
      stepId: String? = nil,
      renders: Wire.Renders? = nil,
      edited: Wire.Edited? = nil,
      activity: String? = nil,
      activityPast: String? = nil,
      access: Wire.Access? = nil,
      outputDraft: String? = nil,
      state: ToolCallState? = nil,
      startedAt: Double? = nil,
      endedAt: Double? = nil,
      detached: Wire.Detached? = nil,
      steps: [ToolCall]? = nil,
      signedIn: Wire.SignedIn? = nil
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

  /// Told apart by `phase`.
  public enum ToolCallEvent: Codable, Hashable, Sendable {
    case running(Wire.ToolRunning)
    case dispatch(Wire.ToolDispatch)
    case progress(Wire.ToolProgress)
    case draft(Wire.ToolDraft)
    case warning(Wire.ToolWarning)
    case complete(ToolCallEventComplete)
    case gate(ToolCallEventGate)
    case background(Wire.ToolBackground)
    case error(ToolCallEventError)
    case cancel(Wire.ToolCancel)
    case request(Wire.ToolRequest)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "phase" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decodeIfPresent(String.self, forKey: .key) {
      case "running": self = .running(try Wire.ToolRunning(from: decoder))
      case "dispatch": self = .dispatch(try Wire.ToolDispatch(from: decoder))
      case "progress": self = .progress(try Wire.ToolProgress(from: decoder))
      case "draft": self = .draft(try Wire.ToolDraft(from: decoder))
      case "warning": self = .warning(try Wire.ToolWarning(from: decoder))
      case "complete": self = .complete(try ToolCallEventComplete(from: decoder))
      case "gate": self = .gate(try ToolCallEventGate(from: decoder))
      case "background": self = .background(try Wire.ToolBackground(from: decoder))
      case "error": self = .error(try ToolCallEventError(from: decoder))
      case "cancel": self = .cancel(try Wire.ToolCancel(from: decoder))
      case nil: self = .request(try Wire.ToolRequest(from: decoder))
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

  public struct ToolCallEventComplete: Codable, Hashable, Sendable {
    public var at: Double
    public var name: String
    public var callId: String
    public var output: JSONValue?
    public var awaiting: Bool?
    public var readBack: String?
    public var parts: [ToolOutputPart]?
    public var modelRead: [Double]?
    public var hidden: Bool?
    public var activityPast: String?
    public var tokens: TurnTokens?
    public var loadedTools: [Wire.LoadedTool]?
    public var operationId: String?

    public init(
      at: Double,
      name: String,
      callId: String,
      output: JSONValue? = nil,
      awaiting: Bool? = nil,
      readBack: String? = nil,
      parts: [ToolOutputPart]? = nil,
      modelRead: [Double]? = nil,
      hidden: Bool? = nil,
      activityPast: String? = nil,
      tokens: TurnTokens? = nil,
      loadedTools: [Wire.LoadedTool]? = nil,
      operationId: String? = nil
    ) {
      self.at = at
      self.name = name
      self.callId = callId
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
      case at, name, callId, output, awaiting, readBack, parts, modelRead, hidden, activityPast, tokens, loadedTools, operationId
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.at = try values.decode(Double.self, forKey: .at)
      self.name = try values.decode(String.self, forKey: .name)
      self.callId = try values.decode(String.self, forKey: .callId)
      self.output = values.contains(.output) ? try values.decode(JSONValue.self, forKey: .output) : nil
      self.awaiting = try values.decodeIfPresent(Bool.self, forKey: .awaiting)
      self.readBack = try values.decodeIfPresent(String.self, forKey: .readBack)
      self.parts = try values.decodeIfPresent([ToolOutputPart].self, forKey: .parts)
      self.modelRead = try values.decodeIfPresent([Double].self, forKey: .modelRead)
      self.hidden = try values.decodeIfPresent(Bool.self, forKey: .hidden)
      self.activityPast = try values.decodeIfPresent(String.self, forKey: .activityPast)
      self.tokens = try values.decodeIfPresent(TurnTokens.self, forKey: .tokens)
      self.loadedTools = try values.decodeIfPresent([Wire.LoadedTool].self, forKey: .loadedTools)
      self.operationId = try values.decodeIfPresent(String.self, forKey: .operationId)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(at, forKey: .at)
      try values.encode(name, forKey: .name)
      try values.encode(callId, forKey: .callId)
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

  public struct ToolCallEventError: Codable, Hashable, Sendable {
    public var at: Double
    public var name: String
    public var callId: String
    public var failure: Wire.ToolFailure
    public var readBack: String?
    public var activityPast: String?
    public var tokens: TurnTokens?
    public var operationId: String?

    public init(
      at: Double,
      name: String,
      callId: String,
      failure: Wire.ToolFailure,
      readBack: String? = nil,
      activityPast: String? = nil,
      tokens: TurnTokens? = nil,
      operationId: String? = nil
    ) {
      self.at = at
      self.name = name
      self.callId = callId
      self.failure = failure
      self.readBack = readBack
      self.activityPast = activityPast
      self.tokens = tokens
      self.operationId = operationId
    }
  }

  public struct ToolCallEventGate: Codable, Hashable, Sendable {
    public var at: Double
    public var name: String
    public var callId: String
    public var gate: Wire.ToolGate
    public var readBack: String?
    public var operationId: String?

    public init(
      at: Double,
      name: String,
      callId: String,
      gate: Wire.ToolGate,
      readBack: String? = nil,
      operationId: String? = nil
    ) {
      self.at = at
      self.name = name
      self.callId = callId
      self.gate = gate
      self.readBack = readBack
      self.operationId = operationId
    }
  }

  public struct ToolCallRow: Codable, Hashable, Sendable {
    public var key: String
    public var name: String
    public var tool: ToolCall
    public var status: ToolCallRowStatus
    public var target: String?
    public var errorMessage: String?
    public var duration: String?
    public var background: Background?
    public var usage: TurnUsage?
    public var steps: [ToolCallRow]?

    public init(
      key: String,
      name: String,
      tool: ToolCall,
      status: ToolCallRowStatus,
      target: String? = nil,
      errorMessage: String? = nil,
      duration: String? = nil,
      background: Background? = nil,
      usage: TurnUsage? = nil,
      steps: [ToolCallRow]? = nil
    ) {
      self.key = key
      self.name = name
      self.tool = tool
      self.status = status
      self.target = target
      self.errorMessage = errorMessage
      self.duration = duration
      self.background = background
      self.usage = usage
      self.steps = steps
    }
  }

  public struct ToolCallRowOptions: Codable, Hashable, Sendable {
    public var usage: Bool
    public var duration: Bool
    public var reasonKinds: [Wire.FailureKind]?
    public var labelCase: ToolLabelCase
    public var ended: [String]

    public init(
      usage: Bool,
      duration: Bool,
      reasonKinds: [Wire.FailureKind]? = nil,
      labelCase: ToolLabelCase,
      ended: [String]
    ) {
      self.usage = usage
      self.duration = duration
      self.reasonKinds = reasonKinds
      self.labelCase = labelCase
      self.ended = ended
    }
  }

  public enum ToolCallRowStatus: RawRepresentable, Codable, Hashable, Sendable {
    case error
    case running
    case complete
    case pending
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "error": self = .error
      case "running": self = .running
      case "complete": self = .complete
      case "pending": self = .pending
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .error: "error"
      case .running: "running"
      case .complete: "complete"
      case .pending: "pending"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `phase`.
  public enum ToolCallState: Codable, Hashable, Sendable {
    case running(Wire.StateRunning)
    case gate(StateGate)
    case cancel(Wire.StateCancel)
    case background(Wire.StateBackground)
    case complete(StateComplete)
    case error(StateError)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "phase" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "running": self = .running(try Wire.StateRunning(from: decoder))
      case "gate": self = .gate(try StateGate(from: decoder))
      case "cancel": self = .cancel(try Wire.StateCancel(from: decoder))
      case "background": self = .background(try Wire.StateBackground(from: decoder))
      case "complete": self = .complete(try StateComplete(from: decoder))
      case "error": self = .error(try StateError(from: decoder))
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
      case .cancel(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("cancel", forKey: .key)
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
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var at: Double? {
      switch self {
      case .running(let value): value.at
      case .gate(let value): value.at
      case .cancel(let value): value.at
      case .background(let value): value.at
      case .complete(let value): value.at
      case .error(let value): value.at
      case .unknown: nil
      }
    }

    public var name: String? {
      switch self {
      case .running(let value): value.name
      case .gate(let value): value.name
      case .cancel(let value): value.name
      case .background(let value): value.name
      case .complete(let value): value.name
      case .error(let value): value.name
      case .unknown(let value): value["name"]?.string
      }
    }

    public var callId: String? {
      switch self {
      case .running(let value): value.callId
      case .gate(let value): value.callId
      case .cancel(let value): value.callId
      case .background(let value): value.callId
      case .complete(let value): value.callId
      case .error(let value): value.callId
      case .unknown(let value): value["callId"]?.string
      }
    }
  }

  public enum ToolDecisionAction: RawRepresentable, Codable, Hashable, Sendable {
    case allow
    case deny
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "allow": self = .allow
      case "deny": self = .deny
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .allow: "allow"
      case .deny: "deny"
      case .unknown(let value): value
      }
    }
  }

  public struct ToolGateAuth: Codable, Hashable, Sendable {
    public var slot: String
    public var authType: Wire.AuthType
    public var service: String

    public init(
      slot: String,
      authType: Wire.AuthType,
      service: String
    ) {
      self.slot = slot
      self.authType = authType
      self.service = service
    }
  }

  public struct ToolGateResolution: Codable, Hashable, Sendable {
    public var action: ToolGateResolutionAction
    public var secret: String?
    public var page: PagePart?

    public init(
      action: ToolGateResolutionAction,
      secret: String? = nil,
      page: PagePart? = nil
    ) {
      self.action = action
      self.secret = secret
      self.page = page
    }
  }

  public enum ToolGateResolutionAction: Codable, Hashable, Sendable {
    case object(ToolDecisionAction)
    case text(ActionText)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    public init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer()
      if let read = try? value.decode(ToolDecisionAction.self) { self = .object(read); return }
      if let read = try? value.decode(ActionText.self) { self = .text(read); return }
      self = .unknown(try value.decode(JSONValue.self))
    }

    public func encode(to encoder: any Encoder) throws {
      var value = encoder.singleValueContainer()
      switch self {
      case .object(let read): try value.encode(read)
      case .text(let read): try value.encode(read)
      case .unknown(let read): try value.encode(read)
      }
    }
  }

  public enum ToolLabelCase: RawRepresentable, Codable, Hashable, Sendable {
    case asWritten
    case sentence
    case lower
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "as-written": self = .asWritten
      case "sentence": self = .sentence
      case "lower": self = .lower
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .asWritten: "as-written"
      case .sentence: "sentence"
      case .lower: "lower"
      case .unknown(let value): value
      }
    }
  }

  public enum ToolMediaShown: RawRepresentable, Codable, Hashable, Sendable {
    case sent
    case all
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "sent": self = .sent
      case "all": self = .all
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .sent: "sent"
      case .all: "all"
      case .unknown(let value): value
      }
    }
  }

  public struct ToolMediaShowsBlock: Codable, Hashable, Sendable {
    public var fromTool: Bool?
    public var sent: Bool?

    public init(
      fromTool: Bool? = nil,
      sent: Bool? = nil
    ) {
      self.fromTool = fromTool
      self.sent = sent
    }
  }

  /// Told apart by `type`.
  public enum ToolOutputPart: Codable, Hashable, Sendable {
    case text(ToolOutputPartText)
    case file(ToolOutputPartFile)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "type" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "text": self = .text(try ToolOutputPartText(from: decoder))
      case "image", "audio", "video", "document": self = .file(try ToolOutputPartFile(from: decoder))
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

  public struct ToolOutputPartFile: Codable, Hashable, Sendable {
    public var sent: Bool?
    public var metadata: JSONObject?
    public var type: Wire.UserFileType
    public var mimeType: String
    public var data: String?
    public var description: String?
    public var uri: String?

    public init(
      sent: Bool? = nil,
      metadata: JSONObject? = nil,
      type: Wire.UserFileType,
      mimeType: String,
      data: String? = nil,
      description: String? = nil,
      uri: String? = nil
    ) {
      self.sent = sent
      self.metadata = metadata
      self.type = type
      self.mimeType = mimeType
      self.data = data
      self.description = description
      self.uri = uri
    }
  }

  public struct ToolOutputPartText: Codable, Hashable, Sendable {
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

  public struct ToolOutputRefPart: Codable, Hashable, Sendable {
    public var description: String?
    public var metadata: JSONObject?
    public var type: Wire.UserFileType
    public var mimeType: String
    public var uri: String

    public init(
      description: String? = nil,
      metadata: JSONObject? = nil,
      type: Wire.UserFileType,
      mimeType: String,
      uri: String
    ) {
      self.description = description
      self.metadata = metadata
      self.type = type
      self.mimeType = mimeType
      self.uri = uri
    }
  }

  public struct TraceActedCheck: Codable, Hashable, Sendable {
    public var id: String
    public var spanId: String
    public var offsetMs: Double
    public var mark: TraceCheckMark
    public var name: String
    public var actionLabel: String
    public var actionDoc: String?
    public var durationMs: Double?
    public var tool: String?
    public var reason: String?
    public var hits: [TraceGuardrailHit]

    public init(
      id: String,
      spanId: String,
      offsetMs: Double,
      mark: TraceCheckMark,
      name: String,
      actionLabel: String,
      actionDoc: String? = nil,
      durationMs: Double? = nil,
      tool: String? = nil,
      reason: String? = nil,
      hits: [TraceGuardrailHit]
    ) {
      self.id = id
      self.spanId = spanId
      self.offsetMs = offsetMs
      self.mark = mark
      self.name = name
      self.actionLabel = actionLabel
      self.actionDoc = actionDoc
      self.durationMs = durationMs
      self.tool = tool
      self.reason = reason
      self.hits = hits
    }
  }

  public struct TraceActivitySlice: Codable, Hashable, Sendable {
    public var at: Double
    public var model: Double
    public var tools: Double

    public init(
      at: Double,
      model: Double,
      tools: Double
    ) {
      self.at = at
      self.model = model
      self.tools = tools
    }
  }

  public enum TraceActor: RawRepresentable, Codable, Hashable, Sendable {
    case host
    case user
    case tool
    case error
    case model
    case theorem
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "host": self = .host
      case "user": self = .user
      case "tool": self = .tool
      case "error": self = .error
      case "model": self = .model
      case "theorem": self = .theorem
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .host: "host"
      case .user: "user"
      case .tool: "tool"
      case .error: "error"
      case .model: "model"
      case .theorem: "theorem"
      case .unknown(let value): value
      }
    }
  }

  public enum TraceAttributeGroup: RawRepresentable, Codable, Hashable, Sendable {
    case request
    case usage
    case tool
    case error
    case agent
    case decision
    case http
    case messages
    case response
    case evaluation
    case record
    case part
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "request": self = .request
      case "usage": self = .usage
      case "tool": self = .tool
      case "error": self = .error
      case "agent": self = .agent
      case "decision": self = .decision
      case "http": self = .http
      case "messages": self = .messages
      case "response": self = .response
      case "evaluation": self = .evaluation
      case "record": self = .record
      case "part": self = .part
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .request: "request"
      case .usage: "usage"
      case .tool: "tool"
      case .error: "error"
      case .agent: "agent"
      case .decision: "decision"
      case .http: "http"
      case .messages: "messages"
      case .response: "response"
      case .evaluation: "evaluation"
      case .record: "record"
      case .part: "part"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceAttributeMeta: Codable, Hashable, Sendable {
    public var label: String
    public var doc: String
    public var format: TraceValueFormat
    public var group: TraceAttributeGroup
    public var options: [String: TraceOptionMeta]?
    public var open: Bool?
    public var fields: [String: TraceAttributeMeta]?

    public init(
      label: String,
      doc: String,
      format: TraceValueFormat,
      group: TraceAttributeGroup,
      options: [String: TraceOptionMeta]? = nil,
      open: Bool? = nil,
      fields: [String: TraceAttributeMeta]? = nil
    ) {
      self.label = label
      self.doc = doc
      self.format = format
      self.group = group
      self.options = options
      self.open = open
      self.fields = fields
    }
  }

  public struct TraceBar: Codable, Hashable, Sendable {
    public var node: TraceNode
    public var depth: Double
    public var from: Double
    public var to: Double

    public init(
      node: TraceNode,
      depth: Double,
      from: Double,
      to: Double
    ) {
      self.node = node
      self.depth = depth
      self.from = from
      self.to = to
    }
  }

  public struct TraceCallColumn: Codable, Hashable, Sendable {
    public var spanId: String
    public var durationMs: Double
    public var tokens: TraceTokens

    public init(
      spanId: String,
      durationMs: Double,
      tokens: TraceTokens
    ) {
      self.spanId = spanId
      self.durationMs = durationMs
      self.tokens = tokens
    }
  }

  public enum TraceCheckMark: RawRepresentable, Codable, Hashable, Sendable {
    case blocked
    case redacted
    case steered
    case tainted
    case noted
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "blocked": self = .blocked
      case "redacted": self = .redacted
      case "steered": self = .steered
      case "tainted": self = .tainted
      case "noted": self = .noted
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .blocked: "blocked"
      case .redacted: "redacted"
      case .steered: "steered"
      case .tainted: "tainted"
      case .noted: "noted"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceCheckReading: Codable, Hashable, Sendable {
    public var acted: [TraceActedCheck]
    public var passed: [TracePassKind]

    public init(
      acted: [TraceActedCheck],
      passed: [TracePassKind]
    ) {
      self.acted = acted
      self.passed = passed
    }
  }

  public struct TraceEntry: Codable, Hashable, Sendable {
    public var key: String
    public var label: String
    public var value: TraceReadValue

    public init(
      key: String,
      label: String,
      value: TraceReadValue
    ) {
      self.key = key
      self.label = label
      self.value = value
    }
  }

  public struct TraceFile: Codable, Hashable, Sendable {
    public var name: String
    public var text: String

    public init(
      name: String,
      text: String
    ) {
      self.name = name
      self.text = text
    }
  }

  public struct TraceFilter: Codable, Hashable, Sendable {
    public var field: String
    public var `operator`: String
    public var value: TraceFilterValue

    public init(
      field: String,
      `operator`: String,
      value: TraceFilterValue
    ) {
      self.field = field
      self.operator = `operator`
      self.value = value
    }
  }

  public struct TraceFilterValue: Codable, Hashable, Sendable {
    public var type: String
    public var value: JSONValue?

    public init(
      type: String,
      value: JSONValue? = nil
    ) {
      self.type = type
      self.value = value
    }

    private enum CodingKeys: String, CodingKey {
      case type, value
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.type = try values.decode(String.self, forKey: .type)
      self.value = values.contains(.value) ? try values.decode(JSONValue.self, forKey: .value) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(type, forKey: .type)
      try values.encodeIfPresent(value, forKey: .value)
    }
  }

  public struct TraceGuardrailCheck: Codable, Hashable, Sendable {
    public var id: String
    public var node: TraceNode
    public var offsetMs: Double
    public var stage: String
    public var stageLabel: String
    public var checkLabel: String?
    public var action: String
    public var actionLabel: String
    public var actionDoc: String?
    public var durationMs: Double?
    public var hits: [TraceGuardrailHit]
    public var tool: String?
    public var reason: String?

    public init(
      id: String,
      node: TraceNode,
      offsetMs: Double,
      stage: String,
      stageLabel: String,
      checkLabel: String? = nil,
      action: String,
      actionLabel: String,
      actionDoc: String? = nil,
      durationMs: Double? = nil,
      hits: [TraceGuardrailHit],
      tool: String? = nil,
      reason: String? = nil
    ) {
      self.id = id
      self.node = node
      self.offsetMs = offsetMs
      self.stage = stage
      self.stageLabel = stageLabel
      self.checkLabel = checkLabel
      self.action = action
      self.actionLabel = actionLabel
      self.actionDoc = actionDoc
      self.durationMs = durationMs
      self.hits = hits
      self.tool = tool
      self.reason = reason
    }
  }

  public struct TraceGuardrailCost: Codable, Hashable, Sendable {
    public var checks: Double
    public var ms: Double
    public var flagged: Double

    public init(
      checks: Double,
      ms: Double,
      flagged: Double
    ) {
      self.checks = checks
      self.ms = ms
      self.flagged = flagged
    }
  }

  public struct TraceGuardrailHit: Codable, Hashable, Sendable {
    public var rule: String
    public var ruleLabel: String
    public var ruleDoc: String?
    public var severity: String
    public var severityLabel: String
    public var match: String?
    public var count: Int

    public init(
      rule: String,
      ruleLabel: String,
      ruleDoc: String? = nil,
      severity: String,
      severityLabel: String,
      match: String? = nil,
      count: Int
    ) {
      self.rule = rule
      self.ruleLabel = ruleLabel
      self.ruleDoc = ruleDoc
      self.severity = severity
      self.severityLabel = severityLabel
      self.match = match
      self.count = count
    }
  }

  public struct TraceGuardrailReading: Codable, Hashable, Sendable {
    public var totals: [TraceGuardrailCost]
    public var checks: TraceCheckReading

    public init(
      totals: [TraceGuardrailCost],
      checks: TraceCheckReading
    ) {
      self.totals = totals
      self.checks = checks
    }
  }

  /// Told apart by `kind`.
  public enum TraceItem: Codable, Hashable, Sendable {
    case reasoning(TraceItemReasoning)
    case narration(TraceItemReasoning)
    case tool(TraceItemTool)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "reasoning": self = .reasoning(try TraceItemReasoning(from: decoder))
      case "narration": self = .narration(try TraceItemReasoning(from: decoder))
      case "tool": self = .tool(try TraceItemTool(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .reasoning(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("reasoning", forKey: .key)
        try value.encode(to: encoder)
      case .narration(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("narration", forKey: .key)
        try value.encode(to: encoder)
      case .tool(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tool", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var id: String? {
      switch self {
      case .reasoning(let value): value.id
      case .narration(let value): value.id
      case .tool(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }
  }

  public struct TraceItemReasoning: Codable, Hashable, Sendable {
    public var id: String
    public var text: String

    public init(
      id: String,
      text: String
    ) {
      self.id = id
      self.text = text
    }
  }

  public struct TraceItemTool: Codable, Hashable, Sendable {
    public var id: String
    public var block: ToolBlock

    public init(
      id: String,
      block: ToolBlock
    ) {
      self.id = id
      self.block = block
    }
  }

  public struct TraceLatency: Codable, Hashable, Sendable {
    public var firstTextMs: Double?
    public var heldMs: Double?
    public var tokensPerSecond: Double?
    public var guardrails: TraceGuardrailCost?

    public init(
      firstTextMs: Double? = nil,
      heldMs: Double? = nil,
      tokensPerSecond: Double? = nil,
      guardrails: TraceGuardrailCost? = nil
    ) {
      self.firstTextMs = firstTextMs
      self.heldMs = heldMs
      self.tokensPerSecond = tokensPerSecond
      self.guardrails = guardrails
    }
  }

  public struct TraceMark: Codable, Hashable, Sendable {
    public var id: String
    public var actor: TraceActor
    public var name: String
    public var label: String
    public var durationMs: Double
    public var cost: Double?
    public var outcome: TraceOutcome?

    public init(
      id: String,
      actor: TraceActor,
      name: String,
      label: String,
      durationMs: Double,
      cost: Double? = nil,
      outcome: TraceOutcome? = nil
    ) {
      self.id = id
      self.actor = actor
      self.name = name
      self.label = label
      self.durationMs = durationMs
      self.cost = cost
      self.outcome = outcome
    }
  }

  public struct TraceMessage: Codable, Hashable, Sendable {
    public var role: String
    public var parts: [TraceMessagePart]

    public init(
      role: String,
      parts: [TraceMessagePart]
    ) {
      self.role = role
      self.parts = parts
    }
  }

  /// Told apart by `kind`.
  public enum TraceMessagePart: Codable, Hashable, Sendable {
    case data(TraceMessagePartData)
    case text(Wire.UserTextPartText)
    case call(TheoremHostCallRequest)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "data": self = .data(try TraceMessagePartData(from: decoder))
      case "text": self = .text(try Wire.UserTextPartText(from: decoder))
      case "call": self = .call(try TheoremHostCallRequest(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .data(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("data", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .call(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("call", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct TraceMessagePartData: Codable, Hashable, Sendable {
    public var value: JSONValue?

    public init(
      value: JSONValue? = nil
    ) {
      self.value = value
    }

    private enum CodingKeys: String, CodingKey {
      case value
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.value = values.contains(.value) ? try values.decode(JSONValue.self, forKey: .value) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encodeIfPresent(value, forKey: .value)
    }
  }

  public struct TraceNode: Codable, Hashable, Sendable {
    public var id: String
    public var span: TraceSpan
    public var record: Wire.TraceRecord
    public var meta: TraceSpanMeta
    public var startMs: Double
    public var durationMs: Double
    public var children: [TraceNode]

    public init(
      id: String,
      span: TraceSpan,
      record: Wire.TraceRecord,
      meta: TraceSpanMeta,
      startMs: Double,
      durationMs: Double,
      children: [TraceNode]
    ) {
      self.id = id
      self.span = span
      self.record = record
      self.meta = meta
      self.startMs = startMs
      self.durationMs = durationMs
      self.children = children
    }
  }

  public enum TraceNumberUnit: RawRepresentable, Codable, Hashable, Sendable {
    case none_
    case usd
    case duration
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "none": self = .none_
      case "usd": self = .usd
      case "duration": self = .duration
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .none_: "none"
      case .usd: "usd"
      case .duration: "duration"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceOptionMeta: Codable, Hashable, Sendable {
    public var label: String
    public var doc: String

    public init(
      label: String,
      doc: String
    ) {
      self.label = label
      self.doc = doc
    }
  }

  public struct TraceOutcome: Codable, Hashable, Sendable {
    public var label: String
    public var doc: String?
    public var code: String?
    public var tone: Tone

    public init(
      label: String,
      doc: String? = nil,
      code: String? = nil,
      tone: Tone
    ) {
      self.label = label
      self.doc = doc
      self.code = code
      self.tone = tone
    }
  }

  public struct TracePanel: Codable, Hashable, Sendable {
    public var attribute: String
    public var title: String
    public var doc: String?
    public var isFolded: Bool
    public var body: TracePanelBody

    public init(
      attribute: String,
      title: String,
      doc: String? = nil,
      isFolded: Bool,
      body: TracePanelBody
    ) {
      self.attribute = attribute
      self.title = title
      self.doc = doc
      self.isFolded = isFolded
      self.body = body
    }
  }

  /// Told apart by `kind`.
  public enum TracePanelBody: Codable, Hashable, Sendable {
    case prose(Wire.UserTextPartText)
    case data(TraceMessagePartData)
    case messages(TracePanelBodyMessages)
    case texts(TracePanelBodyTexts)
    case tools(TracePanelBodyTools)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "prose": self = .prose(try Wire.UserTextPartText(from: decoder))
      case "data": self = .data(try TraceMessagePartData(from: decoder))
      case "messages": self = .messages(try TracePanelBodyMessages(from: decoder))
      case "texts": self = .texts(try TracePanelBodyTexts(from: decoder))
      case "tools": self = .tools(try TracePanelBodyTools(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .prose(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("prose", forKey: .key)
        try value.encode(to: encoder)
      case .data(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("data", forKey: .key)
        try value.encode(to: encoder)
      case .messages(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("messages", forKey: .key)
        try value.encode(to: encoder)
      case .texts(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("texts", forKey: .key)
        try value.encode(to: encoder)
      case .tools(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tools", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct TracePanelBodyMessages: Codable, Hashable, Sendable {
    public var messages: [TraceMessage]

    public init(
      messages: [TraceMessage]
    ) {
      self.messages = messages
    }
  }

  public struct TracePanelBodyTexts: Codable, Hashable, Sendable {
    public var texts: [String]

    public init(
      texts: [String]
    ) {
      self.texts = texts
    }
  }

  public struct TracePanelBodyTools: Codable, Hashable, Sendable {
    public var tools: [TraceToolOffer]

    public init(
      tools: [TraceToolOffer]
    ) {
      self.tools = tools
    }
  }

  public struct TracePassKind: Codable, Hashable, Sendable {
    public var name: String
    public var count: Int
    public var ms: Double?

    public init(
      name: String,
      count: Int,
      ms: Double? = nil
    ) {
      self.name = name
      self.count = count
      self.ms = ms
    }
  }

  public struct TraceReadEvent: Codable, Hashable, Sendable {
    public var label: String
    public var offsetMs: Double
    public var entries: [TraceEntry]

    public init(
      label: String,
      offsetMs: Double,
      entries: [TraceEntry]
    ) {
      self.label = label
      self.offsetMs = offsetMs
      self.entries = entries
    }
  }

  /// Told apart by `kind`.
  public enum TraceReadValue: Codable, Hashable, Sendable {
    case option(TraceOptionMeta)
    case text(Wire.UserTextPartText)
    case time(TraceReadValueTime)
    case flag(TraceReadValueFlag)
    case number(TraceReadValueNumber)
    case list(TraceReadValueList)
    case groups(TraceReadValueGroups)
    case stored(TraceReadValueStored)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "option": self = .option(try TraceOptionMeta(from: decoder))
      case "text": self = .text(try Wire.UserTextPartText(from: decoder))
      case "time": self = .time(try TraceReadValueTime(from: decoder))
      case "flag": self = .flag(try TraceReadValueFlag(from: decoder))
      case "number": self = .number(try TraceReadValueNumber(from: decoder))
      case "list": self = .list(try TraceReadValueList(from: decoder))
      case "groups": self = .groups(try TraceReadValueGroups(from: decoder))
      case "stored": self = .stored(try TraceReadValueStored(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .option(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("option", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .time(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("time", forKey: .key)
        try value.encode(to: encoder)
      case .flag(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("flag", forKey: .key)
        try value.encode(to: encoder)
      case .number(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("number", forKey: .key)
        try value.encode(to: encoder)
      case .list(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("list", forKey: .key)
        try value.encode(to: encoder)
      case .groups(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("groups", forKey: .key)
        try value.encode(to: encoder)
      case .stored(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("stored", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct TraceReadValueFlag: Codable, Hashable, Sendable {
    public var isOn: Bool

    public init(
      isOn: Bool
    ) {
      self.isOn = isOn
    }
  }

  public struct TraceReadValueGroups: Codable, Hashable, Sendable {
    public var groups: [[TraceEntry]]

    public init(
      groups: [[TraceEntry]]
    ) {
      self.groups = groups
    }
  }

  public struct TraceReadValueList: Codable, Hashable, Sendable {
    public var items: [String]

    public init(
      items: [String]
    ) {
      self.items = items
    }
  }

  public struct TraceReadValueNumber: Codable, Hashable, Sendable {
    public var value: Double
    public var unit: TraceNumberUnit

    public init(
      value: Double,
      unit: TraceNumberUnit
    ) {
      self.value = value
      self.unit = unit
    }
  }

  public struct TraceReadValueStored: Codable, Hashable, Sendable {
    public var code: String
    public var language: TraceStoredLanguage

    public init(
      code: String,
      language: TraceStoredLanguage
    ) {
      self.code = code
      self.language = language
    }
  }

  public struct TraceReadValueTime: Codable, Hashable, Sendable {
    public var ms: Double

    public init(
      ms: Double
    ) {
      self.ms = ms
    }
  }

  public struct TraceReading: Codable, Hashable, Sendable {
    public var isCalls: Bool
    public var turns: [TraceTurnSummary]
    public var totals: TraceTotals
    public var tools: Double
    public var time: [TraceTimeShare]
    public var tokens: TraceTokenSums
    public var open: TraceTurnReading?

    public init(
      isCalls: Bool,
      turns: [TraceTurnSummary],
      totals: TraceTotals,
      tools: Double,
      time: [TraceTimeShare],
      tokens: TraceTokenSums,
      open: TraceTurnReading? = nil
    ) {
      self.isCalls = isCalls
      self.turns = turns
      self.totals = totals
      self.tools = tools
      self.time = time
      self.tokens = tokens
      self.open = open
    }
  }

  /// Told apart by `kind`.
  public enum TraceRow: Codable, Hashable, Sendable {
    case tools(TraceRowTools)
    case text(TraceRowText)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "tools": self = .tools(try TraceRowTools(from: decoder))
      case "text": self = .text(try TraceRowText(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .tools(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("tools", forKey: .key)
        try value.encode(to: encoder)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var key: String? {
      switch self {
      case .tools(let value): value.key
      case .text(let value): value.key
      case .unknown(let value): value["key"]?.string
      }
    }
  }

  public struct TraceRowText: Codable, Hashable, Sendable {
    public var key: String
    public var text: String
    public var streaming: Bool

    public init(
      key: String,
      text: String,
      streaming: Bool
    ) {
      self.key = key
      self.text = text
      self.streaming = streaming
    }
  }

  public struct TraceRowTools: Codable, Hashable, Sendable {
    public var key: String
    public var calls: [ToolCallRow]

    public init(
      key: String,
      calls: [ToolCallRow]
    ) {
      self.key = key
      self.calls = calls
    }
  }

  public struct TraceSearchField: Codable, Hashable, Sendable {
    public var key: String
    public var label: String
    public var doc: String
    public var kind: TraceSearchKind
    public var group: String?
    public var options: [TraceSearchOption]?
    public var format: TraceValueFormat?

    public init(
      key: String,
      label: String,
      doc: String,
      kind: TraceSearchKind,
      group: String? = nil,
      options: [TraceSearchOption]? = nil,
      format: TraceValueFormat? = nil
    ) {
      self.key = key
      self.label = label
      self.doc = doc
      self.kind = kind
      self.group = group
      self.options = options
      self.format = format
    }
  }

  public enum TraceSearchKind: RawRepresentable, Codable, Hashable, Sendable {
    case number
    case options
    case text
    case flag
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "number": self = .number
      case "options": self = .options
      case "text": self = .text
      case "flag": self = .flag
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .number: "number"
      case .options: "options"
      case .text: "text"
      case .flag: "flag"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceSearchOperators: Codable, Hashable, Sendable {
    public var options: [Option]
    public var number: [Number]
    public var text: [Text]
    public var flag: [Flag]

    public init(
      options: [Option],
      number: [Number],
      text: [Text],
      flag: [Flag]
    ) {
      self.options = options
      self.number = number
      self.text = text
      self.flag = flag
    }
  }

  public struct TraceSearchOption: Codable, Hashable, Sendable {
    public var value: String
    public var label: String
    public var doc: String?

    public init(
      value: String,
      label: String,
      doc: String? = nil
    ) {
      self.value = value
      self.label = label
      self.doc = doc
    }
  }

  public struct TraceSection: Codable, Hashable, Sendable {
    public var key: String
    public var title: String?
    public var entries: [TraceEntry]

    public init(
      key: String,
      title: String? = nil,
      entries: [TraceEntry]
    ) {
      self.key = key
      self.title = title
      self.entries = entries
    }
  }

  public struct TraceSlowStep: Codable, Hashable, Sendable {
    public var mark: TraceMark
    public var call: Double?

    public init(
      mark: TraceMark,
      call: Double? = nil
    ) {
      self.mark = mark
      self.call = call
    }
  }

  public struct TraceSpan: Codable, Hashable, Sendable {
    public var traceId: String
    public var spanId: String
    public var parentSpanId: String?
    public var name: String
    public var kind: Wire.SpanKind
    public var startTimeUnixNano: String
    public var endTimeUnixNano: String
    public var attributes: JSONValue?
    public var events: [TraceSpanEvent]
    public var links: [TraceSpanLink]
    public var status: Wire.SpanStatus

    public init(
      traceId: String,
      spanId: String,
      parentSpanId: String? = nil,
      name: String,
      kind: Wire.SpanKind,
      startTimeUnixNano: String,
      endTimeUnixNano: String,
      attributes: JSONValue? = nil,
      events: [TraceSpanEvent],
      links: [TraceSpanLink],
      status: Wire.SpanStatus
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

    private enum CodingKeys: String, CodingKey {
      case traceId, spanId, parentSpanId, name, kind, startTimeUnixNano, endTimeUnixNano, attributes, events, links, status
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.traceId = try values.decode(String.self, forKey: .traceId)
      self.spanId = try values.decode(String.self, forKey: .spanId)
      self.parentSpanId = try values.decodeIfPresent(String.self, forKey: .parentSpanId)
      self.name = try values.decode(String.self, forKey: .name)
      self.kind = try values.decode(Wire.SpanKind.self, forKey: .kind)
      self.startTimeUnixNano = try values.decode(String.self, forKey: .startTimeUnixNano)
      self.endTimeUnixNano = try values.decode(String.self, forKey: .endTimeUnixNano)
      self.attributes = values.contains(.attributes) ? try values.decode(JSONValue.self, forKey: .attributes) : nil
      self.events = try values.decode([TraceSpanEvent].self, forKey: .events)
      self.links = try values.decode([TraceSpanLink].self, forKey: .links)
      self.status = try values.decode(Wire.SpanStatus.self, forKey: .status)
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(traceId, forKey: .traceId)
      try values.encode(spanId, forKey: .spanId)
      try values.encodeIfPresent(parentSpanId, forKey: .parentSpanId)
      try values.encode(name, forKey: .name)
      try values.encode(kind, forKey: .kind)
      try values.encode(startTimeUnixNano, forKey: .startTimeUnixNano)
      try values.encode(endTimeUnixNano, forKey: .endTimeUnixNano)
      try values.encodeIfPresent(attributes, forKey: .attributes)
      try values.encode(events, forKey: .events)
      try values.encode(links, forKey: .links)
      try values.encode(status, forKey: .status)
    }
  }

  public struct TraceSpanBar: Codable, Hashable, Sendable {
    public var mark: TraceMark
    public var depth: Double
    public var from: Double
    public var to: Double
    public var isFailed: Bool

    public init(
      mark: TraceMark,
      depth: Double,
      from: Double,
      to: Double,
      isFailed: Bool
    ) {
      self.mark = mark
      self.depth = depth
      self.from = from
      self.to = to
      self.isFailed = isFailed
    }
  }

  public struct TraceSpanEvent: Codable, Hashable, Sendable {
    public var name: String
    public var timeUnixNano: String
    public var attributes: JSONValue?

    public init(
      name: String,
      timeUnixNano: String,
      attributes: JSONValue? = nil
    ) {
      self.name = name
      self.timeUnixNano = timeUnixNano
      self.attributes = attributes
    }

    private enum CodingKeys: String, CodingKey {
      case name, timeUnixNano, attributes
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.timeUnixNano = try values.decode(String.self, forKey: .timeUnixNano)
      self.attributes = values.contains(.attributes) ? try values.decode(JSONValue.self, forKey: .attributes) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encode(timeUnixNano, forKey: .timeUnixNano)
      try values.encodeIfPresent(attributes, forKey: .attributes)
    }
  }

  public struct TraceSpanLink: Codable, Hashable, Sendable {
    public var traceId: String
    public var spanId: String
    public var attributes: JSONValue?

    public init(
      traceId: String,
      spanId: String,
      attributes: JSONValue? = nil
    ) {
      self.traceId = traceId
      self.spanId = spanId
      self.attributes = attributes
    }

    private enum CodingKeys: String, CodingKey {
      case traceId, spanId, attributes
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.traceId = try values.decode(String.self, forKey: .traceId)
      self.spanId = try values.decode(String.self, forKey: .spanId)
      self.attributes = values.contains(.attributes) ? try values.decode(JSONValue.self, forKey: .attributes) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(traceId, forKey: .traceId)
      try values.encode(spanId, forKey: .spanId)
      try values.encodeIfPresent(attributes, forKey: .attributes)
    }
  }

  public struct TraceSpanMeta: Codable, Hashable, Sendable {
    public var type: TraceSpanType
    public var label: String
    public var doc: String
    public var subject: String?

    public init(
      type: TraceSpanType,
      label: String,
      doc: String,
      subject: String? = nil
    ) {
      self.type = type
      self.label = label
      self.doc = doc
      self.subject = subject
    }
  }

  public struct TraceSpanReading: Codable, Hashable, Sendable {
    public var mark: TraceMark
    public var offsetMs: Double
    public var message: String?
    public var panels: [TracePanel]
    public var record: TraceSpanRecord
    public var children: [TraceMark]
    public var words: TraceSpanWords

    public init(
      mark: TraceMark,
      offsetMs: Double,
      message: String? = nil,
      panels: [TracePanel],
      record: TraceSpanRecord,
      children: [TraceMark],
      words: TraceSpanWords
    ) {
      self.mark = mark
      self.offsetMs = offsetMs
      self.message = message
      self.panels = panels
      self.record = record
      self.children = children
      self.words = words
    }
  }

  public struct TraceSpanRecord: Codable, Hashable, Sendable {
    public var usage: [TraceEntry]?
    public var fields: [TraceEntry]
    public var sections: [TraceSection]
    public var events: [TraceReadEvent]
    public var links: [[TraceEntry]]
    public var resource: [TraceEntry]?
    public var metadata: [TraceEntry]?

    public init(
      usage: [TraceEntry]? = nil,
      fields: [TraceEntry],
      sections: [TraceSection],
      events: [TraceReadEvent],
      links: [[TraceEntry]],
      resource: [TraceEntry]? = nil,
      metadata: [TraceEntry]? = nil
    ) {
      self.usage = usage
      self.fields = fields
      self.sections = sections
      self.events = events
      self.links = links
      self.resource = resource
      self.metadata = metadata
    }
  }

  public enum TraceSpanType: RawRepresentable, Codable, Hashable, Sendable {
    case session
    case host
    case tool
    case decision
    case http
    case call
    case turn
    case response
    case reconnect
    case cutout
    case evaluation
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "session": self = .session
      case "host": self = .host
      case "tool": self = .tool
      case "decision": self = .decision
      case "http": self = .http
      case "call": self = .call
      case "turn": self = .turn
      case "response": self = .response
      case "reconnect": self = .reconnect
      case "cutout": self = .cutout
      case "evaluation": self = .evaluation
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .session: "session"
      case .host: "host"
      case .tool: "tool"
      case .decision: "decision"
      case .http: "http"
      case .call: "call"
      case .turn: "turn"
      case .response: "response"
      case .reconnect: "reconnect"
      case .cutout: "cutout"
      case .evaluation: "evaluation"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceSpanWords: Codable, Hashable, Sendable {
    public var usage: String
    public var usageDoc: String
    public var children: String
    public var childrenDoc: String
    public var events: String
    public var links: String
    public var resource: String
    public var metadata: String

    public init(
      usage: String,
      usageDoc: String,
      children: String,
      childrenDoc: String,
      events: String,
      links: String,
      resource: String,
      metadata: String
    ) {
      self.usage = usage
      self.usageDoc = usageDoc
      self.children = children
      self.childrenDoc = childrenDoc
      self.events = events
      self.links = links
      self.resource = resource
      self.metadata = metadata
    }
  }

  public struct TraceStat: Codable, Hashable, Sendable {
    public var key: TraceStatKey
    public var label: String
    public var value: String
    public var lines: [String]
    public var isFailed: Bool

    public init(
      key: TraceStatKey,
      label: String,
      value: String,
      lines: [String],
      isFailed: Bool
    ) {
      self.key = key
      self.label = label
      self.value = value
      self.lines = lines
      self.isFailed = isFailed
    }
  }

  public enum TraceStatKey: RawRepresentable, Codable, Hashable, Sendable {
    case guardrails
    case tokens
    case duration
    case firstText
    case cost
    case steps
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "guardrails": self = .guardrails
      case "tokens": self = .tokens
      case "duration": self = .duration
      case "firstText": self = .firstText
      case "cost": self = .cost
      case "steps": self = .steps
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .guardrails: "guardrails"
      case .tokens: "tokens"
      case .duration: "duration"
      case .firstText: "firstText"
      case .cost: "cost"
      case .steps: "steps"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `kind`.
  public enum TraceStep: Codable, Hashable, Sendable {
    case ask(TraceStepAsk)
    case span(TraceStepSpan)
    case event(TraceStepEvent)
    case answer(TraceStepAnswer)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "ask": self = .ask(try TraceStepAsk(from: decoder))
      case "span": self = .span(try TraceStepSpan(from: decoder))
      case "event": self = .event(try TraceStepEvent(from: decoder))
      case "answer": self = .answer(try TraceStepAnswer(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .ask(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ask", forKey: .key)
        try value.encode(to: encoder)
      case .span(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("span", forKey: .key)
        try value.encode(to: encoder)
      case .event(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("event", forKey: .key)
        try value.encode(to: encoder)
      case .answer(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("answer", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var id: String? {
      switch self {
      case .ask(let value): value.id
      case .span(let value): value.id
      case .event(let value): value.id
      case .answer(let value): value.id
      case .unknown(let value): value["id"]?.string
      }
    }

    public var node: TraceNode? {
      switch self {
      case .ask(let value): value.node
      case .span(let value): value.node
      case .event(let value): value.node
      case .answer(let value): value.node
      case .unknown: nil
      }
    }

    public var offsetMs: Double? {
      switch self {
      case .ask(let value): value.offsetMs
      case .span(let value): value.offsetMs
      case .event(let value): value.offsetMs
      case .answer(let value): value.offsetMs
      case .unknown: nil
      }
    }
  }

  public struct TraceStepAnswer: Codable, Hashable, Sendable {
    public var id: String
    public var node: TraceNode
    public var offsetMs: Double
    public var text: String?

    public init(
      id: String,
      node: TraceNode,
      offsetMs: Double,
      text: String? = nil
    ) {
      self.id = id
      self.node = node
      self.offsetMs = offsetMs
      self.text = text
    }
  }

  public struct TraceStepAsk: Codable, Hashable, Sendable {
    public var id: String
    public var node: TraceNode
    public var offsetMs: Double
    public var text: String

    public init(
      id: String,
      node: TraceNode,
      offsetMs: Double,
      text: String
    ) {
      self.id = id
      self.node = node
      self.offsetMs = offsetMs
      self.text = text
    }
  }

  public struct TraceStepEvent: Codable, Hashable, Sendable {
    public var id: String
    public var node: TraceNode
    public var offsetMs: Double
    public var label: String
    public var detail: [String]
    public var doc: String

    public init(
      id: String,
      node: TraceNode,
      offsetMs: Double,
      label: String,
      detail: [String],
      doc: String
    ) {
      self.id = id
      self.node = node
      self.offsetMs = offsetMs
      self.label = label
      self.detail = detail
      self.doc = doc
    }
  }

  /// Told apart by `kind`.
  public enum TraceStepLine: Codable, Hashable, Sendable {
    case words(TraceStepLineWords)
    case requested(TraceStepLineRequested)
    case wrote
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "words": self = .words(try TraceStepLineWords(from: decoder))
      case "requested": self = .requested(try TraceStepLineRequested(from: decoder))
      case "wrote": self = .wrote
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .words(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("words", forKey: .key)
        try value.encode(to: encoder)
      case .requested(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("requested", forKey: .key)
        try value.encode(to: encoder)
      case .wrote:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("wrote", forKey: .key)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct TraceStepLineRequested: Codable, Hashable, Sendable {
    public var count: Int

    public init(
      count: Int
    ) {
      self.count = count
    }
  }

  public struct TraceStepLineWords: Codable, Hashable, Sendable {
    public var words: [String]

    public init(
      words: [String]
    ) {
      self.words = words
    }
  }

  public struct TraceStepSpan: Codable, Hashable, Sendable {
    public var id: String
    public var node: TraceNode
    public var offsetMs: Double
    public var nested: Bool
    public var requested: Double

    public init(
      id: String,
      node: TraceNode,
      offsetMs: Double,
      nested: Bool,
      requested: Double
    ) {
      self.id = id
      self.node = node
      self.offsetMs = offsetMs
      self.nested = nested
      self.requested = requested
    }
  }

  public enum TraceStoredLanguage: RawRepresentable, Codable, Hashable, Sendable {
    case text
    case json
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "text": self = .text
      case "json": self = .json
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .text: "text"
      case .json: "json"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `kind`.
  public enum TraceStoryBody: Codable, Hashable, Sendable {
    case ask(Wire.UserTextPartText)
    case span(TraceStoryBodySpan)
    case event(TraceStoryBodyEvent)
    case answer(TraceStoryBodyAnswer)
    case failure(TraceStoryBodyFailure)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "ask": self = .ask(try Wire.UserTextPartText(from: decoder))
      case "span": self = .span(try TraceStoryBodySpan(from: decoder))
      case "event": self = .event(try TraceStoryBodyEvent(from: decoder))
      case "answer": self = .answer(try TraceStoryBodyAnswer(from: decoder))
      case "failure": self = .failure(try TraceStoryBodyFailure(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .ask(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("ask", forKey: .key)
        try value.encode(to: encoder)
      case .span(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("span", forKey: .key)
        try value.encode(to: encoder)
      case .event(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("event", forKey: .key)
        try value.encode(to: encoder)
      case .answer(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("answer", forKey: .key)
        try value.encode(to: encoder)
      case .failure(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("failure", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct TraceStoryBodyAnswer: Codable, Hashable, Sendable {
    public var text: String?

    public init(
      text: String? = nil
    ) {
      self.text = text
    }
  }

  public struct TraceStoryBodyEvent: Codable, Hashable, Sendable {
    public var label: String
    public var doc: String
    public var detail: [String]

    public init(
      label: String,
      doc: String,
      detail: [String]
    ) {
      self.label = label
      self.doc = doc
      self.detail = detail
    }
  }

  public struct TraceStoryBodyFailure: Codable, Hashable, Sendable {
    public var label: String?

    public init(
      label: String? = nil
    ) {
      self.label = label
    }
  }

  public struct TraceStoryBodySpan: Codable, Hashable, Sendable {
    public var mark: TraceMark
    public var line: TraceStepLine
    public var isNested: Bool

    public init(
      mark: TraceMark,
      line: TraceStepLine,
      isNested: Bool
    ) {
      self.mark = mark
      self.line = line
      self.isNested = isNested
    }
  }

  public struct TraceStoryLine: Codable, Hashable, Sendable {
    public var id: String
    public var spanId: String
    public var offsetMs: Double
    public var body: TraceStoryBody

    public init(
      id: String,
      spanId: String,
      offsetMs: Double,
      body: TraceStoryBody
    ) {
      self.id = id
      self.spanId = spanId
      self.offsetMs = offsetMs
      self.body = body
    }
  }

  public struct TraceSum: Codable, Hashable, Sendable {
    public var value: Double
    public var complete: Bool

    public init(
      value: Double,
      complete: Bool
    ) {
      self.value = value
      self.complete = complete
    }
  }

  public struct TraceSumKind: Codable, Hashable, Sendable {
    public var complete: Bool
    public var estimated: Bool?

    public init(
      complete: Bool,
      estimated: Bool? = nil
    ) {
      self.complete = complete
      self.estimated = estimated
    }
  }

  public struct TraceTimeKey: Codable, Hashable, Sendable {
    public var key: TraceTimeShareKey
    public var label: String
    public var value: String

    public init(
      key: TraceTimeShareKey,
      label: String,
      value: String
    ) {
      self.key = key
      self.label = label
      self.value = value
    }
  }

  public struct TraceTimeShare: Codable, Hashable, Sendable {
    public var key: TraceTimeShareKey
    public var ms: Double
    public var share: Double
    public var isDrawn: Bool
    public var isSliver: Bool

    public init(
      key: TraceTimeShareKey,
      ms: Double,
      share: Double,
      isDrawn: Bool,
      isSliver: Bool
    ) {
      self.key = key
      self.ms = ms
      self.share = share
      self.isDrawn = isDrawn
      self.isSliver = isSliver
    }
  }

  public enum TraceTimeShareKey: RawRepresentable, Codable, Hashable, Sendable {
    case tools
    case guardrails
    case model
    case hooks
    case other
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "tools": self = .tools
      case "guardrails": self = .guardrails
      case "model": self = .model
      case "hooks": self = .hooks
      case "other": self = .other
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .tools: "tools"
      case .guardrails: "guardrails"
      case .model: "model"
      case .hooks: "hooks"
      case .other: "other"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceTimeSplit: Codable, Hashable, Sendable {
    public var model: Double
    public var tools: Double
    public var guardrails: Double
    public var hooks: Double
    public var other: Double

    public init(
      model: Double,
      tools: Double,
      guardrails: Double,
      hooks: Double,
      other: Double
    ) {
      self.model = model
      self.tools = tools
      self.guardrails = guardrails
      self.hooks = hooks
      self.other = other
    }
  }

  public struct TraceTimeText: Codable, Hashable, Sendable {
    public var value: String
    public var note: String?
    public var parts: [TraceTimeKey]

    public init(
      value: String,
      note: String? = nil,
      parts: [TraceTimeKey]
    ) {
      self.value = value
      self.note = note
      self.parts = parts
    }
  }

  public enum TraceTokenKey: RawRepresentable, Codable, Hashable, Sendable {
    case output
    case fresh
    case cached
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "output": self = .output
      case "fresh": self = .fresh
      case "cached": self = .cached
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .output: "output"
      case .fresh: "fresh"
      case .cached: "cached"
      case .unknown(let value): value
      }
    }
  }

  public struct TraceTokenPart: Codable, Hashable, Sendable {
    public var key: TraceTokenKey
    public var value: Double

    public init(
      key: TraceTokenKey,
      value: Double
    ) {
      self.key = key
      self.value = value
    }
  }

  public struct TraceTokenSum: Codable, Hashable, Sendable {
    public var estimated: Bool
    public var value: Double
    public var complete: Bool

    public init(
      estimated: Bool,
      value: Double,
      complete: Bool
    ) {
      self.estimated = estimated
      self.value = value
      self.complete = complete
    }
  }

  public struct TraceTokenSums: Codable, Hashable, Sendable {
    public var total: Double
    public var cachedShare: Double?
    public var parts: [TraceTokenPart]

    public init(
      total: Double,
      cachedShare: Double? = nil,
      parts: [TraceTokenPart]
    ) {
      self.total = total
      self.cachedShare = cachedShare
      self.parts = parts
    }
  }

  public struct TraceTokens: Codable, Hashable, Sendable {
    public var fresh: Double
    public var cached: Double
    public var output: Double
    public var cost: Double?

    public init(
      fresh: Double,
      cached: Double,
      output: Double,
      cost: Double? = nil
    ) {
      self.fresh = fresh
      self.cached = cached
      self.output = output
      self.cost = cost
    }
  }

  public struct TraceTokensKey: Codable, Hashable, Sendable {
    public var key: TraceTokenKey
    public var label: String
    public var value: String

    public init(
      key: TraceTokenKey,
      label: String,
      value: String
    ) {
      self.key = key
      self.label = label
      self.value = value
    }
  }

  public struct TraceTokensText: Codable, Hashable, Sendable {
    public var value: String
    public var note: String?
    public var parts: [TraceTokensKey]

    public init(
      value: String,
      note: String? = nil,
      parts: [TraceTokensKey]
    ) {
      self.value = value
      self.note = note
      self.parts = parts
    }
  }

  public struct TraceTokensTip: Codable, Hashable, Sendable {
    public var detail: String
    public var summary: String

    public init(
      detail: String,
      summary: String
    ) {
      self.detail = detail
      self.summary = summary
    }
  }

  public struct TraceToolOffer: Codable, Hashable, Sendable {
    public var name: String
    public var description: String?
    public var parameters: JSONValue?

    public init(
      name: String,
      description: String? = nil,
      parameters: JSONValue? = nil
    ) {
      self.name = name
      self.description = description
      self.parameters = parameters
    }

    private enum CodingKeys: String, CodingKey {
      case name, description, parameters
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.name = try values.decode(String.self, forKey: .name)
      self.description = try values.decodeIfPresent(String.self, forKey: .description)
      self.parameters = values.contains(.parameters) ? try values.decode(JSONValue.self, forKey: .parameters) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(name, forKey: .name)
      try values.encodeIfPresent(description, forKey: .description)
      try values.encodeIfPresent(parameters, forKey: .parameters)
    }
  }

  public struct TraceTotals: Codable, Hashable, Sendable {
    public var spans: Double
    public var errors: Double
    public var durationMs: Double
    public var calls: Double
    public var input: TraceTokenSum?
    public var cached: TraceSum?
    public var output: TraceTokenSum?
    public var cost: TraceSum?

    public init(
      spans: Double,
      errors: Double,
      durationMs: Double,
      calls: Double,
      input: TraceTokenSum? = nil,
      cached: TraceSum? = nil,
      output: TraceTokenSum? = nil,
      cost: TraceSum? = nil
    ) {
      self.spans = spans
      self.errors = errors
      self.durationMs = durationMs
      self.calls = calls
      self.input = input
      self.cached = cached
      self.output = output
      self.cost = cost
    }
  }

  public struct TraceTurn: Codable, Hashable, Sendable {
    public var node: TraceNode
    public var totals: TraceTotals
    public var split: TraceTimeSplit
    public var failed: Bool

    public init(
      node: TraceNode,
      totals: TraceTotals,
      split: TraceTimeSplit,
      failed: Bool
    ) {
      self.node = node
      self.totals = totals
      self.split = split
      self.failed = failed
    }
  }

  public struct TraceTurnReading: Codable, Hashable, Sendable {
    public var id: String
    public var tools: Double
    public var latency: TraceLatency
    public var time: [TraceTimeShare]
    public var calls: [TraceCallColumn]
    public var callSums: TraceTokenSums
    public var slowest: [TraceSlowStep]
    public var bars: [TraceSpanBar]
    public var activity: [TraceActivitySlice]
    public var story: [TraceStoryLine]
    public var checks: TraceCheckReading
    public var search: [TraceSearchField]

    public init(
      id: String,
      tools: Double,
      latency: TraceLatency,
      time: [TraceTimeShare],
      calls: [TraceCallColumn],
      callSums: TraceTokenSums,
      slowest: [TraceSlowStep],
      bars: [TraceSpanBar],
      activity: [TraceActivitySlice],
      story: [TraceStoryLine],
      checks: TraceCheckReading,
      search: [TraceSearchField]
    ) {
      self.id = id
      self.tools = tools
      self.latency = latency
      self.time = time
      self.calls = calls
      self.callSums = callSums
      self.slowest = slowest
      self.bars = bars
      self.activity = activity
      self.story = story
      self.checks = checks
      self.search = search
    }
  }

  public struct TraceTurnRow: Codable, Hashable, Sendable {
    public var actor: TraceActor
    public var title: String?
    public var outcome: TraceOutcome?
    public var answered: String?

    public init(
      actor: TraceActor,
      title: String? = nil,
      outcome: TraceOutcome? = nil,
      answered: String? = nil
    ) {
      self.actor = actor
      self.title = title
      self.outcome = outcome
      self.answered = answered
    }
  }

  public struct TraceTurnSummary: Codable, Hashable, Sendable {
    public var id: String
    public var label: String
    public var subject: String?
    public var row: TraceTurnRow
    public var totals: TraceTotals
    public var split: TraceTimeSplit
    public var tokens: TraceTokens

    public init(
      id: String,
      label: String,
      subject: String? = nil,
      row: TraceTurnRow,
      totals: TraceTotals,
      split: TraceTimeSplit,
      tokens: TraceTokens
    ) {
      self.id = id
      self.label = label
      self.subject = subject
      self.row = row
      self.totals = totals
      self.split = split
      self.tokens = tokens
    }
  }

  public enum TraceValueFormat: RawRepresentable, Codable, Hashable, Sendable {
    case number
    case boolean
    case object
    case id
    case text
    case parts
    case tokens
    case seconds
    case milliseconds
    case usd
    case list
    case content
    case json
    case messages
    case time
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "number": self = .number
      case "boolean": self = .boolean
      case "object": self = .object
      case "id": self = .id
      case "text": self = .text
      case "parts": self = .parts
      case "tokens": self = .tokens
      case "seconds": self = .seconds
      case "milliseconds": self = .milliseconds
      case "usd": self = .usd
      case "list": self = .list
      case "content": self = .content
      case "json": self = .json
      case "messages": self = .messages
      case "time": self = .time
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .number: "number"
      case .boolean: "boolean"
      case .object: "object"
      case .id: "id"
      case .text: "text"
      case .parts: "parts"
      case .tokens: "tokens"
      case .seconds: "seconds"
      case .milliseconds: "milliseconds"
      case .usd: "usd"
      case .list: "list"
      case .content: "content"
      case .json: "json"
      case .messages: "messages"
      case .time: "time"
      case .unknown(let value): value
      }
    }
  }

  /// Told apart by `kind`.
  public enum TraceValueShape: Codable, Hashable, Sendable {
    case stored
    case text(TraceValueShapeText)
    case scalar(TraceValueShapeScalar)
    case list(TraceValueShapeList)
    case fields(TraceValueShapeFields)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "stored": self = .stored
      case "text": self = .text(try TraceValueShapeText(from: decoder))
      case "scalar": self = .scalar(try TraceValueShapeScalar(from: decoder))
      case "list": self = .list(try TraceValueShapeList(from: decoder))
      case "fields": self = .fields(try TraceValueShapeFields(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .stored:
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("stored", forKey: .key)
      case .text(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("text", forKey: .key)
        try value.encode(to: encoder)
      case .scalar(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("scalar", forKey: .key)
        try value.encode(to: encoder)
      case .list(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("list", forKey: .key)
        try value.encode(to: encoder)
      case .fields(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("fields", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }
  }

  public struct TraceValueShapeFields: Codable, Hashable, Sendable {
    public var fields: [String: TraceAttributeMeta]
    public var items: [JSONObject]

    public init(
      fields: [String: TraceAttributeMeta],
      items: [JSONObject]
    ) {
      self.fields = fields
      self.items = items
    }
  }

  public struct TraceValueShapeList: Codable, Hashable, Sendable {
    public var value: [String]

    public init(
      value: [String]
    ) {
      self.value = value
    }
  }

  public struct TraceValueShapeScalar: Codable, Hashable, Sendable {
    public var value: ScalarValue

    public init(
      value: ScalarValue
    ) {
      self.value = value
    }
  }

  public struct TraceValueShapeText: Codable, Hashable, Sendable {
    public var value: String

    public init(
      value: String
    ) {
      self.value = value
    }
  }

  public struct TranscriptOptions: Codable, Hashable, Sendable {
    public var usage: Bool?
    public var bodyKindPlacement: BodyKindPlacement?
    public var dividers: [String: String]?
    public var drawsRenderables: Bool?
    public var nameAppears: NameAppears?
    public var showResumedNotice: Bool?
    public var showToolDurations: Bool?
    public var showWorkStatus: Bool?
    public var stepLayout: StepLayout?
    public var toolFailureReasonKinds: [Wire.FailureKind]?
    public var toolMedia: ToolMediaShown?
    public var handle: String?

    public init(
      usage: Bool? = nil,
      bodyKindPlacement: BodyKindPlacement? = nil,
      dividers: [String: String]? = nil,
      drawsRenderables: Bool? = nil,
      nameAppears: NameAppears? = nil,
      showResumedNotice: Bool? = nil,
      showToolDurations: Bool? = nil,
      showWorkStatus: Bool? = nil,
      stepLayout: StepLayout? = nil,
      toolFailureReasonKinds: [Wire.FailureKind]? = nil,
      toolMedia: ToolMediaShown? = nil,
      handle: String? = nil
    ) {
      self.usage = usage
      self.bodyKindPlacement = bodyKindPlacement
      self.dividers = dividers
      self.drawsRenderables = drawsRenderables
      self.nameAppears = nameAppears
      self.showResumedNotice = showResumedNotice
      self.showToolDurations = showToolDurations
      self.showWorkStatus = showWorkStatus
      self.stepLayout = stepLayout
      self.toolFailureReasonKinds = toolFailureReasonKinds
      self.toolMedia = toolMedia
      self.handle = handle
    }
  }

  /// Told apart by `kind`.
  public enum TranscriptTurnGroup: Codable, Hashable, Sendable {
    case user(TranscriptTurnGroupUser)
    case assistant(TranscriptTurnGroupAssistant)
    /// One this app does not know, from a newer host.
    case unknown(JSONValue)

    private enum Key: String, CodingKey { case key = "kind" }

    public init(from decoder: any Decoder) throws {
      let key = try decoder.container(keyedBy: Key.self)
      switch try key.decode(String.self, forKey: .key) {
      case "user": self = .user(try TranscriptTurnGroupUser(from: decoder))
      case "assistant": self = .assistant(try TranscriptTurnGroupAssistant(from: decoder))
      default: self = .unknown(try JSONValue(from: decoder))
      }
    }

    public func encode(to encoder: any Encoder) throws {
      switch self {
      case .user(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("user", forKey: .key)
        try value.encode(to: encoder)
      case .assistant(let value):
        var key = encoder.container(keyedBy: Key.self)
        try key.encode("assistant", forKey: .key)
        try value.encode(to: encoder)
      case .unknown(let value): try value.encode(to: encoder)
      }
    }

    public var key: String? {
      switch self {
      case .user(let value): value.key
      case .assistant(let value): value.key
      case .unknown(let value): value["key"]?.string
      }
    }

    public var blocks: [Wire.TranscriptBlock]? {
      switch self {
      case .user(let value): value.blocks
      case .assistant(let value): value.blocks
      case .unknown: nil
      }
    }

    public var stop: Wire.Stop? {
      switch self {
      case .user(let value): value.stop
      case .assistant(let value): value.stop
      case .unknown: nil
      }
    }

    public var host: [JSONValue]? {
      switch self {
      case .user(let value): value.host
      case .assistant(let value): value.host
      case .unknown: nil
      }
    }
  }

  public struct TranscriptTurnGroupAssistant: Codable, Hashable, Sendable {
    public var key: String
    public var blocks: [Wire.TranscriptBlock]
    public var workedMs: Double?
    public var endedAt: Double?
    public var usage: TurnUsage?
    public var stop: Wire.Stop?
    public var host: [JSONValue]?

    public init(
      key: String,
      blocks: [Wire.TranscriptBlock],
      workedMs: Double? = nil,
      endedAt: Double? = nil,
      usage: TurnUsage? = nil,
      stop: Wire.Stop? = nil,
      host: [JSONValue]? = nil
    ) {
      self.key = key
      self.blocks = blocks
      self.workedMs = workedMs
      self.endedAt = endedAt
      self.usage = usage
      self.stop = stop
      self.host = host
    }
  }

  public struct TranscriptTurnGroupUser: Codable, Hashable, Sendable {
    public var key: String
    public var blocks: [Wire.TranscriptBlock]
    public var stop: Wire.Stop?
    public var host: [JSONValue]?

    public init(
      key: String,
      blocks: [Wire.TranscriptBlock],
      stop: Wire.Stop? = nil,
      host: [JSONValue]? = nil
    ) {
      self.key = key
      self.blocks = blocks
      self.stop = stop
      self.host = host
    }
  }

  public struct TurnCost: Codable, Hashable, Sendable {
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

  public struct TurnFailure: Codable, Hashable, Sendable {
    public var error: String
    public var errorKind: Wire.FailureKind
    public var errorInternal: String?
    public var errorStack: String?
    public var issues: [AttachmentValidationIssue]?
    public var aborted: Bool?

    public init(
      error: String,
      errorKind: Wire.FailureKind,
      errorInternal: String? = nil,
      errorStack: String? = nil,
      issues: [AttachmentValidationIssue]? = nil,
      aborted: Bool? = nil
    ) {
      self.error = error
      self.errorKind = errorKind
      self.errorInternal = errorInternal
      self.errorStack = errorStack
      self.issues = issues
      self.aborted = aborted
    }
  }

  public struct TurnNotice: Codable, Hashable, Sendable {
    public var kind: TurnNoticeKind
    public var text: String

    public init(
      kind: TurnNoticeKind,
      text: String
    ) {
      self.kind = kind
      self.text = text
    }
  }

  public enum TurnNoticeKind: RawRepresentable, Codable, Hashable, Sendable {
    case failed
    case resumed
    case stopped
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "failed": self = .failed
      case "resumed": self = .resumed
      case "stopped": self = .stopped
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .failed: "failed"
      case .resumed: "resumed"
      case .stopped: "stopped"
      case .unknown(let value): value
      }
    }
  }

  public struct TurnTokens: Codable, Hashable, Sendable {
    public var input: Double
    public var output: Double
    public var thinking: Double?
    public var toolUse: Double?
    public var cached: Double?
    public var cacheWrite: Double?
    public var cacheWrite1h: Double?
    public var total: Double
    public var cost: TurnCost?
    public var estimated: [Wire.Estimated]?
    public var unknownMedia: Wire.UnknownMedia?
    public var byModality: Wire.ByModality?
    public var grounding: [Wire.TokensGrounding]?

    public init(
      input: Double,
      output: Double,
      thinking: Double? = nil,
      toolUse: Double? = nil,
      cached: Double? = nil,
      cacheWrite: Double? = nil,
      cacheWrite1h: Double? = nil,
      total: Double,
      cost: TurnCost? = nil,
      estimated: [Wire.Estimated]? = nil,
      unknownMedia: Wire.UnknownMedia? = nil,
      byModality: Wire.ByModality? = nil,
      grounding: [Wire.TokensGrounding]? = nil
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

  public struct TurnUsage: Codable, Hashable, Sendable {
    public var total: Double
    public var cost: Cost?

    public init(
      total: Double,
      cost: Cost? = nil
    ) {
      self.total = total
      self.cost = cost
    }
  }

  public enum UnreadableReason: RawRepresentable, Codable, Hashable, Sendable {
    case invalidJson
    case noInputs
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "invalid_json": self = .invalidJson
      case "no_inputs": self = .noInputs
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .invalidJson: "invalid_json"
      case .noInputs: "no_inputs"
      case .unknown(let value): value
      }
    }
  }

  public struct Usage: Codable, Hashable, Sendable {
    public var inputTokens: Double?
    public var costUsd: Double?

    public init(
      inputTokens: Double? = nil,
      costUsd: Double? = nil
    ) {
      self.inputTokens = inputTokens
      self.costUsd = costUsd
    }
  }

  public struct UserAttachmentBlock: Codable, Hashable, Sendable {
    public var kind: Wire.UserFileKind
    public var name: String
    public var mimeType: String
    public var sizeBytes: Double
    public var data: String?
    public var uri: String?
    public var type: Wire.UserFileType?
    public var metadata: JSONObject?
    public var messageId: String?
    public var id: String
    public var host: JSONValue?

    public init(
      kind: Wire.UserFileKind,
      name: String,
      mimeType: String,
      sizeBytes: Double,
      data: String? = nil,
      uri: String? = nil,
      type: Wire.UserFileType? = nil,
      metadata: JSONObject? = nil,
      messageId: String? = nil,
      id: String,
      host: JSONValue? = nil
    ) {
      self.kind = kind
      self.name = name
      self.mimeType = mimeType
      self.sizeBytes = sizeBytes
      self.data = data
      self.uri = uri
      self.type = type
      self.metadata = metadata
      self.messageId = messageId
      self.id = id
      self.host = host
    }

    private enum CodingKeys: String, CodingKey {
      case kind, name, mimeType, sizeBytes, data, uri, type, metadata, messageId, id, host
    }

    public init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      self.kind = try values.decode(Wire.UserFileKind.self, forKey: .kind)
      self.name = try values.decode(String.self, forKey: .name)
      self.mimeType = try values.decode(String.self, forKey: .mimeType)
      self.sizeBytes = try values.decode(Double.self, forKey: .sizeBytes)
      self.data = try values.decodeIfPresent(String.self, forKey: .data)
      self.uri = try values.decodeIfPresent(String.self, forKey: .uri)
      self.type = try values.decodeIfPresent(Wire.UserFileType.self, forKey: .type)
      self.metadata = try values.decodeIfPresent(JSONObject.self, forKey: .metadata)
      self.messageId = try values.decodeIfPresent(String.self, forKey: .messageId)
      self.id = try values.decode(String.self, forKey: .id)
      self.host = values.contains(.host) ? try values.decode(JSONValue.self, forKey: .host) : nil
    }

    public func encode(to encoder: any Encoder) throws {
      var values = encoder.container(keyedBy: CodingKeys.self)
      try values.encode(kind, forKey: .kind)
      try values.encode(name, forKey: .name)
      try values.encode(mimeType, forKey: .mimeType)
      try values.encode(sizeBytes, forKey: .sizeBytes)
      try values.encodeIfPresent(data, forKey: .data)
      try values.encodeIfPresent(uri, forKey: .uri)
      try values.encodeIfPresent(type, forKey: .type)
      try values.encodeIfPresent(metadata, forKey: .metadata)
      try values.encodeIfPresent(messageId, forKey: .messageId)
      try values.encode(id, forKey: .id)
      try values.encodeIfPresent(host, forKey: .host)
    }
  }

  public enum UserStatus: RawRepresentable, Codable, Hashable, Sendable {
    case sending
    case sent
    case delivered
    case read
    /// One this app does not know, from a newer host.
    case unknown(String)

    public init(rawValue: String) {
      switch rawValue {
      case "sending": self = .sending
      case "sent": self = .sent
      case "delivered": self = .delivered
      case "read": self = .read
      default: self = .unknown(rawValue)
      }
    }

    public var rawValue: String {
      switch self {
      case .sending: "sending"
      case .sent: "sent"
      case .delivered: "delivered"
      case .read: "read"
      case .unknown(let value): value
      }
    }
  }

  public struct UserTurnDraft: Codable, Hashable, Sendable {
    public var text: String?
    public var parts: [Wire.UserPart]?
    public var answers: Answers?
    public var attachments: [PendingAttachment]?
    public var voice: [PendingAttachment]?

    public init(
      text: String? = nil,
      parts: [Wire.UserPart]? = nil,
      answers: Answers? = nil,
      attachments: [PendingAttachment]? = nil,
      voice: [PendingAttachment]? = nil
    ) {
      self.text = text
      self.parts = parts
      self.answers = answers
      self.attachments = attachments
      self.voice = voice
    }
  }

  public struct Video: Codable, Hashable, Sendable {
    public var mimeType: String?
    public var frameIntervalMs: Double
    public var quality: Double?
    public var initialFacingMode: LiveFacingMode?
    public var camera: Camera?

    public init(
      mimeType: String? = nil,
      frameIntervalMs: Double,
      quality: Double? = nil,
      initialFacingMode: LiveFacingMode? = nil,
      camera: Camera? = nil
    ) {
      self.mimeType = mimeType
      self.frameIntervalMs = frameIntervalMs
      self.quality = quality
      self.initialFacingMode = initialFacingMode
      self.camera = camera
    }
  }

  public struct WalkAway: Codable, Hashable, Sendable {
    public var calls: [GatedToolContext]

    public init(
      calls: [GatedToolContext]
    ) {
      self.calls = calls
    }
  }

  public struct WallPlace: Codable, Hashable, Sendable {
    public var column: Int
    public var top: Double

    public init(
      column: Int,
      top: Double
    ) {
      self.column = column
      self.top = top
    }
  }

  public struct WallPlaces: Codable, Hashable, Sendable {
    public var places: [WallPlace]
    public var height: Double

    public init(
      places: [WallPlace],
      height: Double
    ) {
      self.places = places
      self.height = height
    }
  }

  public struct WorkStatus: Codable, Hashable, Sendable {
    public var phase: Phase
    public var elapsedMs: Double?

    public init(
      phase: Phase,
      elapsedMs: Double? = nil
    ) {
      self.phase = phase
      self.elapsedMs = elapsedMs
    }
  }

  public struct WorkingWordsSaid: Codable, Hashable, Sendable {
    public var doing: Doing
    public var duration: String?
    public var tool: String

    public init(
      doing: Doing,
      duration: String? = nil,
      tool: String
    ) {
      self.doing = doing
      self.duration = duration
      self.tool = tool
    }
  }
}

extension Client {
  @MainActor @Observable public final class ChatState {
    public internal(set) var iface: Wire.ProfileInterface? = nil
    /// The transcript, as far back as the chat has loaded it.
    public internal(set) var blocks: [Wire.TranscriptBlock] = []
    /// The blocks before `blocks`: `none` when `blocks` starts the conversation, `more` while the host
    /// holds older ones (`loadEarlier`), `loading` while a page of them is on its way, `failed` when
    /// that page did not load (`loadEarlier` asks for it again).
    public internal(set) var earlier: ChatEarlier = StoreStart.read(#""none""#)
    /// The reply as it streams, or the reply that waits on a gate.
    public internal(set) var streamBlocks: [Wire.TranscriptBlock] = []
    public internal(set) var chatStarted: Bool = false
    public internal(set) var pendingFiles: [ClientFile] = []
    public internal(set) var pendingVoice: [ClientFile] = []
    /// Steered, queued, and stashed messages.
    public internal(set) var pendingMessages: [ComposerPendingMessage] = []
    /// Messages sent that the host does not have yet, in the order they were sent: sending, or Not sent.
    public internal(set) var outgoing: [OutgoingMessage] = []
    public internal(set) var issues: [AttachmentValidationIssue] = []
    /// The failure the composer shows.
    public internal(set) var failure: ClientFailure? = nil
    /// The answer on its way to a gate, shown on it until the answer settles or fails.
    public internal(set) var answering: AnsweringGate? = nil
    public internal(set) var phase: ComposerRunPhase = StoreStart.read(#""idle""#)
    /// The gate that waits for the person: a confirmation, a permission or a sign-in; `nil` when
    /// none waits. A page gate, which the page answers, is never one.
    public internal(set) var waitingGate: GatedToolContext? = nil
    /// The card of questions the conversation waits on: the last call that asked the person since
    /// they last wrote (`askedIn`). It shows as soon as it is asked, while the reply goes on. `nil`
    /// while its answers are queued or sending, and once the person has written since.
    public internal(set) var asked: AwaitingToolContext? = nil
    /// The latest message's delivery; `nil` before the first and once its turn failed.
    public internal(set) var delivery: UserStatus? = nil
    public internal(set) var streaming: Bool = false
    /// The model is thinking right now: the latest thing the reply streamed is its thinking. It says
    /// so also for a profile that keeps the thoughts themselves (`streamThoughts: false`).
    public internal(set) var thinking: Bool = false
    /// A reply that runs away from this page (another tab, another channel, or before a reload), as
    /// the host's last read said; `nil` when none does. While one runs the phase is `streaming`:
    /// the page stops and steers it by the conversation, queues behind it, and its prompt shows in
    /// `streamBlocks`.
    public internal(set) var runningElsewhere: RunningReply? = nil
    /// `nil` when the profile declares no options.
    public internal(set) var options: ChatOptionPicks? = nil
    /// When the reply in progress started: one this page runs, its approval waits skipped, or one
    /// that runs elsewhere (`runningElsewhere.since`); `nil` when none runs.
    public internal(set) var workingSince: Double? = nil
    /// The tool calls still running in the background, oldest first, until their results land.
    public internal(set) var backgroundJobs: [RunningTool] = []
    /// The tool calls the reply waits on right now, oldest first; empty when no reply streams.
    public internal(set) var runningTools: [RunningTool] = []
    public internal(set) var draftText: String = ""
    /// The composer's words and refs, while it holds a ref; `draftText` is their plain copy.
    public internal(set) var draftParts: [Wire.UserPart]? = nil
    /// The number the app gave the draft it set last. A draft with an older number is out of date.
    public internal(set) var draftVersion: Int = 0
    /// The transcript as a screen shows it: a row for each message, reply and divider.
    public internal(set) var rows: [ChatRow] = []
    /// Why the chat sends nothing now; `nil` when it can send.
    public internal(set) var held: ChatHeld? = nil
    /// What the composer lets the person pick: a model, its effort, and the profile's options.
    public internal(set) var pickers: ComposerPickers = StoreStart.read(#"{"models":[],"model":null,"efforts":[],"effort":null,"options":[]}"#)
    /// Where the profile's interface stands. `live`: the profile is for calls, so this chat cannot run it.
    public internal(set) var described: ChatDescribed = StoreStart.read(#""loading""#)
    /// Why the host could not describe the profile.
    public internal(set) var describeFailure: ClientFailure? = nil

    nonisolated init() {}

    func apply(_ change: ChatChange) {
      change.iface?.apply(to: &iface)
      change.blocks?.apply(to: &blocks)
      change.earlier?.apply(to: &earlier)
      change.streamBlocks?.apply(to: &streamBlocks)
      change.chatStarted?.apply(to: &chatStarted)
      change.pendingFiles?.apply(to: &pendingFiles)
      change.pendingVoice?.apply(to: &pendingVoice)
      change.pendingMessages?.apply(to: &pendingMessages)
      change.outgoing?.apply(to: &outgoing)
      change.issues?.apply(to: &issues)
      change.failure?.apply(to: &failure)
      change.answering?.apply(to: &answering)
      change.phase?.apply(to: &phase)
      change.waitingGate?.apply(to: &waitingGate)
      change.asked?.apply(to: &asked)
      change.delivery?.apply(to: &delivery)
      change.streaming?.apply(to: &streaming)
      change.thinking?.apply(to: &thinking)
      change.runningElsewhere?.apply(to: &runningElsewhere)
      change.options?.apply(to: &options)
      change.workingSince?.apply(to: &workingSince)
      change.backgroundJobs?.apply(to: &backgroundJobs)
      change.runningTools?.apply(to: &runningTools)
      change.draftText?.apply(to: &draftText)
      change.draftParts?.apply(to: &draftParts)
      change.draftVersion?.apply(to: &draftVersion)
      change.rows?.apply(to: &rows)
      change.held?.apply(to: &held)
      change.pickers?.apply(to: &pickers)
      change.described?.apply(to: &described)
      change.describeFailure?.apply(to: &describeFailure)
    }
  }

  struct ChatChange: StoreChange {
    var iface: FieldChange<Wire.ProfileInterface?>?
    var blocks: ListChange<Wire.TranscriptBlock>?
    var earlier: FieldChange<ChatEarlier>?
    var streamBlocks: ListChange<Wire.TranscriptBlock>?
    var chatStarted: FieldChange<Bool>?
    var pendingFiles: FieldChange<[ClientFile]>?
    var pendingVoice: FieldChange<[ClientFile]>?
    var pendingMessages: ListChange<ComposerPendingMessage>?
    var outgoing: ListChange<OutgoingMessage>?
    var issues: FieldChange<[AttachmentValidationIssue]>?
    var failure: FieldChange<ClientFailure?>?
    var answering: FieldChange<AnsweringGate?>?
    var phase: FieldChange<ComposerRunPhase>?
    var waitingGate: FieldChange<GatedToolContext?>?
    var asked: FieldChange<AwaitingToolContext?>?
    var delivery: FieldChange<UserStatus?>?
    var streaming: FieldChange<Bool>?
    var thinking: FieldChange<Bool>?
    var runningElsewhere: FieldChange<RunningReply?>?
    var options: FieldChange<ChatOptionPicks?>?
    var workingSince: FieldChange<Double?>?
    var backgroundJobs: ListChange<RunningTool>?
    var runningTools: ListChange<RunningTool>?
    var draftText: FieldChange<String>?
    var draftParts: FieldChange<[Wire.UserPart]?>?
    var draftVersion: FieldChange<Int>?
    var rows: ListChange<ChatRow>?
    var held: FieldChange<ChatHeld?>?
    var pickers: FieldChange<ComposerPickers>?
    var described: FieldChange<ChatDescribed>?
    var describeFailure: FieldChange<ClientFailure?>?

    var faults: [any Error] {
      [iface?.fault, blocks?.fault, earlier?.fault, streamBlocks?.fault, chatStarted?.fault, pendingFiles?.fault, pendingVoice?.fault, pendingMessages?.fault, outgoing?.fault, issues?.fault, failure?.fault, answering?.fault, phase?.fault, waitingGate?.fault, asked?.fault, delivery?.fault, streaming?.fault, thinking?.fault, runningElsewhere?.fault, options?.fault, workingSince?.fault, backgroundJobs?.fault, runningTools?.fault, draftText?.fault, draftParts?.fault, draftVersion?.fault, rows?.fault, held?.fault, pickers?.fault, described?.fault, describeFailure?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class LiveCallState {
    public internal(set) var failure: ClientFailure? = nil
    public internal(set) var status: LiveSessionStatus = StoreStart.read(#""disconnected""#)
    /// A call was started; the call view stays from then on.
    public internal(set) var callStarted: Bool = false
    /// When this call first connected; a reconnect keeps it, a new call clears it.
    public internal(set) var connectedAt: Double? = nil
    /// The lines of the calls before this one.
    public internal(set) var pastCalls: [[LiveCaptionTurn]] = []
    /// The user's line for a session the provider ended after warning it would.
    public internal(set) var sessionEnded: String? = nil
    public internal(set) var isMuted: Bool = false
    public internal(set) var isVideoOn: Bool = false
    public internal(set) var sessionActive: Bool = false
    public internal(set) var liveState: LiveState = StoreStart.read(#""ended""#)
    public internal(set) var activeTool: LiveActiveTool? = nil
    /// The step that ended last, while the host's `finishedStepHoldMs` holds it; else `nil`.
    public internal(set) var heldStep: LiveFinishedStep? = nil
    public internal(set) var textDraft: String = ""
    public internal(set) var toolActive: Bool = false
    public internal(set) var videoFacingMode: LiveFacingMode = StoreStart.read(#""user""#)
    public internal(set) var voiceAvailable: Bool = true
    public internal(set) var videoAvailable: Bool = true
    public internal(set) var textAvailable: Bool = false
    public internal(set) var snapshotAvailable: Bool = false
    /// The call is over, or never connected, and can be started again.
    public internal(set) var canRestart: Bool = false
    public internal(set) var gatePrompt: LiveToolGatePrompt? = nil
    /// The lines of this call.
    public internal(set) var captionTurns: [LiveCaptionTurn] = []
    /// What this call says now, beside its lines.
    public internal(set) var caption: LiveCallCaption = StoreStart.read(#"{"interimUser":"","interimAgent":"","working":false,"lastFinished":null,"openLines":{"user":{"kind":"unnamed"},"agent":{"kind":"unnamed"}}}"#)
    /// The number the app gave the draft it set last.
    public internal(set) var draftVersion: Int = 0
    /// The lines of this call and those before it, as a transcript shows them.
    public internal(set) var rows: [ChatRow] = []
    /// The trace records of every session this call opened.
    public internal(set) var traces: [Wire.TraceRecord] = []

    nonisolated init() {}

    func apply(_ change: LiveCallChange) {
      change.failure?.apply(to: &failure)
      change.status?.apply(to: &status)
      change.callStarted?.apply(to: &callStarted)
      change.connectedAt?.apply(to: &connectedAt)
      change.pastCalls?.apply(to: &pastCalls)
      change.sessionEnded?.apply(to: &sessionEnded)
      change.isMuted?.apply(to: &isMuted)
      change.isVideoOn?.apply(to: &isVideoOn)
      change.sessionActive?.apply(to: &sessionActive)
      change.liveState?.apply(to: &liveState)
      change.activeTool?.apply(to: &activeTool)
      change.heldStep?.apply(to: &heldStep)
      change.textDraft?.apply(to: &textDraft)
      change.toolActive?.apply(to: &toolActive)
      change.videoFacingMode?.apply(to: &videoFacingMode)
      change.voiceAvailable?.apply(to: &voiceAvailable)
      change.videoAvailable?.apply(to: &videoAvailable)
      change.textAvailable?.apply(to: &textAvailable)
      change.snapshotAvailable?.apply(to: &snapshotAvailable)
      change.canRestart?.apply(to: &canRestart)
      change.gatePrompt?.apply(to: &gatePrompt)
      change.captionTurns?.apply(to: &captionTurns)
      change.caption?.apply(to: &caption)
      change.draftVersion?.apply(to: &draftVersion)
      change.rows?.apply(to: &rows)
      change.traces?.apply(to: &traces)
    }
  }

  struct LiveCallChange: StoreChange {
    var failure: FieldChange<ClientFailure?>?
    var status: FieldChange<LiveSessionStatus>?
    var callStarted: FieldChange<Bool>?
    var connectedAt: FieldChange<Double?>?
    var pastCalls: ListChange<[LiveCaptionTurn]>?
    var sessionEnded: FieldChange<String?>?
    var isMuted: FieldChange<Bool>?
    var isVideoOn: FieldChange<Bool>?
    var sessionActive: FieldChange<Bool>?
    var liveState: FieldChange<LiveState>?
    var activeTool: FieldChange<LiveActiveTool?>?
    var heldStep: FieldChange<LiveFinishedStep?>?
    var textDraft: FieldChange<String>?
    var toolActive: FieldChange<Bool>?
    var videoFacingMode: FieldChange<LiveFacingMode>?
    var voiceAvailable: FieldChange<Bool>?
    var videoAvailable: FieldChange<Bool>?
    var textAvailable: FieldChange<Bool>?
    var snapshotAvailable: FieldChange<Bool>?
    var canRestart: FieldChange<Bool>?
    var gatePrompt: FieldChange<LiveToolGatePrompt?>?
    var captionTurns: ListChange<LiveCaptionTurn>?
    var caption: FieldChange<LiveCallCaption>?
    var draftVersion: FieldChange<Int>?
    var rows: ListChange<ChatRow>?
    var traces: ListChange<Wire.TraceRecord>?

    var faults: [any Error] {
      [failure?.fault, status?.fault, callStarted?.fault, connectedAt?.fault, pastCalls?.fault, sessionEnded?.fault, isMuted?.fault, isVideoOn?.fault, sessionActive?.fault, liveState?.fault, activeTool?.fault, heldStep?.fault, textDraft?.fault, toolActive?.fault, videoFacingMode?.fault, voiceAvailable?.fault, videoAvailable?.fault, textAvailable?.fault, snapshotAvailable?.fault, canRestart?.fault, gatePrompt?.fault, captionTurns?.fault, caption?.fault, draftVersion?.fault, rows?.fault, traces?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class DecisionState {
    /// The profile as the page sees it; null until the host describes it.
    public internal(set) var iface: DecisionInterface? = nil
    /// Why the host could not describe the profile.
    public internal(set) var describeFailure: ClientFailure? = nil
    public internal(set) var status: DecisionStatus = StoreStart.read(#""idle""#)
    public internal(set) var result: DecisionReplyResult? = nil
    /// How long the last call took, round trip, in milliseconds.
    public internal(set) var elapsedMs: Double? = nil
    /// When the call now running began, as `Date.now()`; null while none runs.
    public internal(set) var startedAt: Double? = nil
    public internal(set) var failure: ClientFailure? = nil

    nonisolated init() {}

    func apply(_ change: DecisionChange) {
      change.iface?.apply(to: &iface)
      change.describeFailure?.apply(to: &describeFailure)
      change.status?.apply(to: &status)
      change.result?.apply(to: &result)
      change.elapsedMs?.apply(to: &elapsedMs)
      change.startedAt?.apply(to: &startedAt)
      change.failure?.apply(to: &failure)
    }
  }

  struct DecisionChange: StoreChange {
    var iface: FieldChange<DecisionInterface?>?
    var describeFailure: FieldChange<ClientFailure?>?
    var status: FieldChange<DecisionStatus>?
    var result: FieldChange<DecisionReplyResult?>?
    var elapsedMs: FieldChange<Double?>?
    var startedAt: FieldChange<Double?>?
    var failure: FieldChange<ClientFailure?>?

    var faults: [any Error] {
      [iface?.fault, describeFailure?.fault, status?.fault, result?.fault, elapsedMs?.fault, startedAt?.fault, failure?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class EmbeddingState {
    /// The profile as the page sees it; null until the host describes it.
    public internal(set) var iface: EmbeddingInterface? = nil
    /// Why the host could not describe the profile.
    public internal(set) var describeFailure: ClientFailure? = nil
    public internal(set) var status: EmbeddingStatus = StoreStart.read(#""idle""#)
    public internal(set) var result: EmbeddingResult? = nil
    /// How long the last call took, round trip, in milliseconds.
    public internal(set) var elapsedMs: Double? = nil
    /// When the call now running began, as `Date.now()`; null while none runs.
    public internal(set) var startedAt: Double? = nil
    public internal(set) var failure: ClientFailure? = nil

    nonisolated init() {}

    func apply(_ change: EmbeddingChange) {
      change.iface?.apply(to: &iface)
      change.describeFailure?.apply(to: &describeFailure)
      change.status?.apply(to: &status)
      change.result?.apply(to: &result)
      change.elapsedMs?.apply(to: &elapsedMs)
      change.startedAt?.apply(to: &startedAt)
      change.failure?.apply(to: &failure)
    }
  }

  struct EmbeddingChange: StoreChange {
    var iface: FieldChange<EmbeddingInterface?>?
    var describeFailure: FieldChange<ClientFailure?>?
    var status: FieldChange<EmbeddingStatus>?
    var result: FieldChange<EmbeddingResult?>?
    var elapsedMs: FieldChange<Double?>?
    var startedAt: FieldChange<Double?>?
    var failure: FieldChange<ClientFailure?>?

    var faults: [any Error] {
      [iface?.fault, describeFailure?.fault, status?.fault, result?.fault, elapsedMs?.fault, startedAt?.fault, failure?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class EmbeddingIndexState {
    public internal(set) var status: EmbeddingIndexStatus = StoreStart.read(#""idle""#)
    public internal(set) var result: EmbeddingIndex? = nil
    /// How long the last call took, round trip, in milliseconds.
    public internal(set) var elapsedMs: Double? = nil
    /// When the call now running began, as `Date.now()`; null while none runs.
    public internal(set) var startedAt: Double? = nil
    public internal(set) var failure: ClientFailure? = nil
    /// `nil` while nothing is indexed.
    public internal(set) var progress: IndexProgress? = nil

    nonisolated init() {}

    func apply(_ change: EmbeddingIndexChange) {
      change.status?.apply(to: &status)
      change.result?.apply(to: &result)
      change.elapsedMs?.apply(to: &elapsedMs)
      change.startedAt?.apply(to: &startedAt)
      change.failure?.apply(to: &failure)
      change.progress?.apply(to: &progress)
    }
  }

  struct EmbeddingIndexChange: StoreChange {
    var status: FieldChange<EmbeddingIndexStatus>?
    var result: FieldChange<EmbeddingIndex?>?
    var elapsedMs: FieldChange<Double?>?
    var startedAt: FieldChange<Double?>?
    var failure: FieldChange<ClientFailure?>?
    var progress: FieldChange<IndexProgress?>?

    var faults: [any Error] {
      [status?.fault, result?.fault, elapsedMs?.fault, startedAt?.fault, failure?.fault, progress?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class HostState {
    /// The profile as the page sees it; null until the host describes it.
    public internal(set) var iface: HostInterface? = nil
    /// Why the host could not describe the profile.
    public internal(set) var describeFailure: ClientFailure? = nil
    /// This page's calls, newest first.
    public internal(set) var calls: [TheoremHostCall] = []

    nonisolated init() {}

    func apply(_ change: HostChange) {
      change.iface?.apply(to: &iface)
      change.describeFailure?.apply(to: &describeFailure)
      change.calls?.apply(to: &calls)
    }
  }

  struct HostChange: StoreChange {
    var iface: FieldChange<HostInterface?>?
    var describeFailure: FieldChange<ClientFailure?>?
    var calls: ListChange<TheoremHostCall>?

    var faults: [any Error] {
      [iface?.fault, describeFailure?.fault, calls?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class InterfaceState {
    public internal(set) var status: InterfaceStatus = StoreStart.read(#""loading""#)
    public internal(set) var iface: Wire.ProfileInterface? = nil
    public internal(set) var failure: ClientFailure? = nil

    nonisolated init() {}

    func apply(_ change: InterfaceChange) {
      change.status?.apply(to: &status)
      change.iface?.apply(to: &iface)
      change.failure?.apply(to: &failure)
    }
  }

  struct InterfaceChange: StoreChange {
    var status: FieldChange<InterfaceStatus>?
    var iface: FieldChange<Wire.ProfileInterface?>?
    var failure: FieldChange<ClientFailure?>?

    var faults: [any Error] {
      [status?.fault, iface?.fault, failure?.fault].compactMap { $0 }
    }
  }

  @MainActor @Observable public final class CaptureState {
    public internal(set) var view: AnotherDeviceCaptureView? = nil

    nonisolated init() {}

    func apply(_ change: CaptureChange) {
      change.view?.apply(to: &view)
    }
  }

  struct CaptureChange: StoreChange {
    var view: FieldChange<AnotherDeviceCaptureView?>?

    var faults: [any Error] {
      [view?.fault].compactMap { $0 }
    }
  }
}

extension Client {
  /// Two calls' usage as one: token counts and costs added, estimated when either was.
  @MainActor public static func addUsage(_ a: EmbeddingUsage? = nil, b: EmbeddingUsage? = nil) throws -> EmbeddingUsage? {
    try Helpers.call("addUsage", .optional(a), .optional(b))
  }

  /// The file types the other device may send: the profile's photos and videos, nothing else.
  @MainActor public static func anotherDeviceAccept(_ accept: [String]) throws -> [String] {
    try Helpers.call("anotherDeviceAccept", .value(accept))
  }

  /// The dialog's words for where the session stands: a line, and a quieter one under it. `now` is
  /// the time the minutes left are counted from.
  @MainActor public static func anotherDeviceStatusWords(_ view: AnotherDeviceCaptureView, now: Double) throws -> AnotherDeviceStatusWords {
    try Helpers.call("anotherDeviceStatusWords", .filled("words"), .value(view), .value(now))
  }

  /// The answers a message carries, and its files, when the message is nothing but a card's answers
  /// and the photos and videos they name.
  @MainActor public static func answersOf(_ blocks: [Wire.TranscriptBlock]) throws -> AnswersOf? {
    try Helpers.call("answersOf", .value(blocks))
  }

  /// Fold streaming ASR deltas into turn-by-turn caption lines.
  /// In a named line, final chunks append to the line's last turn when it is speech of the same
  /// side, wherever it stands. Without one, they append to the last turn when it is the same side;
  /// a side switch starts a new turn. A typed send (`forceNew`) always starts its own, unnamed.
  /// A chunk can end inside a word and carries its own spaces, so chunks join as they came, and a
  /// final chunk takes the place of the interim words, as in the line the session keeps.
  @MainActor public static func applyLiveTranscript(_ state: LiveCaptionState, text: String, isUser: Bool, interim: Bool? = nil, options: ApplyLiveTranscriptOptions? = nil) throws -> LiveCaptionState {
    try Helpers.call("applyLiveTranscript", .value(state), .value(text), .value(isUser), .optional(interim), .optional(options))
  }

  /// Fold a live turn event into the captions. A `line` event opens its side's line under its id. A
  /// thought, a tool call, or a citation joins the agent's open line's work, else starts it; a tool
  /// call's later events go to the work that made the call, and what it made for the person to the
  /// work of the call that first drew it. `done` ends the reply. A step that ends
  /// becomes `lastFinished`.
  @MainActor public static func applyLiveTurnEvent(_ state: LiveCaptionState, event: Wire.ChatLine) throws -> LiveCaptionState {
    try Helpers.call("applyLiveTurnEvent", .value(state), .value(event))
  }

  /// "@concierge wants to check the weather": the tool's `labels.request`, else its name in words.
  @MainActor public static func approvalHeading(_ gate: Wire.ToolGate, toolName: String, agent: String? = nil) throws -> String {
    try Helpers.call("approvalHeading", .filled("words"), .value(gate), .value(toolName), .optional(agent))
  }

  /// What an approval card shows that the tool would run with: what it prepared, else its input.
  @MainActor public static func approvalInput(_ gate: Wire.ToolGate, input: JSONValue? = nil) throws -> String {
    try Helpers.call("approvalInput", .value(gate), .optional(input))
  }

  /// One answer in words, as the model reads it. A Swift app sends a split of points with no order,
  /// so its parts come in the order of the question's options.
  @MainActor public static func askAnswerText(_ question: AskQuestion, answer: AskAnswer, labels: Labels? = nil) throws -> String {
    try Helpers.call("askAnswerText", .value(question), .value(answer), .optional(labels))
  }

  /// The answers with their questions, in the card's order. A question with no answer is left out.
  @MainActor public static func askAnswered(_ card: AskCard, answers: [AskAnswer]) throws -> [AskAnsweredQuestion] {
    try Helpers.call("askAnswered", .value(card), .value(answers))
  }

  /// The row of a call that asked the person. While its card waits (`isWaiting`) it says what it asks
  /// about, from the card's title, and waits as a gate does; after, what it asked about.
  @MainActor public static func askCallRow(_ asked: AskCallRowAsked, options: ToolCallRowOptions) throws -> ToolCallRow {
    try Helpers.call("askCallRow", .filled("words"), .value(asked), .value(options))
  }

  /// The first question with an issue, and each that has one marked; `nil` when no question has.
  @MainActor public static func askCardIssues(_ asked: AskAsked, draft: AskDraft, issues: [AskIssue]) throws -> AskCardStand? {
    try Helpers.call("askCardIssues", .value(asked), .value(draft), .value(issues))
  }

  /// The main button: goes on, leaves the question to the agent, or sends the card.
  @MainActor public static func askCardPress(_ asked: AskAsked, draft: AskDraft, invalid: [String]) throws -> AskCardPress {
    try Helpers.call("askCardPress", .value(asked), .value(draft), .value(invalid))
  }

  /// A day with no clock, such as `2026-03-14`, as people read one.
  @MainActor public static func askDayText(_ day: String) throws -> String {
    try Helpers.call("askDayText", .filled("locale"), .value(day))
  }

  /// The days a person picked, in words: one, or the first to the last. `said` is how each reads.
  @MainActor public static func askDaysText(_ days: Wire.DateValue, said: Wire.DateValue) throws -> String {
    try Helpers.call("askDaysText", .filled("words"), .value(days), .value(said))
  }

  /// What the main button does on the question on screen: with no answer yet, leave it to the model
  /// where the card allows; once it has one that fits, go on, or send from the last question.
  @MainActor public static func askDraftAction(_ asked: AskAsked, draft: AskDraft) throws -> AskDraftAction {
    try Helpers.call("askDraftAction", .value(asked), .value(draft))
  }

  /// `draft` with `answer` given, in place of any answer its question had.
  @MainActor public static func askDraftAnswer(_ draft: AskDraft, answer: AskAnswer) throws -> AskDraft {
    try Helpers.call("askDraftAnswer", .value(draft), .value(answer))
  }

  /// `draft` with no answer to `questionId`.
  @MainActor public static func askDraftClear(_ draft: AskDraft, questionId: String) throws -> AskDraft {
    try Helpers.call("askDraftClear", .value(draft), .value(questionId))
  }

  /// Leaves the question on screen to the model, and goes on to the next.
  @MainActor public static func askDraftDecide(_ asked: AskAsked, draft: AskDraft) throws -> AskDraft {
    try Helpers.call("askDraftDecide", .value(asked), .value(draft))
  }

  /// `draft` on the question at `step`, held to the card.
  @MainActor public static func askDraftGo(_ asked: AskAsked, draft: AskDraft, step: Double) throws -> AskDraft {
    try Helpers.call("askDraftGo", .value(asked), .value(draft), .value(step))
  }

  /// What stands between the draft and a response `asked` takes (`askResponseIssues`). With
  /// `questionId`, only that question's issues: empty once its answer fits.
  @MainActor public static func askDraftIssues(_ asked: AskAsked, draft: AskDraft, questionId: String? = nil) throws -> [AskIssue] {
    try Helpers.call("askDraftIssues", .value(asked), .value(draft), .optional(questionId))
  }

  /// The question on screen.
  @MainActor public static func askDraftQuestion(_ asked: AskAsked, draft: AskDraft) throws -> AskQuestion {
    try Helpers.call("askDraftQuestion", .value(asked), .value(draft))
  }

  /// The draft as the card sends it to `asked`: each answer given, in the card's order, and the files
  /// its uploads name, renumbered by their place among those files.
  @MainActor public static func askDraftSend(_ asked: AskAsked, draft: AskDraft) throws -> AskSend {
    try Helpers.call("askDraftSend", .value(asked), .value(draft))
  }

  /// A card with no answers, on its first question.
  @MainActor public static func askDraftStart() throws -> AskDraft {
    try Helpers.call("askDraftStart")
  }

  /// `draft` with `files` picked for `question`, in `slotId` when its question has slots: kept with
  /// the draft's files and named by the question's answer, which holds at most the question's `max`.
  @MainActor public static func askDraftUpload(_ draft: AskDraft, question: AskDraftUploadQuestion, files: [ClientFile], slotId: String? = nil) throws -> AskDraft {
    try Helpers.call("askDraftUpload", .value(draft), .value(question), .value(files), .optional(slotId))
  }

  /// The marks after a press on option `id`'s `to`: a second press on the same one takes it away.
  @MainActor public static func askMarkPress(_ marked: Wire.ConstraintListValue, id: String, to: AskMarkPressTo) throws -> Wire.ConstraintListValue {
    try Helpers.call("askMarkPress", .value(marked), .value(id), .value(to))
  }

  /// Where a number question starts: what it suggests, else 0 where that fits, else its lowest.
  @MainActor public static func askNumberStart(min: Double, max: Double, step: Double, placeholder: Double? = nil) throws -> Double {
    try Helpers.call("askNumberStart", .fields(["min": .value(min), "max": .value(max), "step": .value(step), "placeholder": .optional(placeholder)]))
  }

  /// The person's own words in `answer` ("Something else"): all of it, or what they added to a pick.
  @MainActor public static func askOwnWords(_ answer: AskAnswer? = nil) throws -> String {
    try Helpers.call("askOwnWords", .optional(answer))
  }

  /// The main button's words. A card can name its own for sending.
  @MainActor public static func askPrimaryLabel(_ action: AskDraftAction, submitLabel: String? = nil) throws -> String {
    try Helpers.call("askPrimaryLabel", .value(action), .optional(submitLabel), .filled("words"))
  }

  /// The ranking with `id` moved to place `to`, counted from 0 without it, or let go for `nil`.
  @MainActor public static func askRankMove(_ ranked: [String], id: String, to: Double?) throws -> [String] {
    try Helpers.call("askRankMove", .value(ranked), .value(id), .value(to))
  }

  /// The picks after a press on option `id`. One choice takes the last's place. Where the question
  /// takes several, the press adds the option or lets it go, and the picks keep the card's order.
  @MainActor public static func askSelectPress(_ question: AskSelectPressQuestion, picked: [String], id: String) throws -> [String] {
    try Helpers.call("askSelectPress", .value(question), .value(picked), .value(id))
  }

  /// How an allocation stands with `given` placed so far.
  @MainActor public static func askShares(_ question: AllocationQuestion, given: [String: Double]) throws -> AskShares {
    try Helpers.call("askShares", .value(question), .value(given))
  }

  /// The allocation with option `id` at `amount`: every option has its number, 0 where none is placed.
  @MainActor public static func askSharesWith(_ question: AllocationQuestion, given: [String: Double], id: String, amount: Double) throws -> [String: Double] {
    try Helpers.call("askSharesWith", .value(question), .value(given), .value(id), .value(amount))
  }

  /// What the card sends to skip `asked`: no answers, and no files.
  @MainActor public static func askSkipped(_ asked: AskAsked) throws -> AskSend {
    try Helpers.call("askSkipped", .value(asked))
  }

  /// One step on from `value`, up or down. It is off when the step would leave `min` to `max`: a step
  /// cut short would not be one.
  @MainActor public static func askStep(value: Double, step: Double, min: Double, max: Double, isMore: Bool) throws -> AskStep {
    try Helpers.call("askStep", .fields(["value": .value(value), "step": .value(step), "min": .value(min), "max": .value(max), "isMore": .value(isMore)]))
  }

  /// True when a question of `kind` takes words of the user's own ("Something else").
  @MainActor public static func askTakesSomethingElse(_ kind: AskTakesSomethingElseKind) throws -> Bool {
    try Helpers.call("askTakesSomethingElse", .value(kind))
  }

  /// Whether an upload takes a file of `mimeType`: a photo or a video.
  @MainActor public static func askUploadTakes(_ mimeType: String) throws -> Bool {
    try Helpers.call("askUploadTakes", .value(mimeType))
  }

  /// `answer` to `question` with the person's own `text`: added to their pick, or the whole answer
  /// when they picked nothing. Blank `text` takes their words away; `nil` is no answer left.
  @MainActor public static func askWithOwnWords(_ question: AskQuestion, answer: AskAnswer? = nil, text: String) throws -> AskAnswer? {
    try Helpers.call("askWithOwnWords", .value(question), .optional(answer), .value(text))
  }

  /// The cards the transcript asked: the person's answers the host has first, those the running reply
  /// took among them, then those on their way that it does not have yet, sent or waiting to steer the
  /// reply.
  /// invariant: A card is answered once, so a call has at most one such message.
  @MainActor public static func askedCards(_ args: AskedCardsArgs) throws -> AskedCards {
    try Helpers.call("askedCards", .value(args))
  }

  /// Checks a label table before it renders: every `@theorem.*` key must exist
  /// and its message must format with that key's values only; with `strict`
  /// (the `labels` prop), every other key must be an `@astryx.*` line whose
  /// message parses. A host's own Astryx overrides are checked for `@theorem.*`
  /// keys only, since the rest may be the host app's own strings. Throws, naming
  /// the locale and key, so a typo fails at mount instead of showing a raw key or
  /// crashing mid-render.
  @MainActor public static func assertLabelOverrides(_ labels: [String: [String: String]], strict: Bool) throws {
    try Helpers.call("assertLabelOverrides", .value(labels), .value(strict))
  }

  /// A reply's text to copy; a failure is the message's status, not part of the reply.
  @MainActor public static func assistantTurnCopyText(_ blocks: [Wire.TranscriptBlock]) throws -> String {
    try Helpers.call("assistantTurnCopyText", .value(blocks))
  }

  /// The user-facing text for an attachment issue.
  @MainActor public static func attachmentIssueText(_ issue: AttachmentValidationIssue, labels: Labels? = nil) throws -> String {
    try Helpers.call("attachmentIssueText", .value(issue), .optional(labels))
  }

  /// Which of a time axis's `count` times it names, by place: at most four, evenly spread.
  @MainActor public static func axisPlaces(_ count: Double) throws -> [Double] {
    try Helpers.call("axisPlaces", .value(count))
  }

  /// The calls still running in the background, oldest first: each tool call whose last phase is
  /// `background`, until its end block or a late-results message carries its result.
  @MainActor public static func backgroundJobs(_ blocks: [Wire.TranscriptBlock]) throws -> [RunningTool] {
    try Helpers.call("backgroundJobs", .value(blocks))
  }

  /// A new row shaped like `like`: its fields kept, its values emptied.
  @MainActor public static func blankLike(_ like: JSONValue? = nil) throws -> JSONValue {
    try Helpers.call("blankLike", .optional(like))
  }

  /// A new row for a list of objects: its required fields, each at its sample.
  @MainActor public static func blankRow(_ item: JSONValue) throws -> JSONObject {
    try Helpers.call("blankRow", .value(item))
  }

  /// The box in an image's pixels, and an outline that stays visible at any size.
  @MainActor public static func boxRect(_ box: DecisionBox, width: Double, height: Double) throws -> BoxRect {
    try Helpers.call("boxRect", .value(box), .value(width), .value(height))
  }

  /// The image a box answer is drawn on: the one its question gives, by reference or by the state
  /// field that holds it, else the decision's only image. Otherwise the page cannot tell, so none.
  @MainActor public static func boxSource(_ images: [String: DecisionAsset], state: JSONValue, image: String? = nil) throws -> DecisionAsset? {
    try Helpers.call("boxSource", .value(images), .value(state), .optional(image))
  }

  /// A shape's body as a field of its own, labelled as the shape.
  @MainActor public static func branchField(_ branch: SchemaBranch) throws -> SchemaField {
    try Helpers.call("branchField", .value(branch), .filled("keyName"))
  }

  /// A value in `branch`, its body at its sample.
  @MainActor public static func branchSample(_ branch: SchemaBranch) throws -> JSONObject {
    try Helpers.call("branchSample", .value(branch))
  }

  /// The part of `value` a shape's body edits.
  @MainActor public static func branchValue(_ branch: SchemaBranch, value: JSONValue) throws -> JSONValue {
    try Helpers.call("branchValue", .value(branch), .value(value))
  }

  @MainActor public static func buildInvokeRequest(_ iface: Wire.ProfileInterface, session: JSONValue, args: BuildInvokeRequestArgs, scope: RunScope? = nil) throws -> TheoremInvokeRequest {
    try Helpers.call("buildInvokeRequest", .value(iface), .value(session), .value(args), .optional(scope))
  }

  @MainActor public static func buildTurnRequest(_ iface: Wire.ProfileInterface, session: JSONValue, input: TheoremTurnInput, options: BuildTurnRequestOptions? = nil) throws -> TheoremTurnRequest {
    try Helpers.call("buildTurnRequest", .value(iface), .value(session), .value(input), .optional(options))
  }

  /// A size in bytes as the reader's locale writes it: bytes under a kilobyte, else kilobytes.
  @MainActor public static func bytesText(_ bytes: Double) throws -> String {
    try Helpers.call("bytesText", .filled("locale"), .value(bytes))
  }

  /// Whether a new voice note fits under maxFiles.
  /// Recording clears any prior staged voice first, so only `fileCount` matters.
  @MainActor public static func canStageVoice(fileCount: Double, maxFiles: Int? = nil) throws -> Bool {
    try Helpers.call("canStageVoice", .fields(["fileCount": .value(fileCount), "maxFiles": .optional(maxFiles)]))
  }

  /// The dialog's buttons for where the session stands, in order. The second of two is the main one.
  @MainActor public static func captureButtons(_ view: AnotherDeviceCaptureView) throws -> [CaptureButton] {
    try Helpers.call("captureButtons", .filled("words"), .value(view))
  }

  /// The request's JSON as the inputs it sends, held to the profile's rules.
  @MainActor public static func checkEmbeddingInputs(_ text: String, rules: EmbeddingRules) throws -> EmbeddingInputCheck {
    try Helpers.call("checkEmbeddingInputs", .value(text), .value(rules))
  }

  /// The inputs, held to the profile's rules and its model's limits as the kernel holds them in one request.
  @MainActor public static func checkInputs(_ inputs: [EmbeddingInput], rules: EmbeddingRules) throws -> EmbeddingInputCheck {
    try Helpers.call("checkInputs", .value(inputs), .value(rules))
  }

  /// Which check it was, how long it took, and the tool whose text it read.
  @MainActor public static func checkLine(_ check: CheckLineCheck) throws -> String {
    try Helpers.call("checkLine", .filled("words"), .value(check))
  }

  /// What a check did, in the trace's words for it, else the action's own name.
  @MainActor public static func checkMarkLabel(_ mark: TraceCheckMark, actionLabel: String) throws -> String {
    try Helpers.call("checkMarkLabel", .filled("words"), .value(mark), .value(actionLabel))
  }

  /// A choice's options, the likeliest first. Options that are as likely keep the question's order,
  /// and those the question does not name come after them, by name.
  @MainActor public static func choiceShares(_ probabilities: [String: Double], labels: [String]) throws -> [ChoiceShare] {
    try Helpers.call("choiceShares", .value(probabilities), .value(labels))
  }

  /// The shape `value` is in, if it is in one.
  @MainActor public static func chosenBranch(_ branches: [SchemaBranch], value: JSONValue) throws -> SchemaBranch? {
    try Helpers.call("chosenBranch", .value(branches), .value(value))
  }

  /// A citation's sources, in the order they were cited.
  @MainActor public static func citationsFromBlock(_ block: CitationBlock) throws -> [SourceCitation] {
    try Helpers.call("citationsFromBlock", .value(block))
  }

  /// Word a caught value for the user with the profile's `labels` (the interface's
  /// `labels`). A host-reported failure keeps the host's wording.
  @MainActor public static func clientFailure(_ err: JSONValue, labels: Labels? = nil) throws -> ClientFailure {
    try Helpers.call("clientFailure", .value(err), .optional(labels))
  }

  /// How many columns at least `minWidth` wide fit across `width`, `gap` apart. Never fewer than one.
  @MainActor public static func columnCount(_ width: Double, minWidth: Double, gap: Double) throws -> Double {
    try Helpers.call("columnCount", .value(width), .value(minWidth), .value(gap))
  }

  /// Split an assistant turn into Seance-style trace + final body.
  @MainActor public static func composeAssistantTurn(_ blocks: [Wire.TranscriptBlock], options: ComposeAssistantTurnOptions? = nil) throws -> ComposedAssistantTurn {
    try Helpers.call("composeAssistantTurn", .value(blocks), .optional(options))
  }

  /// The composer's primary button and send menu for the current draft and run phase.
  @MainActor public static func composerActionState(iface: Wire.ProfileInterface, phase: ComposerRunPhase, draftText: String, pendingFiles: [ClientFile], pendingVoice: [ClientFile], recording: Bool, held: Bool? = nil) throws -> ComposerActionState {
    try Helpers.call("composerActionState", .fields(["iface": .value(iface), "phase": .value(phase), "draftText": .value(draftText), "pendingFiles": .value(pendingFiles), "pendingVoice": .value(pendingVoice), "recording": .value(recording), "held": .optional(held)]))
  }

  /// Map an encoded pending draft back into live composer file fields.
  @MainActor public static func composerFieldsFromDraft(_ draft: UserTurnDraft) throws -> ComposerDraftFields {
    try Helpers.call("composerFieldsFromDraft", .value(draft))
  }

  /// Whether the composer holds something to send: text that isn't blank, a file, or a voice note.
  @MainActor public static func composerHasPayload(_ draftText: String, pendingFiles: [ClientFile], pendingVoice: [ClientFile]) throws -> Bool {
    try Helpers.call("composerHasPayload", .value(draftText), .value(pendingFiles), .value(pendingVoice))
  }

  /// What the composer calls a picker, or says of voice input that failed.
  @MainActor public static func composerLabel(_ key: ComposerLabel, labels: Labels? = nil) throws -> String {
    try Helpers.call("composerLabel", .value(key), .optional(labels))
  }

  /// What stands where send stands. In a row, stop is on the working pill, so the button only sends,
  /// and a draft opens the send menu while a reply runs or a step waits.
  @MainActor public static func composerMainButton(layout: ComposerMainButtonLayout, phase: ComposerRunPhase, primary: ComposerPrimaryAction, menuActions: [ComposerMenuAction], primaryDisabled: Bool, hasPayload: Bool, hasEmptyAction: Bool) throws -> ComposerMainButton {
    try Helpers.call("composerMainButton", .fields(["layout": .value(layout), "phase": .value(phase), "primary": .value(primary), "menuActions": .value(menuActions), "primaryDisabled": .value(primaryDisabled), "hasPayload": .value(hasPayload), "hasEmptyAction": .value(hasEmptyAction)]))
  }

  /// Which ways the message with this id can move: a move stays among the messages of its kind, so a
  /// message can go up only past one of its kind before it, and down only past one after it.
  @MainActor public static func composerPendingMoves(_ messages: [ComposerPendingMessage], id: String) throws -> ComposerPendingMoves {
    try Helpers.call("composerPendingMoves", .value(messages), .value(id))
  }

  /// Short preview for pending bars (text, else attachment hint).
  @MainActor public static func composerPendingPreview(_ message: ComposerPendingMessage) throws -> String {
    try Helpers.call("composerPendingPreview", .value(message))
  }

  /// What a press on the main button does. `held` is a press on a message the chat's hold keeps back:
  /// nothing sends, and the hold says again why.
  @MainActor public static func composerPress(primary: ComposerPrimaryAction, primaryDisabled: Bool, hasPayload: Bool, isHeld: Bool, isRecording: Bool) throws -> ComposerPress {
    try Helpers.call("composerPress", .fields(["primary": .value(primary), "primaryDisabled": .value(primaryDisabled), "hasPayload": .value(hasPayload), "isHeld": .value(isHeld), "isRecording": .value(isRecording)]))
  }

  /// The one thing to say. What stops every message comes first: a failure, then a hold, which says
  /// why nothing can send. The app's notice comes before what one send refused.
  @MainActor public static func composerSaid(_ args: ComposerSaidArgs, labels: Labels? = nil) throws -> ComposerSaid {
    try Helpers.call("composerSaid", .value(args), .optional(labels))
  }

  /// The send-menu action a keydown asks for: ⌘↵ steers, ⌘⇧↵ sends now, ⌘⇧S stashes (Ctrl
  /// elsewhere). `nil` for any other key, plain Enter included: the field sends or queues that.
  @MainActor public static func composerShortcut(code: String, key: String, metaKey: Bool, ctrlKey: Bool, shiftKey: Bool, altKey: Bool) throws -> ComposerShortcut? {
    try Helpers.call("composerShortcut", .fields(["code": .value(code), "key": .value(key), "metaKey": .value(metaKey), "ctrlKey": .value(ctrlKey), "shiftKey": .value(shiftKey), "altKey": .value(altKey)]))
  }

  /// Whether the host's empty-state action stands in for the send button: only while the composer
  /// holds nothing to send, and never in place of stop or the send menu.
  @MainActor public static func composerShowsEmptyAction(hasPayload: Bool, primary: ComposerPrimaryAction, opensMenu: Bool) throws -> Bool {
    try Helpers.call("composerShowsEmptyAction", .fields(["hasPayload": .value(hasPayload), "primary": .value(primary), "opensMenu": .value(opensMenu)]))
  }

  @MainActor public static func computeInkBarTargets(phases: [Double], timeMs: Double, driver: InkWaveDriver, inputLevel: Double, outputLevel: Double, frozen: Bool? = nil) throws -> [Double] {
    try Helpers.call("computeInkBarTargets", .fields(["phases": .value(phases), "timeMs": .value(timeMs), "driver": .value(driver), "inputLevel": .value(inputLevel), "outputLevel": .value(outputLevel), "frozen": .optional(frozen)]))
  }

  @MainActor public static func continueGatedToolInvocation(toolName: String, gate: ContinueGatedToolInvocationGate, sessionPermissions: [String], resolution: ToolGateResolution) throws -> GatedToolContinue {
    try Helpers.call("continueGatedToolInvocation", .fields(["toolName": .value(toolName), "gate": .value(gate), "sessionPermissions": .value(sessionPermissions), "resolution": .value(resolution)]))
  }

  /// How alike two vectors point, from -1 to 1.
  @MainActor public static func cosineSimilarity(_ a: [Double], b: [Double]) throws -> Double {
    try Helpers.call("cosineSimilarity", .value(a), .value(b))
  }

  /// A folded part's title, with how many it holds.
  @MainActor public static func countedTitle(_ title: String, count: Double? = nil) throws -> String {
    try Helpers.call("countedTitle", .filled("locale"), .value(title), .optional(count))
  }

  /// The part of an image a box takes, as the frame's size and the image's place inside it, in percent.
  @MainActor public static func cropOf(_ box: DecisionBox) throws -> CropOf {
    try Helpers.call("cropOf", .value(box))
  }

  /// The images a decision sends: the host's own and the page's. A page image may not take a name
  /// the host's use, so the questions always read the host's picture.
  @MainActor public static func decisionAssets(_ host: [String: DecisionAsset]? = nil, page: [String: DecisionAsset]? = nil) throws -> [String: DecisionAsset]? {
    try Helpers.call("decisionAssets", .optional(host), .optional(page))
  }

  /// Whether a decision can be asked, from its state and the builder's fields that are still empty.
  @MainActor public static func decisionStanding(_ state: DecisionStateRead, missing: [String], maxBytes: Double? = nil) throws -> DecisionStanding {
    try Helpers.call("decisionStanding", .filled("words"), .filled("locale"), .value(state), .value(missing), .optional(maxBytes))
  }

  /// The language of untagged code, or `nil` when the detector is unsure or the language would not be coloured.
  @MainActor public static func detectedCodeLanguage(_ code: String) throws -> String? {
    try Helpers.call("detectedCodeLanguage", .value(code))
  }

  /// The file types the documents take: the profile's attachments, and text files where it takes text.
  @MainActor public static func documentFileTypes(_ takesText: Bool, attachments: [String]? = nil) throws -> [String] {
    try Helpers.call("documentFileTypes", .value(takesText), .optional(attachments))
  }

  /// Documents that are words, by the file each came from, in the order each file first appears.
  @MainActor public static func documentGroups(_ added: [AddedWords]) throws -> [DocumentGroup] {
    try Helpers.call("documentGroups", .filled("words"), .value(added))
  }

  /// What a list calls a document: its words, else its file's name, else its number.
  @MainActor public static func documentName(_ document: NamedDocument, number: Double) throws -> String {
    try Helpers.call("documentName", .filled("words"), .value(document), .value(number))
  }

  /// Whether the documents can be embedded, and what they lack or how many requests they make.
  @MainActor public static func documentsStanding(_ documents: DocumentsRead) throws -> DocumentsStanding {
    try Helpers.call("documentsStanding", .filled("words"), .value(documents))
  }

  /// The images and state after files are dropped, each file with the image read from it.
  @MainActor public static func droppedImages(_ files: [DroppedImagesFiles], held: DroppedImagesHeld) throws -> DroppedImages {
    try Helpers.call("droppedImages", .value(files), .value(held))
  }

  /// An effort as its menu shows it.
  @MainActor public static func effortChoice(alias: String, level: String) throws -> Wire.Choice {
    try Helpers.call("effortChoice", .fields(["alias": .value(alias), "level": .value(level)]))
  }

  /// The inputs, in order, as the fewest requests the profile and its model
  /// allow: each holds at most `most` inputs and passes {@linkcode checkInputs}.
  /// An input refused on its own goes alone, for the kernel to refuse.
  @MainActor public static func embeddingBatches(_ inputs: [EmbeddingInput], rules: EmbeddingRules, most: Double? = nil) throws -> [[EmbeddingInput]] {
    try Helpers.call("embeddingBatches", .value(inputs), .value(rules), .optional(most))
  }

  @MainActor public static func emptyLiveCaptionState() throws -> LiveCaptionState {
    try Helpers.call("emptyLiveCaptionState")
  }

  public static func encodeComposerDraft(text: String, parts: [Wire.UserPart]? = nil, pendingFiles: [ClientFile]? = nil, pendingVoice: [ClientFile]? = nil) async throws -> UserTurnDraft {
    try await Helpers.later("encodeComposerDraft", .fields(["text": .value(text), "parts": .optional(parts), "pendingFiles": .optional(pendingFiles), "pendingVoice": .optional(pendingVoice)]))
  }

  public static func encodeFiles(_ files: [ClientFile]) async throws -> [Wire.Attachment] {
    try await Helpers.later("encodeFiles", .value(files))
  }

  /// The operation ids of the background calls whose end `blocks` have: their first rows say they started.
  @MainActor public static func endedCalls(_ blocks: [Wire.TranscriptBlock]) throws -> [String] {
    try Helpers.call("endedCalls", .value(blocks))
  }

  /// The operation ids of the calls whose end the transcript has.
  @MainActor public static func endedOperations(_ blocks: [Wire.TranscriptBlock]) throws -> [String] {
    try Helpers.call("endedOperations", .value(blocks))
  }

  /// The trace records a failed decision left; none when its host sent none.
  @MainActor public static func failedTraces(_ err: JSONValue) throws -> [Wire.TraceRecord] {
    try Helpers.call("failedTraces", .value(err))
  }

  /// A column's label and unit: from its `<key>_units` entry, else its key's suffix.
  @MainActor public static func fieldLabel(_ key: String, units: JSONValue? = nil) throws -> FieldLabel {
    try Helpers.call("fieldLabel", .value(key), .optional(units), .filled("keyName"))
  }

  /// A data key as a field's name: `@theorem.data.field`, else `words`.
  @MainActor public static func fieldNameLabel(_ field: String, words: String? = nil) throws -> String {
    try Helpers.call("fieldNameLabel", .filled("words"), .value(field), .optional(words))
  }

  /// A field's label and the unit its value reads with. A unit only reads onto a number: `country_code` stays "Country code".
  @MainActor public static func fieldReading(_ key: String, value: JSONValue, units: JSONValue? = nil) throws -> FieldLabel {
    try Helpers.call("fieldReading", .value(key), .value(value), .optional(units), .filled("keyName"))
  }

  /// Fields as the input they send: plain text alone, else its parts with the text first.
  @MainActor public static func fieldsInput(_ fields: EmbeddingFields) throws -> EmbeddingInput {
    try Helpers.call("fieldsInput", .value(fields))
  }

  @MainActor public static func filesToPending(_ files: [ClientFile]) throws -> [PendingAttachment] {
    try Helpers.call("filesToPending", .value(files))
  }

  /// The tree cut to the spans that meet every filter, each kept under its
  /// ancestors so it reads in place; `matches` counts the spans that met them.
  @MainActor public static func filterTraceTree(_ nodes: [TraceNode], filters: [TraceFilter]) throws -> FilterTraceTree {
    try Helpers.call("filterTraceTree", .value(nodes), .value(filters))
  }

  @MainActor public static func float32Rms(_ samples: [Double]) throws -> Double {
    try Helpers.call("float32Rms", .value(samples))
  }

  @MainActor public static func float32RmsToLevel(_ samples: [Double]) throws -> Double {
    try Helpers.call("float32RmsToLevel", .value(samples))
  }

  @MainActor public static func foldAssistantTurn(_ iface: Wire.ProfileInterface, events: [Wire.ChatLine]) throws -> [Wire.TranscriptBlock] {
    try Helpers.call("foldAssistantTurn", .value(iface), .value(events))
  }

  /// The selection for `iface`, given what was `selected` under the `previous` interface (none on
  /// first load). A pick that was on the previous default follows the new one, and a pick `iface` no
  /// longer has falls back to its default; any other pick is kept. Model and effort are each judged
  /// this way, the effort against its model's default, and a new model takes its own default effort.
  @MainActor public static func followGenerationDefaults(_ iface: Wire.ProfileInterface, selected: GenerationSelection, previous: Wire.ProfileInterface? = nil) throws -> GenerationSelection {
    try Helpers.call("followGenerationDefaults", .value(iface), .value(selected), .optional(previous))
  }

  /// The gates of a reply that a person decides. The page answers a page gate, so it has no row.
  @MainActor public static func gateRows(_ gated: [ToolBlock], answering: AnsweringGate?) throws -> GateRows {
    try Helpers.call("gateRows", .value(gated), .value(answering))
  }

  /// Blocks as turns: neighbours from the same side share one, unless a block is
  /// in `breaks`, which always starts its own, or `keyOf` gives them different
  /// keys. A message whose turn stopped short is closed: the next message starts
  /// its own turn. Answers to a card that the reply took while it ran, with
  /// their files (`takenAnswers`), stay in that reply's turn.
  @MainActor public static func groupTranscriptBlocks(_ blocks: [Wire.TranscriptBlock], breaks: [String]? = nil) throws -> [TranscriptTurnGroup] {
    try Helpers.call("groupTranscriptBlocks", .value(blocks), .optional(breaks))
  }

  /// How long the guardrails took, how many checks ran, and how many acted.
  @MainActor public static func guardrailStat(_ cost: TraceGuardrailCost) throws -> TraceStat {
    try Helpers.call("guardrailStat", .filled("words"), .value(cost))
  }

  /// Whether the result has anything to lead with above its data.
  @MainActor public static func hasLead(_ layout: ResultLayout, media: ReturnedMedia) throws -> Bool {
    try Helpers.call("hasLead", .value(layout), .value(media))
  }

  /// Whether any of `parts` is a ref.
  @MainActor public static func hasRef(_ parts: [Wire.UserPart]? = nil) throws -> Bool {
    try Helpers.call("hasRef", .optional(parts))
  }

  /// A rule that a check matched: what it caught, how serious, and in how many places.
  @MainActor public static func hitLine(_ hit: HitLineHit) throws -> String {
    try Helpers.call("hitLine", .filled("words"), .value(hit))
  }

  /// The tool's activity while it runs and its past activity once it ended, else its name.
  @MainActor public static func hostCallActivity(_ name: String, tool: ToolCall?, labelCase: ToolLabelCase) throws -> String {
    try Helpers.call("hostCallActivity", .filled("words"), .value(name), .value(tool), .value(labelCase))
  }

  /// Why a call failed, as a banner reads it: it never reached its tool, or the tool failed.
  @MainActor public static func hostCallFailure(_ hostCallState: HostCallState) throws -> HostCallFailure? {
    try Helpers.call("hostCallFailure", .value(hostCallState))
  }

  @MainActor public static func hostCallStanding(_ call: HostCallState) throws -> HostCallStanding {
    try Helpers.call("hostCallStanding", .filled("words"), .value(call))
  }

  /// The phase a call is in; a stream that broke is an error, one that stopped short a cancel.
  @MainActor public static func hostCallStatus(_ hostCallState: HostCallState) throws -> HostCallStatus {
    try Helpers.call("hostCallStatus", .value(hostCallState))
  }

  /// What a host's console shows: the picked tool, its request, its call on show, and the calls before it.
  @MainActor public static func hostConsoleView(tools: [HostToolView], picked: String? = nil, drafts: [String: String], calls: [TheoremHostCall], shownId: String?) throws -> HostConsole {
    try Helpers.call("hostConsoleView", .fields(["tools": .value(tools), "picked": .optional(picked), "drafts": .value(drafts), "calls": .value(calls), "shownId": .value(shownId)]))
  }

  /// A host's error body as a failure: its kind (else `fallbackKind`), wording, and detail.
  @MainActor public static func hostError(_ body: Wire.HostErrorBody, fallbackKind: Wire.FailureKind) throws -> HostError {
    try Helpers.call("hostError", .value(body), .value(fallbackKind))
  }

  /// The line under a call that stopped: its activity, and how long it ran where that is known.
  @MainActor public static func hostFinishedLine(_ activity: String, elapsedMs: Double? = nil) throws -> String {
    try Helpers.call("hostFinishedLine", .filled("words"), .value(activity), .optional(elapsedMs))
  }

  /// Whether a tool can be called, from whether its request is a JSON object and what that lacks.
  @MainActor public static func hostRequestStanding(_ isObject: Bool, missing: [String]) throws -> RequestStanding {
    try Helpers.call("hostRequestStanding", .filled("words"), .value(isObject), .value(missing))
  }

  /// The times the app gives a message's `host` values, in block order.
  @MainActor public static func hostTimes(_ host: [JSONValue]? = nil) throws -> [Double] {
    try Helpers.call("hostTimes", .optional(host))
  }

  /// `country_code`, `countryCode` → "Country code".
  @MainActor public static func humanize(_ key: String) throws -> String {
    try Helpers.call("humanize", .value(key))
  }

  /// The field a dropped file becomes: its reference, unused by any image or field, and the field
  /// named after it, such as `photo` holding `<photo>`.
  @MainActor public static func imageField(_ file: String, images: [String: DecisionAsset], fields: [String]) throws -> ImageField {
    try Helpers.call("imageField", .value(file), .value(images), .value(fields))
  }

  /// A reference for a file that no image holds yet: its base name in angle brackets, then `_2`, `_3`,
  /// and so on. The model reads any text as a reference, so the brackets keep it from matching words.
  @MainActor public static func imageName(_ file: String, taken: [String]) throws -> String {
    try Helpers.call("imageName", .value(file), .value(taken))
  }

  /// The image as a `src` the page can show.
  @MainActor public static func imageSrc(_ image: DecisionAsset) throws -> String {
    try Helpers.call("imageSrc", .value(image))
  }

  /// The value in `branch` with `body` as its body.
  @MainActor public static func inBranch(_ branch: SchemaBranch, body: JSONValue) throws -> JSONObject {
    try Helpers.call("inBranch", .value(branch), .value(body))
  }

  @MainActor public static func indexStanding(_ isSame: Bool, indexedModel: String? = nil, queriedModel: String? = nil) throws -> IndexState {
    try Helpers.call("indexStanding", .value(isSame), .optional(indexedModel), .optional(queriedModel))
  }

  /// The line while documents are embedded: which one it is on, once that is known.
  @MainActor public static func indexingLine(_ progress: IndexProgress? = nil) throws -> String {
    try Helpers.call("indexingLine", .filled("words"), .optional(progress))
  }

  @MainActor public static func inkWaveDriver(_ status: InkWaveStatus, toolActive: Bool, inputLevel: Double, outputLevel: Double, frozen: Bool? = nil) throws -> InkWaveDriver {
    try Helpers.call("inkWaveDriver", .value(status), .value(toolActive), .value(inputLevel), .value(outputLevel), .optional(frozen))
  }

  /// Per-bar phase offsets — stable undulation, not a fixed bell curve.
  @MainActor public static func inkWavePhases(_ count: Double) throws -> [Double] {
    try Helpers.call("inkWavePhases", .value(count))
  }

  /// The input as fields, or `nil` when it holds more than one text part and fields would lose it.
  @MainActor public static func inputFields(_ input: EmbeddingInput) throws -> EmbeddingFields? {
    try Helpers.call("inputFields", .value(input))
  }

  /// A file's type and size. One the provider holds has no size here.
  @MainActor public static func inputFileDetail(_ mimeType: String, byteLength: Double? = nil) throws -> String {
    try Helpers.call("inputFileDetail", .filled("words"), .filled("locale"), .value(mimeType), .optional(byteLength))
  }

  /// What the check says is wrong, about the input it names.
  @MainActor public static func inputIssue(_ check: EmbeddingInputCheck, name: String) throws -> String? {
    try Helpers.call("inputIssue", .filled("words"), .value(check), .value(name))
  }

  /// Whether a profile's interface lets the people in its chat read a tool call's input and output.
  @MainActor public static func interfaceShowsToolData(_ iface: Wire.ProfileInterface) throws -> Bool {
    try Helpers.call("interfaceShowsToolData", .value(iface))
  }

  /// A host's trace: each root is one tool call, not a conversation's turn.
  @MainActor public static func isCallTrace(_ turns: [TraceTurn]) throws -> Bool {
    try Helpers.call("isCallTrace", .value(turns))
  }

  /// Whether a Not sent or pending message can go back to the composer (`edit`, `restorePending`).
  /// Answers to a card cannot: the card opens again once they are not on their way, and they change
  /// there, so a Not sent one offers Retry only.
  @MainActor public static func isEditable(_ message: IsEditableMessage) throws -> Bool {
    try Helpers.call("isEditable", .value(message))
  }

  /// A part as the kernel declares one (`InteractionPart`): text, or media carried as base64 `data` or at a `uri`.
  @MainActor public static func isPart(_ value: JSONValue) throws -> Bool {
    try Helpers.call("isPart", .value(value))
  }

  @MainActor public static func isPlain(_ value: JSONValue) throws -> Bool {
    try Helpers.call("isPlain", .value(value))
  }

  @MainActor public static func isProse(_ value: JSONValue) throws -> Bool {
    try Helpers.call("isProse", .value(value))
  }

  @MainActor public static func isRow(_ value: JSONValue) throws -> Bool {
    try Helpers.call("isRow", .value(value))
  }

  @MainActor public static func isTheoremStreamError(_ err: JSONValue) throws -> Bool {
    try Helpers.call("isTheoremStreamError", .value(err))
  }

  /// A list edited as tokens: empty, or every entry a string.
  @MainActor public static func isWordList(_ value: [JSONValue]) throws -> Bool {
    try Helpers.call("isWordList", .value(value))
  }

  @MainActor public static func issuedOperationId(operationId: String? = nil) throws -> String {
    try Helpers.call("issuedOperationId", .fields(["operationId": .optional(operationId)]))
  }

  /// The value as indented JSON, whatever it holds.
  @MainActor public static func json(_ value: JSONValue) throws -> String {
    try Helpers.call("json", .value(value))
  }

  /// Whether the host keeps this chat's conversation. A stateless profile keeps
  /// none: the page holds its transcript, and nothing goes on from a ref.
  @MainActor public static func keepsConversation(_ iface: Wire.ProfileInterface) throws -> Bool {
    try Helpers.call("keepsConversation", .value(iface))
  }

  /// What a page keeps of `state.outgoing` across a reload, to give back as `initialNotSent`: every
  /// message the host does not have, Not sent or still on its way, so none the person sent is lost.
  @MainActor public static func keptOutgoing(_ state: KeptOutgoingState) throws -> [NotSentMessage] {
    try Helpers.call("keptOutgoing", .value(state))
  }

  /// What a page keeps of `state.pendingMessages` across a reload, to give back as `initialPending`:
  /// each message the host does not have. A steer the page closed on comes back queued, since the
  /// reply it steered is gone; a message the host saved (`saved`) is the host's, and stays there.
  @MainActor public static func keptPending(_ state: KeptPendingState) throws -> [ComposerPendingMessage] {
    try Helpers.call("keptPending", .value(state))
  }

  @MainActor public static func latestLiveCaptionTurnId(_ state: LiveCaptionState) throws -> String? {
    try Helpers.call("latestLiveCaptionTurnId", .value(state))
  }

  /// How much text laying the value out draws: its JSON, without each part's
  /// base64 `data`, which is drawn as a picture or a player.
  @MainActor public static func layoutChars(_ value: JSONValue) throws -> Double {
    try Helpers.call("layoutChars", .value(value))
  }

  /// What a tool's output leads with. Empty when nothing stands out: the data alone reads best.
  @MainActor public static func layoutResult(_ output: JSONValue) throws -> ResultLayout {
    try Helpers.call("layoutResult", .value(output), .filled("keyName"))
  }

  /// The space for a set of document vectors, all at once.
  @MainActor public static func layoutSpace(_ vectors: [[Double]]) throws -> EmbeddingSpace {
    try Helpers.call("layoutSpace", .value(vectors))
  }

  /// The same space, laid out in slices between which the page goes on, so a
  /// large index never freezes it. Rejects with the signal's reason once aborted.
  public static func layoutSpaceSoon(_ vectors: [[Double]]) async throws -> EmbeddingSpace {
    try await Helpers.later("layoutSpaceSoon", .value(vectors))
  }

  /// The list a field's words stand for. An entry that was no text keeps its value while its words
  /// are unchanged, and a list of numbers takes a new word as the number it is, where it is one.
  @MainActor public static func listValues(_ words: [String], held: [JSONValue], separators: NumberSeparators, areNumbers: Bool? = nil) throws -> [JSONValue] {
    try Helpers.call("listValues", .value(words), .value(held), .value(separators), .optional(areNumbers))
  }

  /// A list's entries as the words its field shows.
  @MainActor public static func listWords(_ held: [JSONValue]) throws -> [String] {
    try Helpers.call("listWords", .value(held))
  }

  /// This call's named lines, each once, in the order they opened, with the words still being heard
  /// in their line. A host that keeps the call's lines matches them to its own by `id`. Unnamed
  /// turns are left out: no line of the host's can be theirs.
  @MainActor public static func liveCaptionLines(_ captions: LiveCaptionState) throws -> [LiveCaptionLine] {
    try Helpers.call("liveCaptionLines", .value(captions))
  }

  /// The agent is mid-reply: a line of its speech is still arriving, or it is working.
  @MainActor public static func liveCaptionStreaming(_ liveCaptionState: LiveCaptionState) throws -> Bool {
    try Helpers.call("liveCaptionStreaming", .value(liveCaptionState))
  }

  /// Captions as the chat's transcript blocks: past calls, this call, then the lines still being heard.
  @MainActor public static func liveCaptionTranscript(_ pastCalls: [[LiveCaptionTurn]], captions: LiveCaptionState) throws -> LiveCaptionTranscript {
    try Helpers.call("liveCaptionTranscript", .value(pastCalls), .value(captions))
  }

  /// When the call's clock started, or `nil` while a step or the call's state shows in its place.
  @MainActor public static func liveClockStart(_ call: LiveClockStartCall, step: String?) throws -> Double? {
    try Helpers.call("liveClockStart", .value(call), .value(step))
  }

  /// The controls a call shows, in Theorem's order.
  @MainActor public static func liveControlIds(_ call: LiveControlIdsCall, has: LiveControlIdsHas) throws -> [LiveControlId] {
    try Helpers.call("liveControlIds", .value(call), .value(has))
  }

  @MainActor public static func liveControlStates(_ call: LiveControlStatesCall) throws -> LiveControlStates {
    try Helpers.call("liveControlStates", .filled("words"), .value(call))
  }

  /// Whole seconds, as a turn's ticker and a live call's time read: "0s", "12s", "1m 5s".
  @MainActor public static func liveDuration(_ durationMs: Double) throws -> String {
    try Helpers.call("liveDuration", .filled("words"), .value(durationMs))
  }

  /// Where a point of a sent frame shows in the preview box. Pass the overlay's view as `view`. `x` and `y` are fractions of the frame
  /// (0 to 1, from its top left); the answer is fractions of the box, which fall outside 0 to 1 for
  /// a point that `cover` crops away. A frame with no size yet maps as the box itself.
  @MainActor public static func liveFramePointInPreview(_ point: QrModule, view: LiveFramePointInPreviewView) throws -> QrModule {
    try Helpers.call("liveFramePointInPreview", .value(point), .value(view))
  }

  @MainActor public static func liveState(status: LiveSessionStatus, connectPhase: LiveStateConnectPhase?, toolName: String?, isMuted: Bool, voiceEnabled: Bool? = nil) throws -> LiveState {
    try Helpers.call("liveState", .fields(["status": .value(status), "connectPhase": .value(connectPhase), "toolName": .value(toolName), "isMuted": .value(isMuted), "voiceEnabled": .optional(voiceEnabled)]))
  }

  /// A live call's status line. While a tool runs it is the tool's activity label, as chat shows
  /// it, else `calling_tool` with the tool's name in words, as its gate names it.
  @MainActor public static func liveStateLabel(_ state: LiveState, tool: LiveActiveTool?, labelCase: ToolLabelCase? = nil) throws -> String {
    try Helpers.call("liveStateLabel", .filled("words"), .value(state), .value(tool), .optional(labelCase))
  }

  /// A live call's step line: the running step's label, else the held step's as the chat words a
  /// done step (its done-tense activity, else its name in words); `nil` with neither.
  @MainActor public static func liveStepLabel(_ state: LiveState, tool: LiveActiveTool?, held: LiveFinishedStep?, labelCase: ToolLabelCase? = nil) throws -> String? {
    try Helpers.call("liveStepLabel", .filled("words"), .value(state), .value(tool), .value(held), .optional(labelCase))
  }

  /// The last segment of a reference, the name it reads as; the whole reference when it has none.
  @MainActor public static func mediaFileName(_ uri: String) throws -> String {
    try Helpers.call("mediaFileName", .value(uri))
  }

  /// `parts` as a message keeps them: neighbouring words joined, empty words dropped, and the space at
  /// both ends trimmed. `nil` when they name no ref, as the plain text then says everything.
  @MainActor public static func messageParts(_ parts: [Wire.UserPart]? = nil) throws -> [Wire.UserPart]? {
    try Helpers.call("messageParts", .optional(parts))
  }

  /// The last message's text from `role`, read from a span's input or output messages.
  @MainActor public static func messageText(_ node: TraceNode, key: MessageTextKey, role: String) throws -> String {
    try Helpers.call("messageText", .value(node), .value(key), .value(role))
  }

  /// The labels of required fields the request is still missing, nested ones by their path.
  @MainActor public static func missingFields(_ schema: JSONValue, value: JSONValue, prefix: String? = nil) throws -> [String] {
    try Helpers.call("missingFields", .value(schema), .value(value), .optional(prefix), .filled("keyName"))
  }

  /// A model as its menu shows it: by its id, with its label under it where that says more.
  @MainActor public static func modelChoice(id: String, label: String) throws -> Wire.Choice {
    try Helpers.call("modelChoice", .fields(["id": .value(id), "label": .value(label)]))
  }

  /// Whether a model generated the reply's file, rather than a tool returning it. A saved file may
  /// keep only `sent`, which is a tool's mark too.
  @MainActor public static func modelGenerated(fromTool: Bool? = nil, sent: Bool? = nil) throws -> Bool {
    try Helpers.call("modelGenerated", .fields(["fromTool": .optional(fromTool), "sent": .optional(sent)]))
  }

  /// The held images the state still names, the only ones a decision sends.
  @MainActor public static func namedImages(_ images: [String: DecisionAsset], state: JSONValue) throws -> [String: DecisionAsset] {
    try Helpers.call("namedImages", .value(images), .value(state))
  }

  /// A unix-nanosecond timestamp string as unix milliseconds.
  @MainActor public static func nanosToMs(_ nanos: String) throws -> Double {
    try Helpers.call("nanosToMs", .value(nanos))
  }

  /// The tool to show after `next`: only the running phase carries the activity, so a later phase of that tool keeps it.
  @MainActor public static func nextActiveTool(_ prev: LiveActiveTool?, next: LiveActiveTool) throws -> LiveActiveTool {
    try Helpers.call("nextActiveTool", .value(prev), .value(next))
  }

  /// The separators a locale writes numbers with.
  @MainActor public static func numberSeparators() throws -> NumberSeparators {
    try Helpers.call("numberSeparators", .filled("locale"))
  }

  /// What the menu of a profile's option is called.
  @MainActor public static func optionTitle(_ name: String, label: String? = nil) throws -> String {
    try Helpers.call("optionTitle", .value(name), .optional(label))
  }

  /// The similarity one must pass to stand out among `similarities`: their
  /// median plus {@link OUTLIER} robust deviations. `Infinity` when they have no
  /// spread, since then nothing stands out.
  @MainActor public static func outlierThreshold(_ similarities: [Double]) throws -> Double {
    try Helpers.call("outlierThreshold", .value(similarities))
  }

  /// Where the page's tools and the profile's disagree, for the builder: a page
  /// tool with no handler here leaves the model unanswered, and a handler for a
  /// tool the profile does not give the page never runs.
  @MainActor public static func pageToolMismatch(_ declared: [String], handled: [String]) throws -> PageToolMismatch {
    try Helpers.call("pageToolMismatch", .value(declared), .value(handled))
  }

  /// Profile `image.aspectRatio` (`"16:9"`) as width / height, for Astryx
  /// `AspectRatio`. Undefined when unset or malformed — the provider picks.
  @MainActor public static func parseAspectRatio(_ value: String? = nil) throws -> Double? {
    try Helpers.call("parseAspectRatio", .optional(value))
  }

  /// The blocks a row of the body draws.
  @MainActor public static func partBlocks(_ part: PartBlocksPart) throws -> [Wire.TranscriptBlock] {
    try Helpers.call("partBlocks", .value(part))
  }

  /// The checks that passed, one entry per kind: "Input check 0.8ms, Result check ×3 0.4ms". Empty when none did.
  @MainActor public static func passLine(_ passes: [TracePassKind]) throws -> String {
    try Helpers.call("passLine", .filled("words"), .value(passes))
  }

  /// Rebuild `File`s from encoded pending attachments (stash / queue restore).
  /// Attachments without `data` cannot be restored and are skipped.
  @MainActor public static func pendingAttachmentsToFiles(_ attachments: [PendingAttachment]) throws -> [ClientFile] {
    try Helpers.call("pendingAttachmentsToFiles", .value(attachments))
  }

  /// A waiting message's row. One that the host saved has no buttons: nothing here can change it.
  @MainActor public static func pendingPlan(_ message: ComposerPendingMessage, moves: ComposerPendingMoves) throws -> PendingPlan {
    try Helpers.call("pendingPlan", .filled("words"), .value(message), .value(moves))
  }

  /// The trailing user group while its reply has not started streaming back.
  @MainActor public static func pendingPromptOf(_ groups: [TranscriptTurnGroup]) throws -> TranscriptTurnGroup? {
    try Helpers.call("pendingPromptOf", .value(groups))
  }

  /// Where a query lands in the space: projected along the same directions as the documents. `nil` when its width differs.
  @MainActor public static func placeQuery(_ space: EmbeddingSpace, query: [Double]) throws -> [Double]? {
    try Helpers.call("placeQuery", .value(space), .value(query))
  }

  @MainActor public static func plainReading(_ value: JSONValue, unit: String? = nil) throws -> PlainReading {
    try Helpers.call("plainReading", .value(value), .optional(unit))
  }

  /// The key of the reply to `prompt`, before and after it streams.
  @MainActor public static func promptReplyKey(_ prompt: TranscriptTurnGroup) throws -> String {
    try Helpers.call("promptReplyKey", .value(prompt))
  }

  /// The shapes of the code for `text`. With a mark the code is made at error correction H, so the
  /// cleared centre still reads; without one, at M.
  @MainActor public static func qrShape(_ text: String, options: QrShapeOptions) throws -> QrShape {
    try Helpers.call("qrShape", .value(text), .value(options))
  }

  /// A query's white dot where it landed, and a line from it to each match, weighted as a link is.
  @MainActor public static func queryGeometry(_ space: EmbeddingSpace, at: [Double], matches: [QueryMatch]) throws -> SpaceGeometry {
    try Helpers.call("queryGeometry", .value(space), .value(at), .value(matches))
  }

  /// The matches the space joins to the query: those listed whose similarity stands out against the
  /// query's similarity to every document.
  @MainActor public static func queryMatches(_ matches: [EmbeddingMatch]) throws -> [QueryMatch] {
    try Helpers.call("queryMatches", .value(matches))
  }

  /// Questions as the page sees them: their answer types and labels, never their instructions.
  @MainActor public static func questionViews(_ questions: [String: DecisionQuestion]) throws -> [DecisionQuestionView] {
    try Helpers.call("questionViews", .value(questions))
  }

  /// The documents, most alike to the query first; a vector of another width is left out. A long
  /// index takes long to send over, so it is ranked off the main thread.
  public static func rankMatches(_ query: [Double], documents: [[Double]]) async throws -> [EmbeddingMatch] {
    try await Helpers.later("rankMatches", .value(query), .value(documents))
  }

  /// A host's decide reply, checked: the answers, and any trace records it delivers.
  @MainActor public static func readDecisionReply(_ raw: JSONValue) throws -> DecisionReply {
    try Helpers.call("readDecisionReply", .value(raw))
  }

  /// Reads a state's text, and measures it as the kernel does.
  @MainActor public static func readDecisionState(_ text: String) throws -> DecisionStateRead {
    try Helpers.call("readDecisionState", .value(text))
  }

  /// One input, read from its JSON; `nil` when it is not one.
  @MainActor public static func readEmbeddingInput(_ text: String) throws -> EmbeddingInput? {
    try Helpers.call("readEmbeddingInput", .value(text))
  }

  /// The request's inputs, read from its JSON; `nil` when it is not a list of inputs.
  @MainActor public static func readEmbeddingInputs(_ text: String) throws -> [EmbeddingInput]? {
    try Helpers.call("readEmbeddingInputs", .value(text))
  }

  @MainActor public static func readEmbeddingReply(_ raw: JSONValue) throws -> EmbeddingReply {
    try Helpers.call("readEmbeddingReply", .value(raw))
  }

  /// A file as an asset, or null when it is not a PNG or JPEG.
  public static func readImage(_ file: ClientFile) async throws -> DecisionAsset? {
    try await Helpers.later("readImage", .value(file))
  }

  /// A file read as words and split, not sent as media: plain text, Markdown, CSV, and JSON.
  @MainActor public static func readsAsText(name: String, type: String) throws -> Bool {
    try Helpers.call("readsAsText", .fields(["name": .value(name), "type": .value(type)]))
  }

  /// The references a call returned, which only the app's resolver turns into something to show.
  @MainActor public static func referencesIn(_ parts: [ResultMedia]) throws -> [ToolOutputRefPart] {
    try Helpers.call("referencesIn", .value(parts))
  }

  /// The reply's picture or video by its description, else by its kind and whether a model made it.
  @MainActor public static func replyFileName(_ file: NamedFile) throws -> ReplyFileName {
    try Helpers.call("replyFileName", .filled("words"), .value(file))
  }

  /// The key of the assistant group at `index`: its prompt's, so the reply keeps
  /// one identity from "Working…" through commit. Block ids restart every reply.
  @MainActor public static func replyKey(_ groups: [TranscriptTurnGroup], index: Double) throws -> String {
    try Helpers.call("replyKey", .value(groups), .value(index))
  }

  /// The stash hint — shown while the whole draft is selected in the focused input and it can be stashed.
  @MainActor public static func resolveComposerHint(draftText: String, selectedText: String, canStash: Bool) throws -> ComposerHint? {
    try Helpers.call("resolveComposerHint", .fields(["draftText": .value(draftText), "selectedText": .value(selectedText), "canStash": .value(canStash)]))
  }

  /// The line under a decision's or an embedding's result. `tokens` is its words for the tokens used.
  @MainActor public static func resultMeta(_ result: ResultMetaResult) throws -> String {
    try Helpers.call("resultMeta", .filled("words"), .filled("usd"), .value(result))
  }

  /// The images and audio a call returned, each with its bytes; parts without them (references) are left out.
  @MainActor public static func returnedMedia(_ parts: [ResultMedia], imageAlt: String) throws -> ReturnedMedia {
    try Helpers.call("returnedMedia", .value(parts), .value(imageAlt))
  }

  /// A collapsible row's heading and what it opens to: a titled row loses its title field; else it's named by its place.
  @MainActor public static func rowHeading(_ item: JSONValue) throws -> RowHeading {
    try Helpers.call("rowHeading", .value(item))
  }

  /// The calls a streaming reply waits on, oldest first: each one the model is writing or the host
  /// runs. One that waits for the person or went to the background is not among them.
  @MainActor public static func runningTools(_ streamBlocks: [Wire.TranscriptBlock]) throws -> [RunningTool] {
    try Helpers.call("runningTools", .value(streamBlocks))
  }

  /// Required fields, and optional ones the schema gives an example for; a plain value of the field's type when the schema declares no sample.
  @MainActor public static func sampleFromSchema(_ schema: JSONValue) throws -> JSONObject {
    try Helpers.call("sampleFromSchema", .value(schema))
  }

  /// The input a field's schema asks for.
  @MainActor public static func schemaControl(_ field: JSONValue) throws -> SchemaControl {
    try Helpers.call("schemaControl", .value(field), .filled("keyName"))
  }

  /// An object schema's fields in the order it declares them, each with its input.
  @MainActor public static func schemaFields(_ schema: JSONValue) throws -> [SchemaField] {
    try Helpers.call("schemaFields", .value(schema), .filled("keyName"))
  }

  @MainActor public static func scoreReading(_ score: Double, probabilities: [String: Double], labels: [String]) throws -> ScoreReading {
    try Helpers.call("scoreReading", .value(score), .value(probabilities), .value(labels))
  }

  /// What stands between a query and a search: what is wrong with it, else with the index.
  @MainActor public static func searchStanding(_ index: IndexState, issue: String? = nil) throws -> RequestStanding {
    try Helpers.call("searchStanding", .filled("words"), .value(index), .optional(issue))
  }

  /// What the send menu offers. While a step waits, queue and send now are about the step.
  @MainActor public static func sendMenuItems(_ actions: [ComposerMenuAction], phase: ComposerRunPhase) throws -> [SendMenuItem] {
    try Helpers.call("sendMenuItems", .filled("words"), .value(actions), .value(phase))
  }

  /// The session once a reply's events are in: a reply that waits on a gate
  /// keeps its events beside the transcript until the gate settles; any other is over.
  @MainActor public static func sessionAfter(_ session: JSONValue, events: [Wire.ChatLine]) throws -> JSONValue {
    try Helpers.call("sessionAfter", .value(session), .value(events))
  }

  /// How a value (already unpacked) at `depth` is drawn.
  @MainActor public static func shapeOf(_ value: JSONValue, depth: Double) throws -> Shape {
    try Helpers.call("shapeOf", .value(value), .value(depth))
  }

  /// One value of a payload as it is drawn. `depth` is how many values it is inside of.
  @MainActor public static func shownNode(_ raw: JSONValue, depth: Double, units: JSONValue? = nil) throws -> ShownNode {
    try Helpers.call("shownNode", .filled("words"), .filled("keyName"), .filled("locale"), .value(raw), .value(depth), .optional(units))
  }

  /// A payload as it is drawn. `ledKeys` are the top fields that something above it already shows.
  @MainActor public static func shownPayload(_ raw: JSONValue, ledKeys: [String]? = nil) throws -> ShownPayload {
    try Helpers.call("shownPayload", .filled("words"), .filled("keyName"), .filled("locale"), .value(raw), .optional(ledKeys))
  }

  /// Whether a file of this type shows in a gallery: a picture or a video.
  @MainActor public static func showsInGallery(_ mimeType: String) throws -> Bool {
    try Helpers.call("showsInGallery", .value(mimeType))
  }

  /// Which buttons of the form can be pressed. One answer goes at a time.
  @MainActor public static func signInButtons(_ form: SignInButtonsForm, typed: String, answering: Answering? = nil) throws -> SignInButtons {
    try Helpers.call("signInButtons", .value(form), .value(typed), .optional(answering))
  }

  /// Once the person `isSubmitted`, a form with no page to open has nothing more to say about it.
  @MainActor public static func signInForm(_ challenge: Wire.AuthChallenge, isSubmitted: Bool? = nil) throws -> SignInForm {
    try Helpers.call("signInForm", .filled("words"), .value(challenge), .optional(isSubmitted))
  }

  /// The key to send for what was typed, or `nil` while there is none.
  @MainActor public static func signInKey(_ typed: String) throws -> String? {
    try Helpers.call("signInKey", .value(typed))
  }

  /// `address` when a sign-in may open it, else `nil`. A tool's server gives the address, so only a
  /// web page counts: a `javascript:` address would run on this page, and another scheme opens
  /// another app. Plain `http` can be read on its way, so it counts only on this device.
  @MainActor public static func signInPage(_ address: String? = nil) throws -> String? {
    try Helpers.call("signInPage", .optional(address))
  }

  /// The title of the card that asks for a tool's sign-in.
  @MainActor public static func signInTitle(_ toolName: String) throws -> String {
    try Helpers.call("signInTitle", .filled("words"), .value(toolName))
  }

  /// The lines for those of `blocks`' calls that went on after the person signed in.
  @MainActor public static func signedInRows(_ blocks: [Wire.TranscriptBlock]) throws -> [SignedInRow] {
    try Helpers.call("signedInRows", .value(blocks))
  }

  /// One of the slowest steps: a model call by its place among the turn's, else its own name.
  @MainActor public static func slowStepName(_ name: String, call: Double? = nil) throws -> String {
    try Helpers.call("slowStepName", .filled("words"), .value(name), .optional(call))
  }

  /// Everything a space draws before any query: the axes' circles, a line for each link, then every document's dot.
  @MainActor public static func spaceGeometry(_ space: EmbeddingSpace) throws -> SpaceGeometry {
    try Helpers.call("spaceGeometry", .value(space))
  }

  /// An object's fields split: plain ones for the field list, nested ones as sections.
  @MainActor public static func splitFields(_ row: JSONValue) throws -> SplitFields {
    try Helpers.call("splitFields", .value(row), .filled("keyName"))
  }

  /// The text as documents, each trimmed, none empty.
  @MainActor public static func splitText(_ text: String, split: EmbeddingSplit) throws -> [String] {
    try Helpers.call("splitText", .value(text), .value(split))
  }

  /// Append `incoming` to `existing`: a file the profile's check refuses never joins, and overflow
  /// past maxFiles − voice is dropped.
  @MainActor public static func stageComposerFiles(_ args: StageComposerFilesArgs) throws -> StageComposerFilesResult {
    try Helpers.call("stageComposerFiles", .value(args))
  }

  /// `blocks` with its last `turn-done` carrying the reply's work.
  @MainActor public static func stampWorked(_ blocks: [Wire.TranscriptBlock], worked: StampWorkedWorked) throws -> [Wire.TranscriptBlock] {
    try Helpers.call("stampWorked", .value(blocks), .value(worked))
  }

  /// The state as named fields, or undefined when it is a list, a value, or nothing.
  @MainActor public static func stateFields(_ state: JSONValue? = nil) throws -> JSONObject? {
    try Helpers.call("stateFields", .optional(state))
  }

  /// Smooth toward targets each animation frame.
  @MainActor public static func stepInkBarHeights(_ current: [Double], targets: [Double], alpha: Double? = nil) throws -> [Double] {
    try Helpers.call("stepInkBarHeights", .value(current), .value(targets), .optional(alpha))
  }

  /// A stored JSON or text value, parsed when it is JSON.
  @MainActor public static func storedValue(_ node: TraceNode, key: String) throws -> JSONValue {
    try Helpers.call("storedValue", .value(node), .value(key))
  }

  /// Columns a list of rows edits as a table in, or `nil` when its rows are not all small, flat, and alike.
  @MainActor public static func tableColumns(_ value: [JSONValue]) throws -> [TableColumns]? {
    try Helpers.call("tableColumns", .value(value))
  }

  /// The answers a reply took while it ran, each as its message: the answers' block, then the files
  /// after it, which its uploads name. They show under the call that asked, not in the reply.
  @MainActor public static func takenAnswers(_ blocks: [Wire.TranscriptBlock]) throws -> [[Wire.TranscriptBlock]] {
    try Helpers.call("takenAnswers", .value(blocks))
  }

  /// A message's plain text: its words, with each ref as `refs` has it by `kind:id`, else as its id.
  @MainActor public static func textOfParts(_ parts: [Wire.UserPart], refs: [String: String]) throws -> String {
    try Helpers.call("textOfParts", .value(parts), .value(refs))
  }

  @MainActor public static func timeDomainBytesToLevel(_ samples: [Double]) throws -> Double {
    try Helpers.call("timeDomainBytesToLevel", .value(samples))
  }

  /// Reads a time chart from each row's date and each series' values. A reading stands at its true
  /// time, so uneven gaps look uneven and a list written newest first still reads left to right. A
  /// row whose date does not read is left out. Undefined with no reading to lead with.
  @MainActor public static func timeReading(_ dates: [String], series: [TimeSeriesValues]) throws -> TimeReading? {
    try Helpers.call("timeReading", .filled("locale"), .value(dates), .value(series))
  }

  /// A tool call's arguments as `[key, value]` pairs of plain values, for a one-line summary.
  @MainActor public static func toolArguments(_ node: TraceNode) throws -> [[String]] {
    try Helpers.call("toolArguments", .value(node))
  }

  @MainActor public static func toolCallLabel(_ tool: ToolCall) throws -> String {
    try Helpers.call("toolCallLabel", .value(tool))
  }

  /// A call's row, with each of its steps as a row of its own.
  @MainActor public static func toolCallRow(_ tool: ToolCall, options: ToolCallRowOptions) throws -> ToolCallRow {
    try Helpers.call("toolCallRow", .filled("words"), .value(tool), .value(options))
  }

  /// A tool's activity label cased for display: `'sentence'` raises only its first character, never each piece.
  @MainActor public static func toolLabelText(_ label: String, labelCase: ToolLabelCase? = nil) throws -> String {
    try Helpers.call("toolLabelText", .value(label), .optional(labelCase))
  }

  /// Whether a tool's piece of media shows under `shown`: under `sent`, only what the tool sent.
  @MainActor public static func toolMediaShows(_ block: ToolMediaShowsBlock, shown: ToolMediaShown) throws -> Bool {
    try Helpers.call("toolMediaShows", .value(block), .value(shown))
  }

  /// A tool's name as the person reads it: `@theorem.tool.name`, else `words`.
  @MainActor public static func toolNameLabel(_ tool: String, words: String? = nil) throws -> String {
    try Helpers.call("toolNameLabel", .filled("words"), .value(tool), .optional(words))
  }

  /// How busy the model and the tools were across the turn, in `buckets` equal slices (0 to 1 each).
  @MainActor public static func traceActivity(_ root: TraceNode, buckets: Double) throws -> [TraceActivitySlice] {
    try Helpers.call("traceActivity", .value(root), .value(buckets))
  }

  @MainActor public static func traceActor(_ node: TraceNode) throws -> TraceActor {
    try Helpers.call("traceActor", .value(node))
  }

  @MainActor public static func traceBars(_ root: TraceNode) throws -> [TraceBar] {
    try Helpers.call("traceBars", .value(root))
  }

  /// A cost in US dollars, worded as partial when it is.
  @MainActor public static func traceCostText(_ cost: TraceSum) throws -> String {
    try Helpers.call("traceCostText", .filled("words"), .filled("locale"), .value(cost))
  }

  /// The file that the records save as, the one the studio imports.
  public static func traceFile(_ records: [Wire.TraceRecord]) async throws -> TraceFile {
    try await Helpers.later("traceFile", .value(records))
  }

  public static func traceGuardrailReading(_ records: [Wire.TraceRecord]) async throws -> TraceGuardrailReading {
    try await Helpers.later("traceGuardrailReading", .value(records))
  }

  /// Every guardrail check the turn recorded, in the order they ran: the passes as well as what they caught.
  @MainActor public static func traceGuardrails(_ root: TraceNode) throws -> [TraceGuardrailCheck] {
    try Helpers.call("traceGuardrails", .value(root))
  }

  @MainActor public static func traceLatency(_ root: TraceNode) throws -> TraceLatency {
    try Helpers.call("traceLatency", .value(root))
  }

  /// The parts there are, with the trace's separator between them.
  @MainActor public static func traceLine(_ parts: [String]) throws -> String {
    try Helpers.call("traceLine", .filled("words"), .value(parts))
  }

  /// The ids of the spans under `nodes` that meet every filter; undefined when there are none to meet.
  @MainActor public static func traceMatchIds(_ nodes: [TraceNode], filters: [TraceFilter]) throws -> [String]? {
    try Helpers.call("traceMatchIds", .value(nodes), .value(filters))
  }

  /// The ids of the turn's spans that meet every filter; undefined when there is no filter.
  public static func traceMatches(_ records: [Wire.TraceRecord], turnId: String, filters: [TraceFilter]) async throws -> [String]? {
    try await Helpers.later("traceMatches", .value(records), .value(turnId), .value(filters))
  }

  @MainActor public static func traceOutcome(_ node: TraceNode) throws -> TraceOutcome? {
    try Helpers.call("traceOutcome", .value(node))
  }

  /// What the inspector shows of `records`: every turn, and all of the one that `turnId` names. A trace
  /// of one turn opens it.
  public static func traceReading(_ records: [Wire.TraceRecord], turnId: String? = nil) async throws -> TraceReading {
    try await Helpers.later("traceReading", .value(records), .optional(turnId))
  }

  /// The fields a search over `nodes` offers: type, status, duration, and events,
  /// then every attribute the spans recorded that compares as a value. Stored
  /// text, JSON, and structured values are reached by the text field.
  @MainActor public static func traceSearchFields(_ nodes: [TraceNode]) throws -> [TraceSearchField] {
    try Helpers.call("traceSearchFields", .value(nodes))
  }

  /// One span of `records`, read in full; undefined when the records do not hold it.
  public static func traceSpanReading(_ records: [Wire.TraceRecord], id: String) async throws -> TraceSpanReading? {
    try await Helpers.later("traceSpanReading", .value(records), .value(id))
  }

  /// Every node of `nodes`, depth first.
  @MainActor public static func traceSpans(_ nodes: [TraceNode]) throws -> [TraceNode] {
    try Helpers.call("traceSpans", .value(nodes))
  }

  /// A turn as it happened: what the user asked, each model call, and the tool
  /// calls it asked for (nested under it), the events that changed the course,
  /// and how it ended. HTTP tries stay in the timeline; they are how a call
  /// travelled, not a step of the story.
  @MainActor public static func traceStory(_ root: TraceNode) throws -> [TraceStep] {
    try Helpers.call("traceStory", .value(root))
  }

  /// A sum's figure, worded as partial or estimated when it is.
  @MainActor public static func traceSumText(_ value: String, sum: TraceSumKind) throws -> String {
    try Helpers.call("traceSumText", .filled("words"), .value(value), .value(sum))
  }

  /// The name of one part of the time.
  @MainActor public static func traceTimeLabel(_ key: TraceTimeShareKey) throws -> String {
    try Helpers.call("traceTimeLabel", .filled("words"), .value(key))
  }

  @MainActor public static func traceTimeText(_ shares: [TraceTimeShare]) throws -> TraceTimeText {
    try Helpers.call("traceTimeText", .filled("words"), .filled("locale"), .value(shares))
  }

  @MainActor public static func traceTokensText(_ sums: TraceTokenSums) throws -> TraceTokensText {
    try Helpers.call("traceTokensText", .filled("words"), .filled("locale"), .value(sums))
  }

  @MainActor public static func traceTokensTip(_ durationMs: Double, tokens: TraceTokens) throws -> TraceTokensTip {
    try Helpers.call("traceTokensTip", .filled("words"), .filled("locale"), .value(durationMs), .value(tokens))
  }

  @MainActor public static func traceTotals(_ nodes: [TraceNode]) throws -> TraceTotals {
    try Helpers.call("traceTotals", .value(nodes))
  }

  /// Every span of `records` as one tree. A span written twice keeps its later
  /// copy; a span whose parent has not arrived yet (a Live response before its
  /// session root) is a root until the parent does.
  @MainActor public static func traceTree(_ records: [Wire.TraceRecord]) throws -> [TraceNode] {
    try Helpers.call("traceTree", .value(records))
  }

  /// A turn named by what the person asked, a host's call by its tool; a failure by its outcome, else the answer.
  @MainActor public static func traceTurnRow(_ turn: TraceTurn, isCall: Bool) throws -> TraceTurnRow {
    try Helpers.call("traceTurnRow", .value(turn), .value(isCall))
  }

  @MainActor public static func traceTurns(_ tree: [TraceNode]) throws -> [TraceTurn] {
    try Helpers.call("traceTurns", .value(tree))
  }

  @MainActor public static func traceValueShape(_ meta: TraceAttributeMeta? = nil, value: JSONValue) throws -> TraceValueShape {
    try Helpers.call("traceValueShape", .optional(meta), .value(value))
  }

  /// Plain text copied from a transcript block.
  @MainActor public static func transcriptBlockCopyText(_ block: Wire.TranscriptBlock) throws -> String {
    try Helpers.call("transcriptBlockCopyText", .filled("words"), .value(block))
  }

  /// A caught value as a turn failure; an aborted `signal` marks it the user's stop.
  @MainActor public static func turnFailure(_ err: JSONValue, labels: Labels? = nil) throws -> TurnFailure {
    try Helpers.call("turnFailure", .value(err), .optional(labels))
  }

  /// The one notice a message shows: its failure, else its stop, else that it went on.
  @MainActor public static func turnNotice(error: String? = nil, stopped: String? = nil, resumed: String? = nil) throws -> TurnNotice? {
    try Helpers.call("turnNotice", .fields(["error": .optional(error), "stopped": .optional(stopped), "resumed": .optional(resumed)]))
  }

  /// The figures of a turn or of the whole conversation: duration, first text, cost, tokens, steps
  /// and guardrails. What the trace did not record is left out.
  @MainActor public static func turnStats(_ totals: TraceTotals, tools: Double, latency: TraceLatency? = nil) throws -> [TraceStat] {
    try Helpers.call("turnStats", .filled("words"), .filled("locale"), .value(totals), .value(tools), .optional(latency))
  }

  /// The number a person typed with these separators, or null while it is not one yet.
  @MainActor public static func typedNumber(_ typed: String, separators: NumberSeparators) throws -> Double? {
    try Helpers.call("typedNumber", .value(typed), .value(separators))
  }

  /// A string that holds a JSON object or list, parsed; anything else as it came.
  @MainActor public static func unpacked(_ value: JSONValue) throws -> JSONValue {
    try Helpers.call("unpacked", .value(value))
  }

  /// What a reply or a called agent used: its tokens, then its cost when the provider gave one.
  @MainActor public static func usageLine(_ tokens: TurnUsage) throws -> String {
    try Helpers.call("usageLine", .filled("words"), .filled("locale"), .value(tokens))
  }

  /// A voice note's audio format (`webm`, `wav`, `mp3`, `m4a`, `ogg`) from its MIME type; undefined when unknown.
  @MainActor public static func voiceFormatFromMime(_ mime: String) throws -> String? {
    try Helpers.call("voiceFormatFromMime", .value(mime))
  }

  /// A voice note's name from its audio format; the unnamed line when the format is unknown.
  @MainActor public static func voiceNoteName(_ format: String? = nil) throws -> String {
    try Helpers.call("voiceNoteName", .filled("words"), .optional(format))
  }

  /// Each card, in order, under the column that is shortest so far, by the
  /// cards' heights and the gap under each, and how tall the wall then is. A card
  /// not measured yet counts as no height, so unmeasured cards are dealt out in
  /// turn. A card measured at no height renders nothing: it takes no place and no
  /// gap.
  @MainActor public static func wallPlaces(_ heights: [Double], count: Double, gap: Double) throws -> WallPlaces {
    try Helpers.call("wallPlaces", .value(heights), .value(count), .value(gap))
  }

  /// Says in the console where the page's tools and the profile's disagree. A wrong name is the
  /// builder's to fix, so it is never said to the visitor.
  @MainActor public static func warnPageToolMismatch(_ declared: [String], handled: [String]) throws {
    try Helpers.call("warnPageToolMismatch", .value(declared), .value(handled))
  }

  /// Marks a decision's failure with the trace records it left, for the page's inspector.
  @MainActor public static func withFailedTraces(_ err: JSONValue, traces: [Wire.TraceRecord]) throws -> JSONValue {
    try Helpers.call("withFailedTraces", .value(err), .value(traces))
  }

  /// The object with `key` set, or dropped when the value is empty. An optional field left empty isn't sent.
  @MainActor public static func withField(_ row: JSONObject, key: String, value: JSONValue) throws -> JSONObject {
    try Helpers.call("withField", .value(row), .value(key), .value(value))
  }

  /// A reply's blocks with one call for each item its calls drew for the person, where the first of
  /// them stands. A call that failed reads as still at work while the reply goes on, since the next
  /// may draw the item, and its row keeps its place; when the reply ends with none that did, the last
  /// one shows that it failed.
  @MainActor public static func withOneCallPerItem(_ blocks: [Wire.TranscriptBlock], streaming: Bool) throws -> [Wire.TranscriptBlock] {
    try Helpers.call("withOneCallPerItem", .value(blocks), .value(streaming))
  }

  /// A formatted number with its unit: symbols sit close (21°C, 35%), words stand apart (320 m).
  @MainActor public static func withUnit(_ number: String, unit: String? = nil) throws -> String {
    try Helpers.call("withUnit", .value(number), .optional(unit))
  }

  /// Wall-clock duration, matching Seance's builder-trace formatter: "<0.1ms", "0.4ms", "850ms", "3.2s", "12s", "1m 5s".
  @MainActor public static func workDuration(_ durationMs: Double) throws -> String {
    try Helpers.call("workDuration", .filled("words"), .value(durationMs))
  }

  /// Working while streaming; worked after, when it has a duration or steps; else nothing to show.
  /// With `shown: false` (`ChatTranscriptProps.showWorkStatus`), only a reply whose steps fold under
  /// the status (`folds`) has one, as the fold's trigger, without its time.
  @MainActor public static func workStatus(streaming: Bool, hasSteps: Bool, elapsedMs: Double? = nil, shown: Bool? = nil, folds: Bool? = nil) throws -> WorkStatus? {
    try Helpers.call("workStatus", .fields(["streaming": .value(streaming), "hasSteps": .value(hasSteps), "elapsedMs": .optional(elapsedMs), "shown": .optional(shown), "folds": .optional(folds)]))
  }

  /// "Working for 12s" while streaming (when the start is known), "Worked for 3.2s" after.
  @MainActor public static func workStatusLabel(_ status: WorkStatus?) throws -> String {
    try Helpers.call("workStatusLabel", .filled("words"), .value(status))
  }

  /// What the working pill says: what the reply does and, once it is timed, for how long.
  @MainActor public static func workingWords(_ said: WorkingWordsSaid) throws -> String {
    try Helpers.call("workingWords", .value(said), .filled("words"))
  }
}

extension Client {
  @MainActor public static var askScaleStops: Double {
    get throws { try Helpers.value("ASK_SCALE_STOPS") }
  }

  @MainActor public static var inputLevelGain: Double {
    get throws { try Helpers.value("INPUT_LEVEL_GAIN") }
  }

  @MainActor public static var composerShortcuts: ComposerShortcuts {
    get throws { try Helpers.value("COMPOSER_SHORTCUTS") }
  }

  @MainActor public static var maxBatchInputs: Double {
    get throws { try Helpers.value("MAX_BATCH_INPUTS") }
  }

  @MainActor public static var hostToolKinds: [HostToolViewKind] {
    get throws { try Helpers.value("HOST_TOOL_KINDS") }
  }

  @MainActor public static var iphoneBargeInRms: Double {
    get throws { try Helpers.value("IPHONE_BARGE_IN_RMS") }
  }

  @MainActor public static var oauthChannel: String {
    get throws { try Helpers.value("OAUTH_CHANNEL") }
  }

  @MainActor public static var maxRows: Double {
    get throws { try Helpers.value("MAX_ROWS") }
  }

  @MainActor public static var dotFloats: Double {
    get throws { try Helpers.value("DOT_FLOATS") }
  }

  @MainActor public static var frameSlot: Double {
    get throws { try Helpers.value("FRAME_SLOT") }
  }

  @MainActor public static var matchesShown: Double {
    get throws { try Helpers.value("MATCHES_SHOWN") }
  }

  @MainActor public static var segmentFloats: Double {
    get throws { try Helpers.value("SEGMENT_FLOATS") }
  }

  @MainActor public static var oldestWireVersion: Double {
    get throws { try Helpers.value("OLDEST_WIRE_VERSION") }
  }

  @MainActor public static var wireVersion: Double {
    get throws { try Helpers.value("WIRE_VERSION") }
  }

  @MainActor public static var wireVersionHeader: String {
    get throws { try Helpers.value("WIRE_VERSION_HEADER") }
  }

  @MainActor public static var traceSearchOperators: TraceSearchOperators {
    get throws { try Helpers.value("TRACE_SEARCH_OPERATORS") }
  }

  @MainActor public static var traceTextField: String {
    get throws { try Helpers.value("TRACE_TEXT_FIELD") }
  }

  @MainActor public static var anotherDeviceReadEveryMs: Double {
    get throws { try Helpers.value("ANOTHER_DEVICE_READ_EVERY_MS") }
  }

  @MainActor public static var imageAccept: String {
    get throws { try Helpers.value("IMAGE_ACCEPT") }
  }

  @MainActor public static var qrEyeSpan: Double {
    get throws { try Helpers.value("QR_EYE_SPAN") }
  }

  @MainActor public static var inkWaveBarCount: Double {
    get throws { try Helpers.value("INK_WAVE_BAR_COUNT") }
  }

  @MainActor public static var inkWaveHeroBarCount: Double {
    get throws { try Helpers.value("INK_WAVE_HERO_BAR_COUNT") }
  }

  @MainActor public static var defaultToolLabelCase: String {
    get throws { try Helpers.value("DEFAULT_TOOL_LABEL_CASE") }
  }

  @MainActor public static var workingHoldMs: Double {
    get throws { try Helpers.value("WORKING_HOLD_MS") }
  }

  @MainActor public static var quietWaitMs: Double {
    get throws { try Helpers.value("QUIET_WAIT_MS") }
  }
}
