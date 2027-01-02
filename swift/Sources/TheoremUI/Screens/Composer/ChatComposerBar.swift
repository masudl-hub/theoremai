import SwiftUI
import Theorem
import TheoremWire

/// The composer over plain values, for an app that keeps the draft itself.
///
/// `TheoremChatComposer` is this over a chat. Outside a `TheoremChat`, put `.theoremSurface()` on
/// it or on a view round it.
public struct ChatComposerBar: View {
  private let content: ComposerContent
  private let options: ComposerOptions
  private let actions: ComposerActions
  var connection: HostConnection?
  @State private var model: ComposerModel
  @State private var isFocused = false
  @Environment(\.voiceRecorder) private var voiceRecorder
  @Environment(\.theoremTheme) private var theme

  public init(
    _ content: ComposerContent, options: ComposerOptions = ComposerOptions(),
    actions: ComposerActions
  ) {
    self.init(content, options: options, actions: actions, connection: nil)
  }

  /// `connection` is what another device's photos come through. `model` is a test's own.
  init(
    _ content: ComposerContent, options: ComposerOptions, actions: ComposerActions,
    connection: HostConnection?, model: ComposerModel? = nil
  ) {
    (self.content, self.options, self.actions) = (content, options, actions)
    self.connection = connection
    _model = State(initialValue: model ?? ComposerModel(content))
  }

  public var body: some View {
    let _ = model.update(
      content, options, actions, connection: connection, recorder: voiceRecorder)
    VStack(spacing: theme.space(2)) {
      ComposerFrame(
        model: model, isFocused: options.isFocused ?? $isFocused)
      if let footnote = options.footnote { Footnote { footnote } }
    }
    .modifier(OtherDeviceSheet(model: model))
    .onDisappear { model.leave() }
  }
}

private struct OtherDeviceSheet: ViewModifier {
  @Bindable var model: ComposerModel

  func body(content: Content) -> some View {
    content.sheet(isPresented: $model.showsOtherDevice) {
      if let session = model.anotherDevice, let options = model.options.anotherDevice {
        if let mark = options.mark {
          AnotherDeviceCaptureSheet(session, look: options.look, onClose: close) { mark }
        } else {
          AnotherDeviceCaptureSheet(session, look: options.look, onClose: close)
        }
      }
    }
  }

  private func close() { model.showsOtherDevice = false }
}

/// The app's line under the composer. It never grows, so what arrives in it moves nothing.
struct Footnote<Content: View>: View {
  @ViewBuilder let content: Content
  @TypeGrowth private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    HStack(spacing: theme.space(2)) { content }
      .lineLimit(1)
      .frame(maxWidth: .infinity, alignment: .leading)
      .frame(height: 20 * max(1, growth))
  }
}

/// What stands in for the field and its controls.
private enum Cover: Hashable {
  case questions(call: String, step: Int)
  case recorder(Date)
}

