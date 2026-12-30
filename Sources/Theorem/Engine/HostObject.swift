import Foundation
import JavaScriptCore

/// Native work that the core started and can stop.
protocol HostedWork {
  func stop()
}

/// One piece of native work, and the core's functions that hear of it.
///
/// `Core` holds it from the start until its last event, a stop or the shutdown, so the functions
/// live no longer than that.
private final class Hosted<Native>: HostedWork {
  let events: JSValue
  var native: Native?
  /// The pieces of a sound that were neither stopped nor told to be over.
  var playing: Set<Int> = []
  /// The camera's flips that were not answered yet.
  var flips: [Int] = []
  private let end: (Native) -> Void

  init(_ events: JSValue, end: @escaping (Native) -> Void) {
    self.events = events
    self.end = end
  }

  func stop() {
    if let native { end(native) }
    native = nil
  }
}

/// The global `theoremHost`, as `swift/core/host.ts` has it.
extension Core {
  func hostObject(in context: JSContext) -> JSValue {
    let object: JSValue = JSValue(newObjectIn: context)
    func set(_ name: String, _ value: Any) {
      object.setObject(value, forKeyedSubscript: name as NSString)
    }
    func method(_ name: String, _ run: @escaping (Core, Arguments) throws -> JSValue?) {
      set(name, function { core, values in try run(core, Arguments(values: values)) })
    }
    set("baseUrl", host.baseURL.absoluteString)
    method("now") { core, _ in JSValue(double: Core.now(), in: core.context) }
    method("setAlarm") { core, given in
      core.setAlarm(after: given.number(0) ?? 0, try given.value(1))
      return nil
    }
    method("randomBytes") { core, given in
      try core.value(of: .bytes(Core.randomBytes(given.number(0) ?? 0)))
    }
    method("log") { core, given in
      core.host.report(.log(.init(rawValue: given.text(0)) ?? .info, given.text(1)))
      return nil
    }
    method("uncaught") { core, given in
      core.host.report(.uncaught(given.text(0)))
      return nil
    }
    method("fetch") { try $0.fetch($1) }
    method("openSocket") { try $0.openSocket($1) }
    method("openSound") { try $0.openSound($1) }
    method("openMicrophone") { try $0.openMicrophone($1) }
    method("openCamera") { try $0.openCamera($1) }
    return object
  }

  private static func randomBytes(_ count: Double) throws -> Data {
    guard count >= 0, count <= 0x1p24 else {
      throw CoreError(name: "RangeError", message: "\(count) is not a count of random bytes")
    }
    var data = Data(count: Int(count))
    let status = data.withUnsafeMutableBytes { bytes in
      bytes.baseAddress.map { SecRandomCopyBytes(kSecRandomDefault, bytes.count, $0) } ?? 0
    }
    guard status == errSecSuccess else {
      throw CoreError(name: "Error", message: "The system gave no random bytes: \(status)")
    }
    return data
  }

  /// Starts native work whose events go to the core's `events`, each in a turn of its own, and none
  /// after the one for which `isLast` is true.
  private func start<Native, Event: Sendable>(
    _ id: Int, _ events: JSValue,
    _ open: (@escaping @Sendable (Event) -> Void) -> Native,
    end: @escaping (Native) -> Void,
    isLast: @escaping @Sendable (Event) -> Bool,
    tell: @escaping @Sendable (Core, Event) -> (name: String, arguments: [JSValue])?
  ) {
    let work = Hosted<Native>(events, end: end)
    hold(work, as: id)
    work.native = open { [weak self, queue] event in
      queue.async { [weak self] in
        guard let self, let work = self.work(id) as? Hosted<Native> else { return }
        if isLast(event) { self.letGo(id) }
        guard let (name, arguments) = tell(self, event) else { return }
        self.tell(work.events.objectForKeyedSubscript(name), on: work.events, with: arguments)
      }
    }
  }

  private func stop(_ id: Int) {
    let work = work(id)
    letGo(id)
    work?.stop()
  }

  private func native<Native>(_ id: Int, _ type: Native.Type) -> Native? {
    hosted(id, type)?.native
  }

