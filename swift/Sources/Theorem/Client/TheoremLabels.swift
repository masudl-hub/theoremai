import Foundation
import Observation
import TheoremWire

/// The words of the screens. An app gives its own, in as many languages as it has; what it leaves
/// out reads as Theorem ships it.
///
///     try TheoremLabels.shared.use(["en": [.astryxChatSendButtonSend: "Send it"]])
@MainActor @Observable public final class TheoremLabels {
  public static let shared = TheoremLabels()

  /// An app's words, by BCP 47 locale, such as `en` or `en-GB`. The most exact locale wins.
  public typealias Table = [String: [LabelKey: String]]

  private struct Settings: Encodable, Sendable {
    var locale: String
    var labels: [String: [String: String]] = [:]
    var toolLabelCase = Client.ToolLabelCase.asWritten
  }

  private final class Follower {
    weak var engine: Engine?
    init(_ engine: Engine) { self.engine = engine }
  }

  /// How a tool's activity reads where the screens show it.
  public var toolLabelCase: Client.ToolLabelCase {
    get { settings.toolLabelCase }
    set {
      guard newValue != settings.toolLabelCase else { return }
      settings.toolLabelCase = newValue
      for follower in followers { if let engine = follower.engine { send(to: engine) } }
    }
  }
  public var locale: Locale { Locale(identifier: settings.locale) }

  private var settings: Settings
  private var lines: [String: String]?
  @ObservationIgnored private var filled: [Filled: String] = [:]
  @ObservationIgnored private var followers: [Follower] = []

  private struct Filled: Hashable {
    var key: LabelKey
    var values: [String: JSONValue]
  }

  private init() {
    settings = Settings(locale: Locale.current.identifier(.bcp47))
  }

  /// Takes the app's words, and its language when `locale` is given. It throws, and changes nothing,
  /// for a locale or a message that does not read.
  public func use(_ labels: Table, locale: Locale? = nil) throws {
    var next = Settings(locale: locale?.identifier(.bcp47) ?? settings.locale, toolLabelCase: settings.toolLabelCase)
    for (tag, table) in labels {
      next.labels[tag] = Dictionary(uniqueKeysWithValues: table.map { ($0.rawValue, $1) })
    }
    let engine = try Helpers.engine()
    let read = try Self.set(next, in: engine)
    (settings, lines) = (next, read)
    filled = [:]
    for follower in followers { if let engine = follower.engine { send(to: engine) } }
  }

  /// The line `key` as it is written.
  public func text(_ key: LabelKey) -> String {
    if lines == nil { _ = try? Helpers.engine() }
    return lines?[key.rawValue] ?? key.rawValue
  }

  /// The line `key` with its values filled in, by the rules of the language for numbers and plurals.
  public func text(_ key: LabelKey, _ values: [String: JSONValue]) -> String {
    // why: Reading `lines` has a view that shows this line follow a change of the words.
    let line = text(key)
    let asked = Filled(key: key, values: values)
    if let known = filled[asked] { return known }
    guard
      let made = try? Helpers.engine().call("text", .value(key.rawValue), .value(values))
        .decode(String.self)
    else { return line }
    if filled.count >= 2_000 { filled.removeAll(keepingCapacity: true) }
    filled[asked] = made
    return made
  }

  /// Gives the engine for helper functions the words it starts with.
  func take(from engine: MainEngine) throws {
    lines = try Self.set(settings, in: engine)
  }

  /// Has the engine use these words, now and after each change.
  func follow(_ engine: Engine) {
    guard !followers.contains(where: { $0.engine === engine }) else { return }
    followers = followers.filter { $0.engine != nil } + [Follower(engine)]
    send(to: engine)
  }

  private static func set(_ settings: Settings, in engine: MainEngine) throws -> [String: String] {
    try ClientError.from { try engine.call("setWords", .value(settings)).decode() }
  }

  private func send(to engine: Engine) {
    guard let settings = try? CoreArgument.value(settings) else { return }
    engine.send("setWords", settings)
  }
}
