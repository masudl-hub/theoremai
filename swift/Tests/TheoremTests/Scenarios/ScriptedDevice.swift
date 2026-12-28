import Foundation
import TheoremWire
import os

@testable import Theorem

/// The device and the relay of a scripted call: sockets, sound, a microphone and a camera that do
/// what the scenario says. It logs what the call asks of each, in the words of a trace.
final class ScriptedDevice: Sendable {
  typealias Settled = @Sendable (_ refusal: MediaRefusal?) -> Void

  private struct State {
    var log: [JSONValue] = []
    var waits: [String: [Settled]] = [:]
    var sockets: [Socket] = []
    var outputs = 0
    var cameras: [Camera] = []
    var isTalking: (@Sendable (MicrophoneEvent) -> Void)?
    var time = 0.0
  }
  private let state = OSAllocatedUnfairLock(initialState: State())
  /// What a scenario says of its device.
  private let set: JSONValue

  init(_ set: JSONValue?) { self.set = set ?? [:] }

  var log: [JSONValue] { state.withLock(\.log) }
  func note(_ entry: JSONValue) { state.withLock { $0.log.append(entry) } }

  /// Seconds since the call's world began.
  var time: Double {
    get { state.withLock(\.time) }
    set { state.withLock { $0.time = newValue } }
  }

  // MARK: What waits

  func wait(_ kind: String, _ settled: @escaping Settled) {
    state.withLock { $0.waits[kind, default: []].append(settled) }
  }

  func settle(_ kind: String, fail: String?) throws {
    let first = state.withLock { state in
      state.waits[kind]?.isEmpty == false ? state.waits[kind]?.removeFirst() : nil
    }
    guard let first else { throw Late(what: "a \(kind) that waits") }
    first(fail.map(Self.refusal))
  }

  /// Gives, refuses or holds back what a person or the system allows, as the scenario says.
  fileprivate func give(_ kind: String, _ settled: @escaping Settled) {
    if set[kind] == "waits" { return wait(kind, settled) }
    settled(set[kind]?["refused"]?.string.map(Self.refusal))
  }

  static func refusal(_ name: String) -> MediaRefusal {
    MediaRefusal(name: name, message: "refused: \(name)")
  }

  // MARK: The relay

  final class Socket: HostSocket {
    let nth: Int
    private let device: ScriptedDevice
    private let tell: @Sendable (SocketEvent) -> Void

    fileprivate init(
      _ nth: Int, _ device: ScriptedDevice, _ tell: @escaping @Sendable (SocketEvent) -> Void
    ) {
      (self.nth, self.device, self.tell) = (nth, device, tell)
    }

    private func note(_ name: String, _ value: JSONValue) {
      device.note(["socket": .double(Double(nth)), name: value])
    }
    func send(_ text: String) {
      note("sent", (try? CoreCoding.decode(JSONValue.self, from: Data(text.utf8))) ?? .string(text))
    }
    func send(_ bytes: Data) { note("sent", ["bytes": .string(bytes.base64EncodedString())]) }
    func close(code: Int?, reason: String) {
      var closed = JSONObject()
      if let code { closed["code"] = .double(Double(code)) }
      if !reason.isEmpty { closed["reason"] = .string(reason) }
      note("closed", .object(closed))
    }
    func drop() {}

    func play(_ relay: JSONValue) throws {
      if relay == "opens" { return tell(.opened(protocol: "")) }
      if let closes = relay["closes"] {
        let code = Int(closes["code"]?.number ?? 1006)
        return tell(.closed(code: code, reason: "", clean: closes["clean"] == true))
      }
      if let said = relay["says"]?.array {
        for one in said {
          tell(.text(String(decoding: try CoreCoding.encode(one), as: UTF8.self)))
        }
      } else if let text = relay["text"]?.string {
        tell(.text(text))
      } else if let bytes = relay["bytes"]?.string.flatMap({ Data(base64Encoded: $0) }) {
        tell(.bytes(bytes))
      } else {
        throw Late(what: "a way to play \(relay)")
      }
    }
  }

  func openSocket(
    _ url: String, _: [String], _ tell: @escaping @Sendable (SocketEvent) -> Void
  ) -> any HostSocket {
    let socket = state.withLock { state in
      let socket = Socket(state.sockets.count, self, tell)
      state.sockets.append(socket)
      return socket
    }
    note(["socket": .double(Double(socket.nth)), "opens": .string(url)])
    return socket
  }