  private func hosted<Native>(_ id: Int, _ type: Native.Type) -> Hosted<Native>? {
    work(id) as? Hosted<Native>
  }

  private func object(_ methods: [String: (Core, Arguments) throws -> JSValue?]) -> JSValue {
    let object: JSValue = JSValue(newObjectIn: context)
    for (name, run) in methods {
      let method = function { core, values in try run(core, Arguments(values: values)) }
      object.setObject(method, forKeyedSubscript: name as NSString)
    }
    return object
  }

  private func text(_ value: String) -> JSValue {
    context.map { ScriptText.value(value, in: $0) } ?? JSValue()
  }

  private func bytes(_ value: Data) -> JSValue {
    context.map { ScriptBytes.value(value, in: $0) } ?? JSValue()
  }

  private func samples(_ value: [Float]) -> JSValue {
    context.map { ScriptBytes.value(value, in: $0) } ?? JSValue()
  }

  // MARK: Network

  private func fetch(_ given: Arguments) throws -> JSValue? {
    guard let network = host.network else { throw Core.hasNo("network") }
    let request = try given.request(0)
    let id = takeId()
    start(
      id, try given.value(1), { network.fetch(request, tell: $0) }, end: { $0.stop() },
      isLast: { event in
        switch event {
        case .end, .fail: true
        case .head, .chunk: false
        }
      },
      tell: { core, event in
        switch event {
        case .head(let head): ("head", [core.value(of: head)])
        case .chunk(let data): ("chunk", [core.bytes(data)])
        case .end: ("end", [])
        case .fail(let message): ("fail", [core.text(message)])
        }
      })
    return object([
      "stop": { core, _ in
        core.stop(id)
        return nil
      }
    ])
  }

  private func value(of head: ResponseHead) -> JSValue {
    let object: JSValue = JSValue(newObjectIn: context)
    let headers: JSValue = JSValue(newArrayIn: context)
    for (at, header) in head.headers.enumerated() {
      let pair: JSValue = JSValue(newArrayIn: context)
      pair.setObject(text(header.name), atIndexedSubscript: 0)
      pair.setObject(text(header.value), atIndexedSubscript: 1)
      headers.setObject(pair, atIndexedSubscript: at)
    }
    object.setObject(number(head.status), forKeyedSubscript: "status" as NSString)
    object.setObject(text(head.statusText), forKeyedSubscript: "statusText" as NSString)
    object.setObject(headers, forKeyedSubscript: "headers" as NSString)
    object.setObject(text(head.url), forKeyedSubscript: "url" as NSString)
    return object
  }

  private func openSocket(_ given: Arguments) throws -> JSValue? {
    guard let network = host.network else { throw Core.hasNo("network") }
    let (url, protocols) = (given.text(0), try given.texts(1))
    let id = takeId()
    start(
      id, try given.value(2), { network.openSocket(url: url, protocols: protocols, tell: $0) },
      end: { $0.drop() },
      isLast: { if case .closed = $0 { true } else { false } },
      tell: { core, event in
        switch event {
        case .opened(let name): ("opened", [core.text(name)])
        case .text(let message): ("text", [core.text(message)])
        case .bytes(let message): ("bytes", [core.bytes(message)])
        case .closed(let code, let reason, let clean):
          (
            "closed",
            [core.number(code), core.text(reason), JSValue(bool: clean, in: core.context)]
          )
        }
      })
    let socket = (any HostSocket).self
    return object([
      "sendText": { core, given in
        core.native(id, socket)?.send(given.text(0))
        return nil
      },
      "sendBytes": { core, given in
        core.native(id, socket)?.send(try given.bytes(0))
        return nil
      },
      "close": { core, given in
        core.native(id, socket)?.close(code: given.number(0).map { Int($0) }, reason: given.text(1))
        return nil
      },
    ])
  }

  // MARK: Sound

