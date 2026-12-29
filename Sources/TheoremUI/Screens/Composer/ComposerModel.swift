import SwiftUI
import Theorem
import TheoremWire

/// What the composer decides, apart from how it is drawn. It keeps only what its owner does not.
@MainActor @Observable final class ComposerModel {
  let menu = TriggerMenuModel()
  let notes = VoiceNotes()
  /// Files that could not join the message, as the last try left it.
  private(set) var refused: [Client.AttachmentValidationIssue] = []
  /// Says which picked files could not be read.
  private(set) var unread: String?
  private(set) var selected = ""
  @ObservationIgnored let editor = DraftEditor()
  private(set) var content: ComposerContent
  private(set) var options = ComposerOptions()
  @ObservationIgnored private var actions = ComposerActions(draft: { _ in }, submit: {}, stop: {})
  @ObservationIgnored private var asks: AskModel?
  @ObservationIgnored private var connection: HostConnection?
  @ObservationIgnored private var otherDevice: AnotherDeviceCaptureSession?
  var showsOtherDevice = false
  @ObservationIgnored private var recorder: () -> any VoiceRecording = { DeviceVoiceRecorder() }

  init(_ content: ComposerContent) {
    self.content = content
    menu.editor = editor
    editor.onKey = { [weak self] in self?.press($0) ?? false }
    editor.onSelection = { [weak self] in self?.selectionChanged($0) }
  }

  /// Takes what the view was given. The view that calls this reads none of it, so only the views
  /// inside are drawn again.
  func update(
    _ content: ComposerContent, _ options: ComposerOptions, _ actions: ComposerActions,
    connection: HostConnection? = nil, recorder: @escaping () -> any VoiceRecording
  ) {
    (self.content, self.options, self.actions, self.recorder) = (
      content, options, actions, recorder
    )
    options.field?.editor = editor
    self.connection = connection
    let takesFiles = content.profile.inputs.attachments != nil
    editor.onFiles = takesFiles ? { [weak self] in self?.take($0) } : nil
  }

  // MARK: What shows

  func state(_ text: String? = nil) -> Client.ComposerActionState {
    let nothing = Client.ComposerActionState(
      primary: .send, menuActions: [], primaryDisabled: true, hasPayload: false)
    return shared(nothing) {
      try Client.composerActionState(
        iface: .text(content.profile), phase: content.phase, draftText: text ?? content.draft.text,
        pendingFiles: content.files, pendingVoice: content.voice, recording: notes.isRecording,
        held: content.held != nil)
    }
  }

  func hint(_ state: Client.ComposerActionState) -> Client.ComposerHint? {
    shared(nil) {
      try Client.resolveComposerHint(
        draftText: content.draft.text, selectedText: selected,
        canStash: state.menuActions.contains(.stash))
    }
  }

  var labels: Client.Labels? { Client.Labels(profile: content.profile.labels) }

  private var saidHold: Client.ChatHold? {
    content.held == options.hiddenHold ? nil : content.held
  }

  /// The one thing to say: what stops every message comes before what one send refused.
  var status: ComposerStatus? {
    if let failure = content.failure { return ComposerStatus(.error, failure.error) }
    if let hold = saidHold { return ComposerStatus(.warning, hold.message) }
    if let notice = options.notice { return notice }
    var said = (content.issues + refused).map { issue in
      shared("") { try Client.attachmentIssueText(issue, labels: labels) }
    }
    if let unread { said.append(unread) }
    if let fault = notes.fault {
      said.append(shared("") { try Client.composerLabel(fault.label, labels: labels) })
    }
    said.removeAll(where: \.isEmpty)
    return said.isEmpty ? nil : ComposerStatus(.warning, said.joined(separator: " "))
  }

  /// Clears the status, while it is of the composer's own problems.
  var dismiss: (@MainActor () -> Void)? {
    let isOthers = content.failure != nil || saidHold != nil || options.notice != nil
    guard !isOthers, !refused.isEmpty || unread != nil || notes.fault != nil else { return nil }
    return { [weak self] in
      self?.refused = []
      self?.unread = nil
      self?.notes.fault = nil
    }
  }

  /// Whether the app's own recorder covers the composer.
  var isCovered: Bool { notes.isRecording && options.voice != nil }

  /// Whether the field shows, so that files can go to it.
  var takesDrops: Bool { inputs.attachments != nil && !isCovered && card == nil }

  var placeholder: String {
    if notes.isRecording, !isCovered { return words(.composerListening) }
    return options.placeholder
      ?? words(.composerPlaceholder, ["handle": .string(content.profile.identity.handle)])
  }

  /// The card of questions. It waits until the app's recorder is gone, which would else be left on
  /// with nothing to stop it.
  var card: AskModel? {
    guard let asked = content.asked, options.showsQuestions, !isCovered else { return nil }
    if let asks, asks.asked.callId == asked.callId {
      asks.asked = asked
      return asks
    }
    let made = AskModel(asked, draft: options.questionsDraft)
    made.onChange = { [weak self] in self?.options.onQuestionsDraftChange?($0) }
    made.accept = content.profile.inputs.attachments?.accept ?? []
    made.onAnswer = { [weak self] send in await self?.actions.answer(send) ?? [] }
    asks = made
    return made
  }