  func socket(_ nth: Int?) throws -> Socket {
    let all = state.withLock(\.sockets)
    let at = nth ?? -1
    let place = at < 0 ? all.count + at : at
    guard all.indices.contains(place) else { throw Late(what: "a socket \(at)") }
    return all[place]
  }

  // MARK: The camera

  final class Camera: HostCamera {
    private struct State {
      var facing: CameraFacing
      var seen: CameraPicture?
    }
    let nth: Int
    private let device: ScriptedDevice
    private let state: OSAllocatedUnfairLock<State>

    fileprivate init(_ nth: Int, _ device: ScriptedDevice, _ facing: CameraFacing) {
      (self.nth, self.device) = (nth, device)
      state = OSAllocatedUnfairLock(initialState: State(facing: facing))
    }

    fileprivate func note(_ name: String) {
      device.note(["camera": .double(Double(nth)), name: true])
    }
    func stop() { note("stops") }
    func grab() -> CameraPicture? { state.withLock(\.seen) }
    func flip(tell: @escaping @Sendable (CameraEvent) -> Void) {
      note("flips")
      device.give("flip") { [state] refusal in
        if let refusal { return tell(.refused(refusal)) }
        tell(
          .opened(
            state.withLock {
              $0.facing = $0.facing.other
              return $0.facing
            }))
      }
    }
    func sees(_ picture: CameraPicture) { state.withLock { $0.seen = picture } }
  }

  func sees(_ picture: JSONValue) throws {
    guard let camera = state.withLock(\.cameras).last,
      let data = picture["data"]?.string.flatMap({ Data(base64Encoded: $0) })
    else { throw Late(what: "a camera that is on") }
    camera.sees(
      CameraPicture(
        data: data, mimeType: picture["mimeType"]?.string ?? "", width: 640, height: 480))
  }

  // MARK: The microphone

  /// One frame of the microphone that swings between `level` and `-level`.
  func speak(level: Double, samples: Int) {
    let hear = state.withLock(\.isTalking)
    hear?(.heard((0..<samples).map { Float($0 % 2 == 0 ? level : -level) }))
  }

  private struct Microphone: Running {
    let device: ScriptedDevice
    func stop() {
      device.state.withLock { $0.isTalking = nil }
      device.note(["microphone": "stops"])
    }
  }

  private struct Sound: HostSound {
    let nth: Double
    let since: Double
    let device: ScriptedDevice

    func time() -> Double { device.time - since }
    func play(id: Int, samples: [Float], sampleRate: Double, at: Double) {
      device.note([
        "output": .double(nth),
        "plays": [
          "at": .double(at), "duration": .double(Double(samples.count) / sampleRate),
          "samples": .double(Double(samples.count)),
        ],
      ])
    }
    func stopPlaying(id: Int) { device.note(["output": .double(nth), "stops": true]) }
    func close() { device.note(["output": .double(nth), "closes": true]) }
  }
}

extension ScriptedDevice: HostAudio, HostCameras {
  func openSound(tell: @escaping @Sendable (SoundEvent) -> Void) -> any HostSound {
    let nth = state.withLock { state in
      defer { state.outputs += 1 }
      return Double(state.outputs)
    }
    note(["output": .double(nth), "opens": "running"])
    tell(.opened(sampleRate: 48_000))
    return Sound(nth: nth, since: time, device: self)
  }

  func openMicrophone(
    _ settings: MicrophoneSettings, tell: @escaping @Sendable (MicrophoneEvent) -> Void
  ) -> any Running {
    note([
      "microphone": "opens",
      "asked": [
        "audio": [
          "channelCount": 1, "echoCancellation": .bool(settings.echoCancellation),
          "noiseSuppression": .bool(settings.noiseSuppression),
          "autoGainControl": .bool(settings.autoGainControl),
        ]
      ],
    ])
    give("microphone") { [state] refusal in
      if let refusal { return tell(.refused(refusal)) }
      state.withLock { $0.isTalking = tell }
      tell(.opened)
    }
    return Microphone(device: self)
  }

  func openCamera(
    _ settings: CameraSettings, tell: @escaping @Sendable (CameraEvent) -> Void
  ) -> any HostCamera {
    let camera = state.withLock { state in
      let camera = Camera(state.cameras.count, self, settings.facing)
      state.cameras.append(camera)
      return camera
    }
    camera.note("opens")
    give("camera") { refusal in tell(refusal.map { .refused($0) } ?? .opened(settings.facing)) }
    return camera
  }

  func shutDown() {}
}
