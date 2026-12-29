import SwiftUI
import Theorem
import TheoremWire

/// The composer of a chat: its draft, files, voice note and waiting messages, send and stop, and
/// the card of questions that it grows into.
///
/// `TheoremChat` has one. An app that uses this alone calls `chat.follow()` and puts
/// `.theoremSurface()` round it. It shows once the chat's profile is known.
public struct TheoremChatComposer: View {
  private let chat: ChatController
  private let options: ComposerOptions

  public init(_ chat: ChatController, options: ComposerOptions = ComposerOptions()) {
    self.chat = chat
    self.options = options
  }

  public var body: some View {
    if case .text(let profile) = chat.state.iface {
      ChatComposerBar(
        content(profile), options: filled, actions: Self.actions(chat), connection: chat.connection)
    }
  }

  private var filled: ComposerOptions {
    var options = options
    options.refWords = options.refWords ?? chat.handlers.refText
    return options
  }

  private func content(_ profile: Wire.ProfileInterfaceText) -> ComposerContent {
    let state = chat.state
    var content = ComposerContent(profile: profile)
    content.draft = ComposerDraft(state.draftText, parts: state.draftParts)
    content.files = state.pendingFiles
    content.voice = state.pendingVoice
    content.messages = state.pendingMessages
    content.issues = state.issues
    content.phase = state.phase
    content.held = state.held
    content.failure = state.failure
    content.pickers = state.pickers
    content.backgroundJobs = state.backgroundJobs
    content.workingSince = state.workingSince.map { Date(timeIntervalSince1970: $0 / 1_000) }
    content.isThinking = state.thinking
    content.runningTools = state.runningTools
    content.asked = state.asked.map {
      Client.AskAsked(callId: $0.callId, card: $0.card, allows: $0.allows)
    }
    return content
  }

  static func actions(_ chat: ChatController) -> ComposerActions {
    var actions = ComposerActions(
      draft: { draft in
        // The text comes first: it clears the refs of the text before it.
        chat.draftText = draft.text
        if chat.state.draftParts != draft.parts { chat.draftParts = draft.parts }
      }, submit: { Task { await chat.submit() } }, stop: { chat.stop() })
    actions.menu = { chat.menuAction($0) }
    actions.files = { files in
      let isMore = files.count > chat.state.pendingFiles.count
      chat.setPendingFiles(files)
      if isMore { chat.setIssues([]) }
    }
    actions.voice = { voice in
      chat.setPendingVoice(voice)
      if !voice.isEmpty { chat.setIssues([]) }
    }
    actions.editMessage = { id in Task { await chat.restorePending(id) } }
    actions.queueMessage = { chat.queuePending($0) }
    actions.sendMessage = { message in Task { await chat.sendNow(message) } }
    actions.moveMessage = { chat.movePending($0, up: $1) }
    actions.removeMessage = { chat.removePending($0) }
    actions.generation = { chat.setGeneration(modelId: $0, effort: $1) }
    actions.option = { chat.pickOption($0, $1) }
    actions.answer = { send in
      // A failure to send is in the chat's state, which the composer shows.
      guard case .issues(let issues) = try? await chat.answer(send.response, files: send.files)
      else { return [] }
      return issues
    }
    return actions
  }
}