  // MARK: What happens

  func changed(_ draft: ComposerDraft) {
    actions.draft(draft)
    menu.read(options.triggers)
  }

  private func selectionChanged(_ text: String) {
    if selected != text { selected = text }
    menu.read(options.triggers)
  }

  /// What the field holds, which can be newer than what the view was given.
  private var newest: String { editor.view == nil ? content.draft.text : editor.held.text }

  /// Sends, queues or stops, as the main button says it does.
  func runPrimary() {
    editor.commit()
    let state = state(newest)
    if state.primaryDisabled {
      if content.held != nil, state.hasPayload, !notes.isRecording { actions.submit() }
      return
    }
    if state.primary == .stop { return actions.stop() }
    editor.markSent()
    actions.submit()
  }

  func run(_ action: Client.ComposerMenuAction) {
    editor.commit()
    actions.menu(action)
  }

  func stop() { actions.stop() }

  private func press(_ press: KeyPress) -> Bool {
    if menu.press(press) { return true }
    let asked = shared(nil) {
      try Client.composerShortcut(
        code: press.code, key: press.key, metaKey: press.isCommand, ctrlKey: press.isControl,
        shiftKey: press.isShift, altKey: press.isOption)
    }
    let state = state(newest)
    if let action = asked?.menuAction, state.menuActions.contains(action) {
      run(action)
      return true
    }
    guard press.key == "Enter", !press.isShift else { return false }
    // Only the button stops a reply.
    if state.primary != .stop { runPrimary() }
    return true
  }

  // MARK: Files and voice

  private var inputs: Wire.TextInputs { content.profile.inputs }

  func stage(_ incoming: [ClientFile]) {
    guard !incoming.isEmpty, inputs.attachments != nil else { return }
    let staged = shared(nil as Client.StageComposerFilesResult?) {
      try Client.stageComposerFiles(
        Client.StageComposerFilesArgs(
          existing: content.files, incoming: incoming, maxFiles: inputs.maxFiles.map { Int($0) },
          voiceCount: Double(content.voice.count),
          check: Client.Check(inputs: inputs, voice: content.voice)))
    }
    guard let staged else { return }
    if staged.files.count > content.files.count {
      // A second file may come before the view is drawn again.
      content.files = staged.files
      actions.files(staged.files)
    }
    refused = staged.issues
  }

  /// Reads what was pasted or dropped.
  func take(_ items: [NSItemProvider]) {
    let kinds = FileKinds(accept: inputs.attachments?.accept ?? [])
    Task { take(await ComposerFiles.read(items).readable(kinds)) }
  }

  /// Adds what could be read to the message, and says what could not.
  func take(_ picked: PickedFiles) {
    unread = picked.trouble
    stage(picked.files)
  }

  func remove(_ file: ClientFile) { actions.files(content.files.filter { $0.id != file.id }) }

  func toggleRecording() async {
    let onNote: (ClientFile) -> Void = { [weak self] note in
      self?.refused = []
      self?.actions.voice([note])
    }
    if notes.isRecording { return await notes.finish(onNote) }
    let hasRoom = shared(true) {
      try Client.canStageVoice(
        fileCount: Double(content.files.count), maxFiles: inputs.maxFiles.map { Int($0) })
    }
    guard hasRoom else {
      refused = [
        Client.AttachmentValidationIssue(
          code: .tooManyFiles, params: .init(maxFiles: inputs.maxFiles.map { Int($0) }))
      ]
      return
    }
    if !content.voice.isEmpty { actions.voice([]) }
    await notes.start(accept: inputs.voice?.accept ?? [], with: recorder, onNote: onNote)
  }

  func removeVoice() {
    notes.cancel()
    actions.voice([])
  }

  // MARK: Another device

  /// The session with another device, where the profile and the app allow one.
  var anotherDevice: AnotherDeviceCaptureSession? {
    guard content.profile.inputs.attachments?.anotherDevice == true, let connection,
      let host = options.anotherDevice?.host
    else { return nil }
    if let otherDevice { return otherDevice }
    let made = AnotherDeviceCaptureSession(connection, host: host) { [weak self] file in
      self?.stage([file])
    }
    otherDevice = made
    return made
  }

  /// Names the device that is connected.
  var connectedDevice: String? {
    guard case .connected(let connected) = anotherDevice?.view else { return nil }
    return words(.composerAttachAnotherDeviceConnected, ["device": .string(connected.device)])
  }

  /// Shows a session that runs as it stands, and starts one otherwise.
  func openAnotherDevice() {
    guard let anotherDevice else { return }
    switch anotherDevice.view {
    case nil, .ended, .failed: anotherDevice.start()
    case .starting, .showing, .asking, .connected, .refused, .unknown: break
    }
    showsOtherDevice = true
  }

  /// Turns off all that the composer holds, as it goes away.
  func leave() {
    notes.cancel()
    otherDevice?.stop()
  }

  // MARK: The rest

  var act: ComposerActions { actions }
}

extension Client.ComposerShortcut {
  fileprivate var menuAction: Client.ComposerMenuAction? {
    switch self {
    case .steer: .steer
    case .stash: .stash
    case .sendNow: .sendNow
    case .unknown: nil
    }
  }
}
