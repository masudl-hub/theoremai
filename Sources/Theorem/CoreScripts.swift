import Foundation

/// The scripts of the client core, in the order JavaScriptCore runs them.
enum CoreScripts {
  static let all: [URL] = ["shims", "core"].map { name in
    guard
      let url = Bundle.module.url(forResource: name, withExtension: "js", subdirectory: "Core")
    else { preconditionFailure("the package has no Core/\(name).js: run `deno task swift:build`") }
    return url
  }
}
