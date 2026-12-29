import SwiftUI
import TheoremWire

/// Photos and videos from another device, as the content of a sheet: a code to scan, the person's
/// yes to the device that opened it, then what the device sends. It starts a session when it opens.
/// Closed before a device connects, it ends the session. After that, the session goes on.
public struct AnotherDeviceCaptureSheet<Mark: View>: View {
  private let session: AnotherDeviceCaptureSession
  private let look: QrLook
  private let onClose: () -> Void
  private let mark: Mark
  @State private var hasStarted = false
  @State private var height: CGFloat = 520
  @Environment(\.theoremTheme) private var theme

  /// `look` is how the code is drawn, and `mark` is the app's mark at its centre.
  public init(
    _ session: AnotherDeviceCaptureSession, look: QrLook = .dots,
    onClose: @escaping () -> Void, @ViewBuilder mark: () -> Mark
  ) {
    self.session = session
    self.look = look
    self.onClose = onClose
    self.mark = mark()
  }

  public var body: some View {
    let view = session.view ?? .starting
    Scroller {
      VStack(spacing: theme.space(4)) {
        heading
        CaptureSquare(view: view, look: look, mark: mark)
        CaptureWords(view: view)
        ViewThatFits(in: .horizontal) {
          HStack(spacing: theme.space(2)) { actions(view) }
          VStack(spacing: theme.space(2)) { actions(view) }
        }
      }
      .padding(theme.space(4))
      .onGeometryChange(for: CGFloat.self) {
        $0.size.height
      } action: {
        height = $0
      }
    }
    .scrollBounceBehavior(.basedOnSize)
    .background(theme.colors.body)
    #if os(macOS)
      .frame(width: 400, height: min(height, 640))
    #else
      .frame(maxWidth: .infinity)
      .presentationDetents([.height(height), .large])
      .presentationBackground(theme.colors.body)
    #endif
    .theoremSurface()
    .onAppear {
      guard !hasStarted else { return }
      hasStarted = true
      if session.view == nil { session.start() }
    }
    .onDisappear { if !session.isConnected { session.stop() } }
  }

  private var heading: some View {
    HStack(alignment: .top, spacing: theme.space(2)) {
      Text(verbatim: words(.captureTitle))
        .typeStyle(theme.type.large.with(weight: .semibold))
        .foregroundStyle(theme.colors.text)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityAddTraits(.isHeader)
        .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
      IconButton(.close, label: words(.captureClose), action: onClose)
    }
  }

  @ViewBuilder private func actions(_ view: Client.AnotherDeviceCaptureView) -> some View {
    switch view {
    case .asking:
      button(.captureDecline) { session.decline() }
      button(.captureConnect, .primary) { session.connect() }
    case .connected:
      button(.captureEnd, action: end)
      button(.captureDone, .primary, action: onClose)
    case .ended, .failed:
      button(.captureClose, action: end)
      button(.captureNewCode, .primary) { session.start() }
    case .refused: button(.captureClose, action: end)
    case .starting, .showing, .unknown: button(.captureCancel, action: end)
    }
  }

  private func end() {
    session.stop()
    onClose()
  }

  private func button(
    _ label: LabelKey, _ kind: ActionKind = .secondary, action: @escaping () -> Void
  ) -> some View {
    Button(action: action) { Text(verbatim: words(label)) }
      .buttonStyle(TheoremButtonStyle(kind))
  }
}

extension AnotherDeviceCaptureSheet where Mark == EmptyView {
  public init(
    _ session: AnotherDeviceCaptureSession, look: QrLook = .dots, onClose: @escaping () -> Void
  ) {
    self.init(session, look: look, onClose: onClose) { EmptyView() }
  }
}

/// What the session says. It keeps the room of its longest words, so the buttons stay in place.
private struct CaptureWords: View {
  let view: Client.AnotherDeviceCaptureView
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    // The time that the code still lasts goes down.
    TimelineView(.periodic(from: .now, by: 10)) { at in
      let said = shared(Client.AnotherDeviceStatusWords(line: "", under: nil)) {
        try Client.anotherDeviceStatusWords(view, now: at.date.timeIntervalSince1970 * 1000)
      }
      VStack(spacing: theme.space(1)) {
        Text(verbatim: said.line)
          .typeStyle(theme.type.body)
          .foregroundStyle(theme.colors.text)
          .lineLimit(2...)
          .frame(maxWidth: .infinity)
        Text(verbatim: said.under ?? "")
          .typeStyle(theme.type.supporting)
          .foregroundStyle(theme.colors.textSecondary)
          .lineLimit(1...)
          .frame(maxWidth: .infinity)
      }
      .multilineTextAlignment(.center)
      .fixedSize(horizontal: false, vertical: true)
      .accessibilityElement(children: .combine)
      .onChange(of: said.line) { AccessibilityNotification.Announcement(said.line).post() }
    }
  }
}

/// The square of the code, the same size in every phase. A spinner, the code and a device cross-fade
/// in it. When the session is over, the last of the code and the device stays, dim and blurred.
private struct CaptureSquare<Mark: View>: View {
  let view: Client.AnotherDeviceCaptureView
  let look: QrLook
  let mark: Mark
  @State private var address: String?
  @State private var last: Piece?
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  private enum Piece { case spinner, code, device }
  private let side: CGFloat = 240

  var body: some View {
    ZStack {
      piece(.spinner, side: side) { ProgressView().controlSize(.large) }
      piece(.code, side: side) {
        if let shape = shownAddress.flatMap(shape) {
          QrCode(shape, label: words(.captureCode), look: look, size: side) {
            // A mark that grows with the text would cover the code.
            mark.dynamicTypeSize(.large).environment(\.typeGrowth, 1)
          }
        }
      }
      piece(.device, side: 48) {
        IconView(.anotherDevice, size: 48).foregroundStyle(theme.colors.icon)
      }
    }
    .frame(width: side, height: side)
    .animation(motion, value: shows)
    .onChange(of: shows, initial: true) {
      if case .showing(let code) = view { address = code.address }
      if shows == .code || shows == .device { last = shows }
    }
    .onChange(of: shownAddress) { address = shownAddress }
  }

  private var shownAddress: String? {
    if case .showing(let code) = view { code.address } else { address }
  }

  private var shows: Piece? {
    switch view {
    case .starting, .unknown: .spinner
    case .showing: .code
    case .asking, .connected: .device
    case .ended, .refused, .failed: nil
    }
  }

  private var motion: Animation? {
    if !reducesMotion { return theme.motion.ease(theme.motion.medium, reduced: false) }
    #if os(iOS)
      return .easeInOut(duration: 0.15)
    #else
      return nil
    #endif
  }

  private func piece(
    _ piece: Piece, side: CGFloat, @ViewBuilder content: () -> some View
  ) -> some View {
    let isShown = shows == piece
    let isEnded = shows == nil && last == piece
    return content()
      .blur(radius: isEnded ? side / 24 : 0)
      .opacity(isShown ? 1 : isEnded ? 0.4 : 0)
      .accessibilityHidden(!isShown)
      .allowsHitTesting(isShown)
  }

  private func shape(_ address: String) -> QrShape? {
    shared(nil) {
      let made = try Client.qrShape(
        address, options: Client.QrShapeOptions(hasMark: Mark.self != EmptyView.self))
      let cell = { (at: Client.QrModule) in QrShape.Cell(x: Int(at.x), y: Int(at.y)) }
      return QrShape(
        size: made.size, modules: made.modules.map(cell), eyes: made.eyes.map(cell),
        markStart: made.markArea?.start, markSpan: made.markArea?.span ?? 0)
    }
  }
}
