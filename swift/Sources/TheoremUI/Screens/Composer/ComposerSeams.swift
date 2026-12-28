import SwiftUI
import TheoremWire

/// The composer of a chat: the field, files, voice notes, messages that wait, and the card of
/// questions that a reply asks.
public struct TheoremChatComposer: View {
  public init(_ chat: ChatController, options: ComposerOptions = ComposerOptions()) {}
  public var body: some View { EmptyView() }
}

public struct ComposerOptions {
  public var placeholder: String?
  /// Set it to true to put the keyboard in the field; the composer keeps it up to date.
  public var isFocused: Binding<Bool>?
  public init() {}
}

/// The field for typed words in a call.
public struct LiveComposerBar: View {
  public init(text: Binding<String>, handle: String, isDisabled: Bool = false, onSubmit: @escaping (String) -> Void) {}
  public var body: some View { EmptyView() }
}