  private func openSound(_ given: Arguments) throws -> JSValue? {
    guard let audio = host.audio else { throw Core.hasNo("sound") }
    let sound = (any HostSound).self
    let id = takeId()
    start(
      id, try given.value(0), { audio.openSound(tell: $0) }, end: { $0.close() },
      isLast: { if case .refused = $0 { true } else { false } },
      tell: { core, event in
        switch event {
        case .opened(let rate): ("opened", [JSValue(double: rate, in: core.context)])
        case .refused(let why): ("refused", [core.text(why.name), core.text(why.message)])
        case .ended(let piece):
          // why: A piece may end while the core stops it.
          core.hosted(id, sound)?.playing.remove(piece).map { ("ended", [core.number($0)]) }
        }
      })
    return object([
      "time": { core, _ in
        JSValue(double: core.native(id, sound)?.time() ?? 0, in: core.context)
      },
      "play": { core, given in
        let piece = Int(given.number(0) ?? 0)
        core.hosted(id, sound)?.playing.insert(piece)
        core.native(id, sound)?.play(
          id: piece, samples: ScriptBytes.samples(try given.value(1)),
          sampleRate: given.number(2) ?? 0, at: given.number(3) ?? 0)
        return nil
      },
      "stopPlaying": { core, given in
        let piece = Int(given.number(0) ?? 0)
        core.hosted(id, sound)?.playing.remove(piece)
        core.native(id, sound)?.stopPlaying(id: piece)
        return nil
      },
      "close": { core, _ in
        core.stop(id)
        return nil
      },
    ])
  }

  private func openMicrophone(_ given: Arguments) throws -> JSValue? {
    guard let audio = host.audio else { throw Core.hasNo("microphone") }
    let settings = given.microphoneSettings(0)
    let id = takeId()
    start(
      id, try given.value(1), { audio.openMicrophone(settings, tell: $0) }, end: { $0.stop() },
      isLast: { if case .refused = $0 { true } else { false } },
      tell: { core, event in
        switch event {
        case .opened: ("opened", [])
        case .refused(let why): ("refused", [core.text(why.name), core.text(why.message)])
        case .heard(let heard): ("heard", [core.samples(heard)])
        }
      })
    return object([
      "stop": { core, _ in
        core.stop(id)
        return nil
      }
    ])
  }

  // MARK: Camera

  private func openCamera(_ given: Arguments) throws -> JSValue? {
    guard let cameras = host.cameras else { throw Core.hasNo("camera") }
    let settings = try given.cameraSettings(0)
    let camera = (any HostCamera).self
    let id = takeId()
    start(
      id, try given.value(1), { cameras.openCamera(settings, tell: $0) }, end: { $0.stop() },
      isLast: { if case .opened = $0 { false } else { true } },
      tell: { $0.told(of: $1) })
    return object([
      "stop": { core, _ in
        for flip in core.hosted(id, camera)?.flips ?? [] { core.letGo(flip) }
        core.stop(id)
        return nil
      },
      "flip": { core, given in
        guard let work = core.hosted(id, camera), let camera = work.native else {
          throw CoreError(name: "InvalidStateError", message: "The camera is not open")
        }
        let events = try given.value(0)
        let flip = core.takeId()
        work.flips = work.flips.filter { core.work($0) != nil } + [flip]
        core.start(
          flip, events, { camera.flip(tell: $0) }, end: {}, isLast: { _ in true },
          tell: { $0.told(of: $1) })
        return nil
      },
      "grab": { core, _ in
        guard let picture = core.native(id, camera)?.grab() else {
          return JSValue(nullIn: core.context)
        }
        let object: JSValue = JSValue(newObjectIn: core.context)
        func set(_ name: String, _ value: JSValue) {
          object.setObject(value, forKeyedSubscript: name as NSString)
        }
        set("data", core.text(picture.data.base64EncodedString()))
        set("mimeType", core.text(picture.mimeType))
        set("width", core.number(picture.width))
        set("height", core.number(picture.height))
        return object
      },
    ])
  }

  private func told(of event: CameraEvent) -> (name: String, arguments: [JSValue]) {
    switch event {
    case .opened(let facing): ("opened", [text(facing.rawValue)])
    case .refused(let why): ("refused", [text(why.name), text(why.message)])
    case .ended(let why): ("ended", [text(why.name), text(why.message)])
    }
  }

