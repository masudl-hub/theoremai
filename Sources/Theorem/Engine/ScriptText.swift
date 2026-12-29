import Foundation
import JavaScriptCore

/// Text and JSON across the border. JavaScript's text may hold half of a surrogate pair, which
/// Swift's has no place for and `JSONDecoder` refuses; here it becomes U+FFFD, as in a browser's
/// own UTF-8.
enum ScriptText {
  static func read(_ value: JSValue) -> String {
    guard let string = JSValueToStringCopy(value.context.jsGlobalContextRef, value.jsValueRef, nil)
    else { return "" }
    defer { JSStringRelease(string) }
    return read(string)
  }

  static func read(_ string: JSStringRef) -> String {
    let units = UnsafeBufferPointer(
      start: JSStringGetCharactersPtr(string), count: JSStringGetLength(string))
    return String(decoding: units, as: UTF16.self)
  }

  /// The JSON of a value, or nil when it has none. A throw of its `toJSON`, and a value that holds
  /// itself, come back in `error`.
  static func json(of value: JSValue, error: inout JSValueRef?) -> Data? {
    let context = value.context.jsGlobalContextRef
    guard let string = JSValueCreateJSONString(context, value.jsValueRef, 0, &error) else {
      return nil
    }
    defer { JSStringRelease(string) }
    let room = JSStringGetMaximumUTF8CStringSize(string)
    var data = Data(count: room)
    let count = data.withUnsafeMutableBytes { bytes in
      JSStringGetUTF8CString(string, bytes.bindMemory(to: CChar.self).baseAddress, room)
    }
    // why: The count has the NUL at the end in it.
    data.count = max(0, count - 1)
    repairSurrogates(in: &data)
    return data
  }

  /// `JSON.stringify` escapes a surrogate only when it has no pair, so each such escape is one to
  /// replace.
  static func repairSurrogates(in json: inout Data) {
    json.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
      guard let base = bytes.baseAddress else { return }
      let end = bytes.count
      var at = 0
      while at < end, let found = memchr(base + at, 0x5C, end - at) {
        at = UnsafeRawPointer(found) - UnsafeRawPointer(base)
        guard at + 5 < end, bytes[at + 1] == UInt8(ascii: "u") else {
          at += 2
          continue
        }
        let isSurrogate =
          bytes[at + 2] | 0x20 == UInt8(ascii: "d") && !(0x30...0x37).contains(bytes[at + 3])
        if isSurrogate { memcpy(base + at + 2, "fffd", 4) }
        at += 6
      }
    }
  }

  /// The value that JSON stands for, or nil when it is no JSON.
  static func parse(_ json: Data, in context: JSContext) -> JSValue? {
    let units = Array(String(decoding: json, as: UTF8.self).utf16)
    guard let string = JSStringCreateWithCharacters(units, units.count) else { return nil }
    defer { JSStringRelease(string) }
    guard let value = JSValueMakeFromJSONString(context.jsGlobalContextRef, string) else {
      return nil
    }
    return JSValue(jsValueRef: value, in: context)
  }

  static func value(_ text: String, in context: JSContext) -> JSValue {
    let units = Array(text.utf16)
    let string = JSStringCreateWithCharacters(units, units.count)
    defer { if let string { JSStringRelease(string) } }
    return JSValue(jsValueRef: JSValueMakeString(context.jsGlobalContextRef, string), in: context)
  }
}

/// Bytes across the border, always as a copy.
enum ScriptBytes {
  static func value(_ data: Data, in context: JSContext) -> JSValue {
    let bytes = UnsafeMutableRawPointer.allocate(byteCount: max(data.count, 1), alignment: 16)
    data.withUnsafeBytes { source in
      if let start = source.baseAddress { bytes.copyMemory(from: start, byteCount: data.count) }
    }
    let free: JSTypedArrayBytesDeallocator = { bytes, _ in bytes?.deallocate() }
    let buffer = JSObjectMakeArrayBufferWithBytesNoCopy(
      context.jsGlobalContextRef, bytes, data.count, free, nil, nil)
    return JSValue(jsValueRef: buffer, in: context)
  }

  /// The bytes of an `ArrayBuffer` or of a view of one; nil for any other value.
  static func read(_ value: JSValue) -> Data? {
    let context = value.context.jsGlobalContextRef
    let type = JSValueGetTypedArrayType(context, value.jsValueRef, nil)
    guard type != kJSTypedArrayTypeNone,
      let object = JSValueToObject(context, value.jsValueRef, nil)
    else { return nil }
    if type == kJSTypedArrayTypeArrayBuffer {
      let count = JSObjectGetArrayBufferByteLength(context, object, nil)
      guard count > 0, let start = JSObjectGetArrayBufferBytesPtr(context, object, nil) else {
        return Data()
      }
      return Data(bytes: start, count: count)
    }
    // why: The pointer is that of the whole buffer, not of the view.
    let count = JSObjectGetTypedArrayByteLength(context, object, nil)
    let offset = JSObjectGetTypedArrayByteOffset(context, object, nil)
    guard count > 0,
      let buffer = JSObjectGetTypedArrayBuffer(context, object, nil),
      let start = JSObjectGetArrayBufferBytesPtr(context, buffer, nil)
    else { return Data() }
    return Data(bytes: start + offset, count: count)
  }

  static func samples(_ value: JSValue) -> [Float] {
    guard let data = read(value) else { return [] }
    return [Float](unsafeUninitializedCapacity: data.count / 4) { room, count in
      count = data.copyBytes(to: room) / 4
    }
  }

  static func value(_ samples: [Float], in context: JSContext) -> JSValue {
    value(samples.withUnsafeBytes { Data($0) }, in: context)
  }
}
