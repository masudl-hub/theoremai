import SwiftUI

/// Every place Theorem's views draw an icon.
public enum TheoremIcon: String, Sendable, CaseIterable, Hashable {
  case accessDestructive, accessReadOnly, accessReadWrite
  case add, anotherDevice, askAddImage, askLess, askMore, attach, attachThisDevice, back
  case callMessages, camera, captions, close
  case composerBackgroundJob, composerStop, composerWorking
  case copied, copy, download, edit, effort, endCall, expandCall, flipCamera
  case guardBlocked, guardNoted, guardRedacted, guardTainted, guardrail
  case micOff, micOn, minimizeCall, model, moveDown, moveUp, next, options, paneError, previous
  case queue, queueStashed, record, recording, remove, search
  case send, sendNow, sendOptions, signedIn
  case spanError, spanHost, spanMessage, spanModel, spanTheorem, spanTool, spanUser
  case splitCommas, splitCustom, splitLines, splitParagraphs, splitWhole
  case startCall, stash, steer
  case toolAgent, toolFunction, toolHttp, toolMcp
  case trace
  case videoOff, videoOn, viewRendered, viewSource, zoomOut
  // Drawn by the parts themselves.
  case chevronForward, chevronDown, check, copyCode, delivered, externalLink, sending, stopReply,
    toolGroup
  case sidePanel, play, pause, volume
  case fileDocument, fileImage, fileVideo, fileAudio, warning, success, error, info
}

/// What an icon is drawn from.
public enum IconArt: Sendable {
  /// An SF Symbol.
  case symbol(String)
  /// Any image, tinted like a symbol when it is a template.
  case image(Image)
  /// The Model Context Protocol mark.
  case mcp
  /// A ring that turns, or that stands still where motion is reduced.
  case spinner
  /// A view of the app's own, drawn for the side it is given. It can move.
  case view(@MainActor @Sendable (CGFloat) -> AnyView)
  /// Nothing, with no room kept.
  case none
}

/// The icon at each place. An app replaces any of them and keeps the rest.
public struct TheoremIcons: Sendable {
  private var replaced: [TheoremIcon: IconArt] = [:]
  /// The icon beside a source, from its site's host name. Nil draws none.
  public var citation: (@Sendable (_ site: String) -> URL?)?

  public init(
    _ replaced: [TheoremIcon: IconArt] = [:], citation: (@Sendable (_ site: String) -> URL?)? = nil
  ) {
    self.replaced = replaced
    self.citation = citation
  }

  public static let standard = TheoremIcons()

  public subscript(icon: TheoremIcon) -> IconArt {
    get { replaced[icon] ?? Self.drawn[icon] ?? Self.symbols[icon].map(IconArt.symbol) ?? .none }
    set { replaced[icon] = newValue }
  }

  /// These icons with `others` over them.
  public func replacing(_ others: TheoremIcons) -> TheoremIcons {
    var merged = self
    merged.replaced.merge(others.replaced) { _, new in new }
    merged.citation = others.citation ?? citation
    return merged
  }

  /// The icons that no symbol draws.
  static let drawn: [TheoremIcon: IconArt] = [
    .composerBackgroundJob: .spinner, .composerWorking: .spinner, .toolMcp: .mcp,
    .delivered: .view { side in AnyView(TwoChecks(side: side)) },
  ]

