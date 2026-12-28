import Foundation
import TheoremWire
import os

/// Why the client core refused a call, or could not make it.
public struct ClientError: LocalizedError, Hashable, Sendable {
  /// The JavaScript name of the error, such as `TheoremStreamError` or `AbortError`.
  public var name: String
  /// For the developer. `publicMessage` is for the person.
  public var message: String
  /// What failed, when the core or the host says it.
  public var kind: Wire.FailureKind?
  /// The host's own words for the person.
  public var publicMessage: String?
  public var stack: String

  public var errorDescription: String? { publicMessage ?? message }

  /// The connection or the controller was closed first.
  public var isClosed: Bool { CoreError(name: name, message: message).isShutDown }

  init(_ error: CoreError) {
    struct Fields: Decodable {
      var kind: Wire.FailureKind?
      var publicMessage: String?
    }
    let fields = error.fields.flatMap { try? CoreCoding.decoder.decode(Fields.self, from: $0) }
    (name, message, stack) = (error.name, error.message, error.stack)
    (kind, publicMessage) = (fields?.kind, fields?.publicMessage)
  }

  static func from<Value>(_ run: () throws -> Value) throws -> Value {
    do { return try run() } catch let error as CoreError { throw ClientError(error) }
  }

  static func from<Value: Sendable>(
    isolation: isolated (any Actor)? = #isolation, _ run: () async throws -> Value
  ) async throws -> Value {
    do { return try await run() } catch let error as CoreError { throw ClientError(error) }
  }
}

/// Where the package says what it cannot say to the app.
enum CoreLog {
  private static let logger = Logger(subsystem: "dev.theorem", category: "client")

  @Sendable static func report(_ report: CoreReport) {
    switch report {
    case .log(.debug, let text): logger.debug("\(text, privacy: .private)")
    case .log(.info, let text): logger.info("\(text, privacy: .private)")
    case .log(.warn, let text): logger.warning("\(text, privacy: .private)")
    case .log(.error, let text): logger.error("\(text, privacy: .private)")
    case .uncaught(let text): logger.fault("\(text, privacy: .private)")
    }
  }
}