  private static func hasNo(_ what: String) -> CoreError {
    CoreError(name: "NotSupportedError", message: "This client core has no \(what)")
  }
}

/// What the core gave a host function.
struct Arguments {
  let values: [JSValue]

  func value(_ at: Int) throws -> JSValue {
    guard values.indices.contains(at) else {
      throw CoreError(name: "TypeError", message: "Argument \(at + 1) is missing")
    }
    return values[at]
  }

  func text(_ at: Int) -> String {
    values.indices.contains(at) ? ScriptText.read(values[at]) : ""
  }

  /// Nil for what is no finite number.
  func number(_ at: Int) -> Double? {
    guard values.indices.contains(at), values[at].isNumber else { return nil }
    let number = values[at].toDouble()
    return number.isFinite && abs(number) < 0x1p53 ? number : nil
  }

  func bytes(_ at: Int) throws -> Data {
    guard let bytes = ScriptBytes.read(try value(at)) else {
      throw CoreError(name: "TypeError", message: "Argument \(at + 1) is no ArrayBuffer")
    }
    return bytes
  }

  private static func items(_ list: JSValue) -> [JSValue] {
    guard list.isArray else { return [] }
    let count = Int(list.objectForKeyedSubscript("length").toInt32())
    return (0..<count).compactMap { list.objectAtIndexedSubscript($0) }
  }

  func texts(_ at: Int) throws -> [String] {
    Arguments.items(try value(at)).map(ScriptText.read)
  }

  func request(_ at: Int) throws -> HostRequest {
    let given = try value(at)
    func field(_ name: String) -> JSValue { given.objectForKeyedSubscript(name) }
    let body = field("body")
    let hasBody = !body.isNull && !body.isUndefined
    return HostRequest(
      url: ScriptText.read(field("url")),
      method: ScriptText.read(field("method")),
      headers: Arguments.items(field("headers")).map { pair in
        (
          ScriptText.read(pair.objectAtIndexedSubscript(0)),
          ScriptText.read(pair.objectAtIndexedSubscript(1))
        )
      },
      body: hasBody ? ScriptBytes.read(body) ?? Data(ScriptText.read(body).utf8) : nil,
      credentials: .init(rawValue: ScriptText.read(field("credentials"))) ?? .sameOrigin)
  }

  func cameraSettings(_ at: Int) throws -> CameraSettings {
    let given = try value(at)
    func field(_ name: String) -> JSValue { given.objectForKeyedSubscript(name) }
    func number(_ name: String, _ range: ClosedRange<Double>, else missing: Double) -> Double {
      let asked = field(name).isNumber ? field(name).toDouble() : missing
      return range.contains(asked) ? asked : missing
    }
    let plain = CameraSettings()
    return CameraSettings(
      facing: .init(rawValue: ScriptText.read(field("facing"))) ?? plain.facing,
      width: number("width", 1...16384, else: plain.width),
      height: number("height", 1...16384, else: plain.height),
      mimeType: field("mimeType").isString ? ScriptText.read(field("mimeType")) : plain.mimeType,
      quality: number("quality", 0...1, else: plain.quality))
  }

  /// `true` asks for all of them; an object may turn one off, also as `{ exact: false }`.
  func microphoneSettings(_ at: Int) -> MicrophoneSettings {
    guard values.indices.contains(at), values[at].isObject else { return MicrophoneSettings() }
    func isOn(_ name: String) -> Bool {
      var asked: JSValue = values[at].objectForKeyedSubscript(name)
      if asked.isObject {
        let exact: JSValue = asked.objectForKeyedSubscript("exact")
        asked = exact.isUndefined ? asked.objectForKeyedSubscript("ideal") : exact
      }
      return !asked.isBoolean || asked.toBool()
    }
    return MicrophoneSettings(
      echoCancellation: isOn("echoCancellation"), noiseSuppression: isOn("noiseSuppression"),
      autoGainControl: isOn("autoGainControl"))
  }
}