  static let symbols: [TheoremIcon: String] = [
    .accessDestructive: "flame", .accessReadOnly: "eye", .accessReadWrite: "pencil",
    .add: "plus", .anotherDevice: "laptopcomputer.and.iphone", .askAddImage: "photo.badge.plus",
    .askLess: "minus", .askMore: "plus", .attach: "paperclip", .attachThisDevice: "folder",
    .back: "chevron.backward", .callMessages: "bubble.left", .camera: "camera",
    .captions: "captions.bubble", .close: "xmark",
    .composerStop: "stop.fill", .copied: "checkmark",
    .copy: "doc.on.doc", .copyCode: "doc.on.doc", .stopReply: "stop.fill", .toolGroup: "function",
    .download: "arrow.down.to.line", .edit: "square.and.pencil",
    .effort: "brain", .endCall: "phone.down.fill",
    .expandCall: "arrow.up.left.and.arrow.down.right",
    .flipCamera: "arrow.triangle.2.circlepath.camera", .guardBlocked: "hand.raised",
    .guardNoted: "info.circle", .guardRedacted: "eye.slash", .guardTainted: "allergens",
    .guardrail: "shield", .micOff: "mic.slash.fill", .micOn: "mic.fill",
    .minimizeCall: "arrow.down.right.and.arrow.up.left", .model: "sparkles",
    .moveDown: "arrow.down", .moveUp: "arrow.up", .next: "chevron.forward",
    .options: "slider.horizontal.3", .paneError: "exclamationmark.triangle",
    .previous: "chevron.backward", .queue: "list.bullet.indent",
    .queueStashed: "arrow.turn.down.left",
    .record: "mic", .recording: "record.circle", .remove: "xmark", .search: "magnifyingglass",
    .send: "arrow.up", .sending: "clock", .sendNow: "arrowshape.forward",
    .sendOptions: "square.stack",
    .signedIn: "checkmark", .spanError: "exclamationmark.triangle",
    .spanHost: "server.rack", .spanMessage: "bubble.left", .spanModel: "sparkles",
    .spanTheorem: "bolt", .spanTool: "wrench", .spanUser: "person", .splitCommas: "quote.closing",
    .splitCustom: "scissors", .splitLines: "list.dash", .splitParagraphs: "text.alignleft",
    .splitWhole: "doc.text", .startCall: "phone.fill", .stash: "archivebox",
    .steer: "steeringwheel", .toolAgent: "person.crop.square", .toolFunction: "function",
    .toolHttp: "globe", .trace: "waveform.path.ecg",
    .videoOff: "video.slash.fill", .videoOn: "video.fill",
    .viewRendered: "eye", .viewSource: "chevron.left.forwardslash.chevron.right",
    .zoomOut: "minus.magnifyingglass", .chevronForward: "chevron.forward",
    .chevronDown: "chevron.down", .check: "checkmark", .externalLink: "arrow.up.forward.square",
    .sidePanel: "sidebar.trailing", .play: "play.fill", .pause: "pause.fill",
    .volume: "speaker.wave.2", .fileDocument: "doc", .fileImage: "photo", .fileVideo: "film",
    .fileAudio: "waveform", .warning: "exclamationmark.triangle.fill",
    .success: "checkmark.circle.fill", .error: "exclamationmark.circle.fill",
    .info: "info.circle.fill",
  ]
}

/// Two check marks, one over the other's end, in the room of one icon.
private struct TwoChecks: View {
  let side: CGFloat

  var body: some View {
    HStack(spacing: -side * 0.3) {
      ForEach(0..<2, id: \.self) { _ in
        Image(systemName: "checkmark").resizable().scaledToFit().frame(width: side * 0.65)
      }
    }
    .frame(width: side, height: side)
  }
}

private struct IconsKey: EnvironmentKey {
  static let defaultValue = TheoremIcons.standard
}

extension EnvironmentValues {
  /// The icons Theorem's views draw.
  public var theoremIcons: TheoremIcons {
    get { self[IconsKey.self] }
    set { self[IconsKey.self] = newValue }
  }
}

extension View {
  /// Replaces some of the icons of every Theorem view inside. The rest stay as they were.
  public func theoremIcons(_ icons: TheoremIcons) -> some View {
    transformEnvironment(\.theoremIcons) { $0 = $0.replacing(icons) }
  }
}

/// One icon, in the current colour. It is hidden from VoiceOver: its button or row has the words.
public struct IconView: View {
  private let icon: TheoremIcon
  private let size: CGFloat
  @Environment(\.theoremIcons) private var icons
  @TypeGrowth private var growth: CGFloat

  public init(_ icon: TheoremIcon, size: CGFloat = 16) {
    self.icon = icon
    self.size = size
  }

  public var body: some View {
    let side = size * min(growth, 2)
    art(side: side).accessibilityHidden(true)
  }

  @ViewBuilder private func art(side: CGFloat) -> some View {
    switch icons[icon] {
    case .symbol(let name):
      Image(systemName: name)
        .font(.system(size: side * 0.875, weight: .medium))
        .frame(width: side, height: side)
    case .image(let image):
      image.resizable().scaledToFit().frame(width: side, height: side)
    case .mcp: McpMark().frame(width: side, height: side)
    case .spinner: SpinnerMark(side: side)
    case .view(let draw): draw(side).frame(width: side, height: side)
    case .none: EmptyView()
    }
  }
}

/// A ring with a gap, turning once a second.
private struct SpinnerMark: View {
  let side: CGFloat
  @Environment(\.accessibilityReduceMotion) private var reducesMotion
  @Environment(\.drawsStill) private var isStill

  var body: some View {
    TimelineView(.animation(paused: reducesMotion || isStill)) { timeline in
      let turn = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1)
      Circle()
        .trim(from: 0, to: 0.7)
        .stroke(style: StrokeStyle(lineWidth: max(1.5, side * 0.12), lineCap: .round))
        .rotationEffect(.degrees(reducesMotion || isStill ? 0 : turn * 360))
    }
    .padding(side * 0.12)
    .frame(width: side, height: side)
  }
}