private struct ComposerFrame: View {
  let model: ComposerModel
  @Binding var isFocused: Bool
  @State private var isDropping = false
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let state = model.state()
    let card = model.card
    let isRow = model.options.layout == .row
    let tray = TrayContent(model.content)
    // The questions' own word comes first. A failure to send them is said here too.
    let status = card?.status ?? model.status
    let dismiss = card?.status == nil ? model.dismiss : nil
    let hint = card == nil ? model.hint(state) : nil
    VStack(spacing: isRow ? 0 : theme.space(2)) {
      if isRow {
        // Each piece brings the gap under it, so none is left where a piece is missing.
        PillRow(model: model, hint: hint)
          .fixedSize(horizontal: false, vertical: true)
          .padding(.bottom, theme.space(2))
          .frame(height: model.options.pillsFloat ? 0 : nil, alignment: .bottom)
          .zIndex(1)
        ComposerFold(tray, gap: theme.space(2)) {
          ComposerTray(tray: $0, model: model, layout: .row)
        }
        if let status {
          statusRow(status, dismiss, .row).padding(.bottom, theme.space(2))
        }
      }
      VStack(spacing: 0) {
        if !isRow {
          ComposerFold(tray) { ComposerTray(tray: $0, model: model, layout: .stacked) }
        }
        ComposerMorph(cover: cover(card), radius: 0) {
          ComposerFace(
            model: model, state: state, hint: hint, isFocused: $isFocused)
        } coverView: { cover in
          switch cover {
          case .questions:
            if let card { questions(card, state) }
          case .recorder(let since): recorder(since)
          }
        }
      }
      .environment(\.composerPress, model.options.pressSize)
      .background {
        if let ground = model.options.ground {
          ground().clipShape(shape).themeShadow(theme.shadows.low)
        } else {
          shape.fill(theme.colors.popover).themeShadow(theme.shadows.low)
        }
      }
      .overlay {
        if isDropping, model.takesDrops { shape.strokeBorder(theme.colors.accent, lineWidth: 2) }
      }
      .overlay(alignment: .topLeading) {
        if card == nil {
          // It stands on the composer's upper edge, over whatever is there.
          TriggerMenu(menu: model.menu)
            .alignmentGuide(.top) { [gap = theme.space(1)] in $0[.bottom] + gap }
        }
      }
      .zIndex(2)
      if !isRow, let status { statusRow(status, dismiss, .stacked) }
    }
    .frame(maxWidth: .infinity)
    .modifier(TakesDrops(model: model, isOver: $isDropping))
  }

  private var shape: RoundedRectangle {
    RoundedRectangle(
      cornerRadius: model.options.cornerRadius ?? theme.radius.chat, style: .circular)
  }

  private func cover(_ card: AskModel?) -> Cover? {
    if model.isCovered, let since = model.notes.since { return .recorder(since) }
    return card.map { .questions(call: $0.asked.callId, step: $0.draft.step) }
  }

  private func questions(_ card: AskModel, _ state: Client.ComposerActionState) -> some View {
    AskCardFace(card: card, slots: model.options.questions) {
      // The reply can still run while its questions wait, and the row has its stop on a pill.
      if state.primary == .stop, model.options.layout == .stacked { StopButton(model: model) }
    }
  }

  @ViewBuilder private func recorder(_ since: Date) -> some View {
    if let own = model.options.voice {
      own(
        .recording(since: since, level: { model.notes.level }) {
          Task { await model.toggleRecording() }
        }
      )
      .frame(maxWidth: .infinity)
      .modifier(TakesReader())
    }
  }

  private func statusRow(
    _ status: ComposerStatus, _ dismiss: (@MainActor () -> Void)?, _ layout: ComposerLayout
  ) -> some View {
    ComposerStatusRow(
      status: status, dismiss: dismiss, layout: layout, draw: model.options.status)
  }
}

/// Moves VoiceOver to what took the place of the control it was on.
private struct TakesReader: ViewModifier {
  @AccessibilityFocusState private var isHere: Bool
  func body(content: Content) -> some View {
    content.accessibilityElement(children: .contain)
      .whenLive { $0.accessibilityFocused($isHere) }
      .onAppear { isHere = true }
  }
}

extension View {
  /// Adds what a view drawn to an image cannot have, such as a drop target. The image would show a
  /// stop sign, or nothing, in the view's place.
  func whenLive(@ViewBuilder _ change: @escaping (AnyView) -> some View) -> some View {
    modifier(WhenLive(change: change))
  }
}

private struct WhenLive<Changed: View>: ViewModifier {
  let change: (AnyView) -> Changed
  @Environment(\.drawsStill) private var isStill

  func body(content: Content) -> some View {
    if isStill { content } else { change(AnyView(content)) }
  }
}

private struct TakesDrops: ViewModifier {
  let model: ComposerModel
  @Binding var isOver: Bool

  func body(content: Content) -> some View {
    if model.content.profile.inputs.attachments != nil {
      content.whenLive {
        $0.onDrop(of: [.item], isTargeted: $isOver) { items in
          let files = items.filter(ComposerFiles.isFile)
          guard !files.isEmpty, model.takesDrops else { return false }
          model.take(files)
          return true
        }
      }
    } else {
      content
    }
  }
}

