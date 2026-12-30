import Foundation

/// One argument of a function of the core.
enum HelperArgument: Encodable, Sendable {
  /// Nil goes as `null`.
  case value(any Encodable & Sendable)
  /// Nil goes as no argument at all.
  case optional((any Encodable & Sendable)?)
  case fields([String: HelperArgument])
  /// What the core fills in from the app's labels.
  case filled(String)

  private struct Key: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }
    init(_ name: String) { stringValue = name }
    init?(stringValue: String) { self.init(stringValue) }
    init?(intValue: Int) { nil }
  }

  func encode(to encoder: any Encoder) throws {
    switch self {
    case .value(let value), .optional(.some(let value)):
      var container = encoder.singleValueContainer()
      try container.encode(value)
    case .optional(nil): try Self.mark("undefined", to: encoder)
    case .filled(let name): try Self.mark(name, to: encoder)
    case .fields(let fields):
      var container = encoder.container(keyedBy: Key.self)
      for (name, field) in fields {
        if case .optional(nil) = field { continue }
        try container.encode(field, forKey: Key(name))
      }
    }
  }

  private static func mark(_ name: String, to encoder: any Encoder) throws {
    var container = encoder.container(keyedBy: Key.self)
    try container.encode(name, forKey: Key("$theorem"))
  }

  static func list(_ arguments: [HelperArgument]) throws -> Data {
    try CoreCoding.encode(arguments)
  }
}

/// The functions and constants of the core that `ClientTypes.swift` has a Swift form of.
enum Helpers {
  @MainActor private static var made: MainEngine?
  @MainActor private static var values: [String: CoreValue] = [:]
  private static let marker = Data("\"$theorem\"".utf8)

  /// The engine for functions that answer at once. It has the app's words.
  @MainActor static func engine() throws -> MainEngine {
    if let made { return made }
    let engine = try MainEngine(report: CoreLog.report, prepare: ScriptFiles.prepare)
    made = engine
    try TheoremLabels.shared.take(from: engine)
    return engine
  }

  /// The engine for functions that take their time, so that the main thread does not.
  static let background: Engine = {
    let host = CoreHost(
      baseURL: URL(string: "https://app.invalid/")!, report: CoreLog.report,
      prepare: ScriptFiles.prepare)
    return Engine(host)
  }()

  @MainActor private static func answer(
    _ name: String, _ arguments: [HelperArgument]
  ) throws -> CoreValue {
    try ClientError.from { try engine().call("helper", with: request(name, arguments)) }
  }

  private static func request(
    _ name: String, _ arguments: [HelperArgument]
  ) throws -> [CoreArgument] {
    let list = try HelperArgument.list(arguments)
    let isMarked = list.range(of: marker) != nil
    return [try .value(name), .json(list), try .value(isMarked)]
  }

  @MainActor static func call<Answer: Decodable>(
    _ name: String, _ arguments: HelperArgument...
  ) throws -> Answer {
    try answer(name, arguments).decode()
  }

  @MainActor static func call(_ name: String, _ arguments: HelperArgument...) throws {
    _ = try answer(name, arguments)
  }

  @MainActor static func later<Answer: Decodable & Sendable>(
    _ name: String, _ arguments: HelperArgument...
  ) async throws -> Answer {
    TheoremLabels.shared.follow(background)
    return try await answerLater(name, arguments)
  }

  /// Off the main thread, since the records of a long trace take long to write and to read too.
  private nonisolated static func answerLater<Answer: Decodable & Sendable>(
    _ name: String, _ arguments: [HelperArgument]
  ) async throws -> Answer {
    let request = try request(name, arguments)
    return try await ClientError.from {
      try await background.call("helper", with: request)
    }.decode()
  }

  @MainActor static func value<Value: Decodable>(_ name: String) throws -> Value {
    if let known = values[name] { return try known.decode() }
    let read = try ClientError.from { try engine().call("value", .value(name)) }
    values[name] = read
    return try read.decode()
  }
}
