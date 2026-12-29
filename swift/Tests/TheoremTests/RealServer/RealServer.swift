import Foundation
import TheoremWire

@testable import Theorem

/// The scripted Theorem host of `tests/real-server`, in a process of its own, and what the web
/// client came to in each case it played there. The host ends with this process, which holds its
/// standard input open.
struct RealServer: Sendable {
  let url: URL
  /// What each case came to on the web, by its name.
  let web: [String: JSONValue]
  /// What the web client itself did wrong.
  let faults: [String]

  static let shared = Task { try await RealServer() }

  private static let root = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "../../../..").standardizedFileURL
  private static let folder = root.appending(path: "tests/real-server")

  /// Where Deno is, if this machine has it.
  private static let deno: URL? = {
    let path = ProcessInfo.processInfo.environment["PATH"] ?? ""
    return (path.split(separator: ":").map(String.init) + ["/opt/homebrew/bin", "/usr/local/bin"])
      .map { URL(filePath: $0).appending(path: "deno") }
      .first { FileManager.default.isExecutableFile(atPath: $0.path) }
  }()

  /// The Swift package can be apart from the repo, and then it has no host to run. In the repo, a
  /// machine without Deno fails these tests: a run that leaves them out must not look like a pass.
  static var isHere: Bool {
    FileManager.default.fileExists(atPath: folder.appending(path: "run.ts").path)
  }

  /// Runs a script of the repo to its end, and gives its exit status and what it said.
  static func run(_ arguments: [String]) async throws -> (status: Int32, said: String) {
    guard let deno else { throw Late(what: "Deno, which this test needs") }
    let process = Process()
    let output = Pipe()
    process.executableURL = deno
    process.currentDirectoryURL = root
    process.arguments = arguments
    process.standardError = output
    // The script starts Deno too, and an app such as Xcode has a PATH that leaves it out.
    var environment = ProcessInfo.processInfo.environment
    environment["PATH", default: ""] += ":\(deno.deletingLastPathComponent().path)"
    process.environment = environment
    try process.run()
    let said = try output.fileHandleForReading.readToEnd() ?? Data()
    process.waitUntilExit()
    return (process.terminationStatus, String(decoding: said, as: UTF8.self))
  }

  static func cases() throws -> [RealCase] {
    guard isHere else { return [] }
    let data = try Data(contentsOf: folder.appending(path: "cases.json"))
    return try JSONDecoder().decode([JSONValue].self, from: data).map(RealCase.init)
  }

  private init() async throws {
    guard let deno = Self.deno else { throw Late(what: "Deno, which these tests need") }
    let process = Process()
    let (input, output) = (Pipe(), Pipe())
    process.executableURL = deno
    process.currentDirectoryURL = Self.root
    process.arguments = [
      "run", "--allow-read", "--allow-env", "--allow-sys", "--allow-net=127.0.0.1",
      "tests/real-server/run.ts",
    ]
    (process.standardInput, process.standardOutput) = (input, output)
    try process.run()
    var lines = output.fileHandleForReading.bytes.lines.makeAsyncIterator()
    guard let line = try await lines.next() else { throw Late(what: "the scripted host") }
    let said = try JSONDecoder().decode(JSONValue.self, from: Data(line.utf8))
    guard let url = said["url"]?.string.flatMap(URL.init(string:)) else {
      throw Late(what: "the address of the scripted host")
    }
    self.url = url
    web = (said["web"]?.object ?? [:]).dictionary
    faults = (said["faults"]?.array ?? []).compactMap(\.string)
  }
}

/// One case of `cases.json`, which both clients play.
struct RealCase: Sendable, CustomStringConvertible {
  let fields: JSONValue
  init(_ fields: JSONValue) { self.fields = fields }

  var name: String { fields["name"]?.string ?? "" }
  var kind: String { fields["kind"]?.string ?? "chat" }
  var part: String { fields["part"]?.string ?? "" }
  var steps: [JSONValue] { fields["steps"]?.array ?? [] }
  var files: [ClientFile] {
    (fields["files"]?.array ?? []).map { file in
      ClientFile(
        data: Data(base64Encoded: file["data"]?.string ?? "") ?? Data(),
        name: file["name"]?.string ?? "", type: file["type"]?.string ?? "")
    }
  }
  var description: String { name }
}