/// The field with its controls, in either layout.
private struct ComposerFace: View {
  let model: ComposerModel
  let state: Client.ComposerActionState
  let hint: Client.ComposerHint?
  @Binding var isFocused: Bool
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let hasText = model.content.profile.inputs.text
    switch model.options.layout {
    case .row:
      RowLayout(gap: theme.space(1), press: model.options.pressSize) {
        Group { attach }
          .opacity(model.options.showsAttach ? 1 : 0)
          .disabled(!model.options.showsAttach)
          // why: The button alone still reads out in the row after `accessibilityHidden`.
          .accessibilityElement(children: model.options.showsAttach ? .contain : .ignore)
          .accessibilityHidden(!model.options.showsAttach)
          .layoutValue(key: RowSlot.self, value: model.options.showsAttach ? .attach : .away)
        Group { if hasText { field.padding(.horizontal, theme.space(1)) } }
          .layoutValue(key: RowSlot.self, value: .field)
        HStack(spacing: theme.space(1)) {
          GenerationMenus(model: model)
          record
          mainButton
        }
        .layoutValue(key: RowSlot.self, value: .controls)
      }
      .padding(model.options.padding ?? theme.space(3))
    case .stacked:
      VStack(alignment: .leading, spacing: theme.space(2)) {
        if showsAttach || hint != nil {
          HStack(spacing: theme.space(2)) {
            if showsAttach { attach }
            Spacer(minLength: 0)
            if let hint { ComposerHintRow(hint: hint) { model.run(.stash) } }
          }
        }
        if hasText { field.padding(.horizontal, theme.space(1)) }
        HStack(spacing: theme.space(1)) {
          GenerationMenus(model: model).frame(maxWidth: .infinity, alignment: .leading)
          Spacer(minLength: 0)
          if !state.menuActions.isEmpty {
            SendMenu(model: model, actions: state.menuActions, isMain: false)
          }
          record
          mainButton
        }
      }
      .padding(model.options.padding ?? theme.space(3))
    }
  }

  private var showsAttach: Bool {
    model.content.profile.inputs.attachments != nil && model.options.showsAttach
  }

  private var field: some View {
    DraftField(
      editor: model.editor, draft: model.content.draft, placeholder: model.placeholder,
      words: model.options.refWords ?? { $0.id }, drawRef: model.options.ref,
      isFocused: $isFocused
    ) { model.changed($0) }
  }

  @ViewBuilder private var attach: some View {
    if let attachments = model.content.profile.inputs.attachments {
      AttachButton(
        kinds: FileKinds(accept: attachments.accept),
        anotherDevice: model.anotherDevice.map { _ in
          (
            model.connectedDevice ?? words(.composerAttachAnotherDevice),
            { model.openAnotherDevice() }
          )
        }
      ) { model.take($0) }
    }
  }

  @ViewBuilder private var record: some View {
    if model.content.profile.inputs.voice != nil {
      let isOn = model.notes.isRecording && !model.isCovered
      let label = words(isOn ? .composerStopRecording : .composerRecord)
      Button {
        Task { await model.toggleRecording() }
      } label: {
        if isOn { RecordingMark(notes: model.notes) } else { IconView(.record) }
      }
      .buttonStyle(RoundStyle(kind: isOn ? .destructive : nil))
      .accessibilityLabel(label)
      .help(label)
    }
  }

  @ViewBuilder private var mainButton: some View {
    let button = model.mainButton(state)
    switch button.shows {
    case .empty: if let own = model.options.emptyAction { own }
    case .menu: SendMenu(model: model, actions: state.menuActions, isMain: true)
    case .stop: StopButton(model: model)
    case .send, .unknown:
      // A held message is not sent, but a press on the dimmed button says again why.
      SendButton(isOff: button.isOff, isHeard: model.press(state) == .held) { model.runPrimary() }
    }
  }
}

/// The mark of an open microphone, which grows with the voice.
private struct RecordingMark: View {
  let notes: VoiceNotes
  @Environment(\.composerPress) private var press
  @Environment(\.theoremTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reducesMotion

  var body: some View {
    TimelineView(.animation(minimumInterval: 0.05, paused: reducesMotion)) { _ in
      IconView(.recording)
        .background {
          Circle().fill(theme.colors.errorMuted)
            .frame(width: press, height: press)
            .scaleEffect(reducesMotion ? 1 : 1 + 0.35 * CGFloat(notes.level))
        }
    }
  }
}

struct SendButton: View {
  let isOff: Bool
  /// Whether a press on the dimmed button does something.
  var isHeard = false
  let action: () -> Void

