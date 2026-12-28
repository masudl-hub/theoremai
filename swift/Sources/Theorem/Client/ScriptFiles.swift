import Foundation
import JavaScriptCore

/// What the package adds to each engine before the core loads: `theoremFiles`, the files that Swift
/// and the core give each other (`swift/core/files.ts`), and base64 at native speed.
enum ScriptFiles {
  @Sendable static func prepare(_ context: JSContext) throws {
    let open: @convention(block) (String) -> JSValue? = { id in
      guard let context = JSContext.current() else { return nil }
      guard let file = HeldFiles.shared.find(id) else { return JSValue(nullIn: context) }
      return object(for: file, in: context)
    }
    let keep: @convention(block) (JSValue) -> String = { bytes in
      let file = HeldFile(ScriptBytes.read(bytes) ?? Data())
      HeldFiles.shared.send(file)
      return file.id
    }
    let sent: @convention(block) (String) -> Void = { id in
      if let file = HeldFiles.shared.find(id) { HeldFiles.shared.send(file) }
    }
    let files = JSValue(newObjectIn: context)
    files?.setObject(open, forKeyedSubscript: "open" as NSString)
    files?.setObject(keep, forKeyedSubscript: "keep" as NSString)
    files?.setObject(sent, forKeyedSubscript: "sent" as NSString)
    context.setObject(files, forKeyedSubscript: "theoremFiles" as NSString)

    let base64: @convention(block) (JSValue) -> String = { bytes in
      (ScriptBytes.read(bytes) ?? Data()).base64EncodedString()
    }
    let define = context.evaluateScript(
      """
      (encode) => {
        if (Uint8Array.prototype.toBase64) return;
        const value = function toBase64() { return encode(this); };
        Object.defineProperty(Uint8Array.prototype, 'toBase64', { value, configurable: true });
      }
      """)
    define?.call(withArguments: [JSValue(object: base64, in: context) as Any])
  }

  /// The file as the core holds it. The engine lets the bytes go with the object.
  private static func object(for file: HeldFile, in context: JSContext) -> JSValue? {
    let read: @convention(block) (Double, Double) -> JSValue? = { from, to in
      guard let context = JSContext.current() else { return nil }
      let count = Double(file.data.count)
      let start = Int(min(max(from.isNaN ? 0 : from, 0), count))
      let end = max(start, Int(min(max(to.isNaN ? 0 : to, 0), count)))
      let first = file.data.startIndex
      return ScriptBytes.value(file.data[(first + start)..<(first + end)], in: context)
    }
    let object = JSValue(newObjectIn: context)
    object?.setObject(file.data.count, forKeyedSubscript: "size" as NSString)
    object?.setObject(read, forKeyedSubscript: "read" as NSString)
    return object
  }
}