  var body: some View {
    let label = words(.astryxChatSendButtonSend)
    Button(action: action) { IconView(.send) }
      .buttonStyle(RoundStyle(isMain: true))
      // The button dims as one piece, so its icon stays as clear on its ground.
      .compositingGroup()
      .opacity(isOff ? 0.5 : 1)
      .disabled(isOff && !isHeard)
      .accessibilityLabel(label)
      .help(label)
  }
}

private struct StopButton: View {
  let model: ComposerModel

  var body: some View {
    let label = words(.astryxChatSendButtonStop)
    Button(action: model.stop) { IconView(.stopReply, size: 14) }
      .buttonStyle(RoundStyle(isMain: true))
      .accessibilityLabel(label)
      .help(label)
  }
}

private enum RowSlot: LayoutValueKey {
  case attach, field, controls
  /// Attach while it is hidden. It takes no room, and stays the same view.
  case away
  static let defaultValue = RowSlot.field
}

/// One line with the field between its controls, or the field over them once its text is too wide.
///
/// The field is the same view in both, so the keyboard and the caret stay.
private struct RowLayout: Layout {
  let gap: CGFloat
  /// The least a line is tall.
  let press: CGFloat

  private struct Plan {
    var frames: [Int: CGRect] = [:]
    var height: CGFloat = 0
  }

  private func plan(_ width: CGFloat, _ views: Subviews) -> Plan {
    var plan = Plan()
    let at = { (slot: RowSlot) in views.firstIndex { $0[RowSlot.self] == slot } }
    let (attach, field, controls) = (at(.attach), at(.field), at(.controls))
    let attachSize = attach.map { views[$0].sizeThatFits(.unspecified) } ?? .zero
    let lead = attachSize.width > 0 ? attachSize.width + gap : 0
    // The text keeps two fifths of the line, and the controls fold in what is left.
    let most = field == nil ? width - lead : (width - lead) * 0.6
    let controlSize =
      controls.map { views[$0].sizeThatFits(ProposedViewSize(width: most, height: nil)) } ?? .zero
    let inline = max(40, width - lead - controlSize.width - gap)
    let lineHeight = max(press, controlSize.height, attachSize.height)
    let text = field.map { views[$0].sizeThatFits(ProposedViewSize(width: inline, height: nil)) }
    let one = field.map { views[$0][LineHeight.self] } ?? 0
    if let field, let text, text.height > one * 1.5 {
      let whole = views[field].sizeThatFits(ProposedViewSize(width: width, height: nil))
      let full =
        controls.map {
          views[$0].sizeThatFits(ProposedViewSize(width: width - lead, height: nil))
        } ?? .zero
      let line = max(press, full.height, attachSize.height)
      let top = whole.height + gap * 2
      plan.frames[field] = CGRect(x: 0, y: 0, width: width, height: whole.height)
      if let attach {
        plan.frames[attach] = CGRect(
          x: 0, y: top + line - attachSize.height, width: attachSize.width,
          height: attachSize.height)
      }
      if let controls {
        plan.frames[controls] = CGRect(
          x: width - full.width, y: top + line - full.height, width: full.width, height: full.height
        )
      }
      plan.height = top + line
      return plan
    }
    let height = max(lineHeight, text?.height ?? 0)
    if let attach {
      plan.frames[attach] = CGRect(
        x: 0, y: (height - attachSize.height) / 2, width: attachSize.width,
        height: attachSize.height)
    }
    if let field, let text {
      plan.frames[field] = CGRect(
        x: lead, y: (height - text.height) / 2, width: inline, height: text.height)
    }
    if let controls {
      plan.frames[controls] = CGRect(
        x: width - controlSize.width, y: (height - controlSize.height) / 2,
        width: controlSize.width, height: controlSize.height)
    }
    plan.height = height
    return plan
  }

  func sizeThatFits(
    proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) -> CGSize {
    let width = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? 320
    return CGSize(width: width, height: plan(width, subviews).height)
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    let frames = plan(bounds.width, subviews).frames
    for index in subviews.indices where frames[index] == nil {
      subviews[index].place(
        at: CGPoint(x: bounds.minX, y: bounds.maxY), anchor: .bottomLeading, proposal: .unspecified)
    }
    for (index, frame) in frames {
      subviews[index].place(
        at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
        proposal: ProposedViewSize(frame.size))
    }
  }
}

/// How tall one line of the field is, for the row to know when the text has more.
struct LineHeight: LayoutValueKey { static let defaultValue: CGFloat = 24 }
