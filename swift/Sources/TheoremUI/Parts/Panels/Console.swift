import SwiftUI

/// A request and what came back, one above the other. With `hasColumns` they stand side by side where
/// both fit.
public struct ConsoleFrame<Request: View, Response: View>: View {
  private let resizeLabel: String
  private let hasColumns: Bool
  private let request: Request
  private let response: Response
  @State private var width: CGFloat?
  @Environment(\.theoremTheme) private var theme

  public init(
    resizeLabel: String, hasColumns: Bool = false, @ViewBuilder request: () -> Request,
    @ViewBuilder response: () -> Response
  ) {
    self.resizeLabel = resizeLabel
    self.hasColumns = hasColumns
    self.request = request()
    self.response = response()
  }

  public var body: some View {
    GeometryReader { room in
      if hasColumns, Response.self != EmptyView.self, room.size.width >= 768 {
        SplitPair(
          edge: .leading, room: room.size.width, isOpen: true, label: resizeLabel, share: 0.4,
          least: 280, most: 0.7, width: $width
        ) {
          column { response }
        } side: {
          column { request }
        }
      } else {
        Scroller {
          VStack(alignment: .leading, spacing: theme.space(3)) {
            request
            response
          }
          .frame(maxWidth: 960, alignment: .leading)
          .padding(theme.space(4))
          .frame(maxWidth: .infinity)
        }
      }
    }
  }

  private func column(@ViewBuilder _ content: () -> some View) -> some View {
    Scroller {
      VStack(alignment: .leading, spacing: theme.space(3), content: content)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(theme.space(4))
    }
    .frame(maxHeight: .infinity, alignment: .top)
  }
}

extension ConsoleFrame where Response == EmptyView {
  /// A console with one column.
  public init(@ViewBuilder content: () -> Request) {
    self.init(resizeLabel: "", request: content) { EmptyView() }
  }
}

/// A quiet card round one part of a console.
public struct ConsoleSection<Content: View>: View {
  private let isInset: Bool
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  /// `isInset` is false for content that keeps its own distance from the edges.
  public init(isInset: Bool = true, @ViewBuilder content: () -> Content) {
    self.isInset = isInset
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: theme.space(3)) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(theme.space(isInset ? 4 : 0))
      .background(
        theme.colors.muted, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .circular))
  }
}

/// What came back, named for VoiceOver. `isCentered` is for a state with nothing else to show.
public struct ResponseColumn<Content: View>: View {
  private let label: String
  private let isCentered: Bool
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  public init(label: String, isCentered: Bool = false, @ViewBuilder content: () -> Content) {
    self.label = label
    self.isCentered = isCentered
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: isCentered ? .center : .leading, spacing: theme.space(3)) { content }
      .frame(maxWidth: .infinity, alignment: isCentered ? .center : .leading)
      .frame(minHeight: isCentered ? 240 : nil)
      .accessibilityElement(children: .contain)
      .accessibilityLabel(label)
  }
}

/// How a request is written.
public enum RequestForm: Sendable, Hashable {
  case fields, json
}

/// A titled card with a request in it, as fields or as JSON.
public struct RequestCard<Actions: View, Content: View>: View {
  private let title: String
  private let actions: Actions
  private let content: Content
  @Environment(\.theoremTheme) private var theme

  public init(
    title: String, @ViewBuilder actions: () -> Actions, @ViewBuilder content: () -> Content
  ) {
    self.title = title
    self.actions = actions()
    self.content = content()
  }

  public var body: some View {
    ConsoleSection {
      ViewThatFits(in: .horizontal) {
        HStack(spacing: theme.space(2)) {
          name.lineLimit(1)
          Spacer(minLength: theme.space(2))
          actions
        }
        VStack(alignment: .leading, spacing: theme.space(2)) {
          name
          actions
        }
      }
      content
    }
  }

  private var name: some View {
    Text(verbatim: title)
      .typeStyle(theme.type.supporting)
      .foregroundStyle(theme.colors.textSecondary)
      .accessibilityAddTraits(.isHeader)
  }
}

/// Changes a request between fields and JSON.
public struct RequestFormPicker: View {
  @Binding private var form: RequestForm
  private let hasFields: Bool
  private let label: String
  private let fieldsLabel: String
  private let jsonLabel: String

  /// Without `hasFields`, the request can only be JSON.
  public init(
    _ form: Binding<RequestForm>, hasFields: Bool, label: String, fieldsLabel: String,
    jsonLabel: String
  ) {
    _form = form
    self.hasFields = hasFields
    self.label = label
    self.fieldsLabel = fieldsLabel
    self.jsonLabel = jsonLabel
  }

  public var body: some View {
    Picker(label, selection: $form) {
      Text(verbatim: fieldsLabel).tag(RequestForm.fields)
      Text(verbatim: jsonLabel).tag(RequestForm.json)
    }
    .pickerStyle(.segmented)
    .labelsHidden()
    .fixedSize()
    .disabled(!hasFields)
  }
}

/// A request as JSON that can be edited, with nothing corrected as it is typed.
public struct JsonRequest: View {
  @Binding private var text: String
  private let label: String
  private let isInvalid: Bool
  @TypeGrowth(relativeTo: .footnote) private var growth: CGFloat
  @Environment(\.theoremTheme) private var theme
  @Environment(\.drawsStill) private var isStill

  public init(_ text: Binding<String>, label: String, isInvalid: Bool = false) {
    _text = text
    self.label = label
    self.isInvalid = isInvalid
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius.element, style: .circular)
    let line = theme.type.code.size * theme.type.code.leading * growth
    editor
      .font(theme.type.font(theme.type.code, scale: growth))
      .foregroundStyle(theme.colors.text)
      .padding(theme.space(2))
      .frame(height: line * CGFloat(Self.rows(of: text)) + theme.space(4))
      .frame(maxWidth: .infinity, alignment: .topLeading)
      .background(theme.colors.body, in: shape)
      .clipShape(shape)
      .overlay(shape.strokeBorder(isInvalid ? theme.colors.error : theme.colors.borderControl))
      // Code reads from the left in every language.
      .environment(\.layoutDirection, .leftToRight)
      .accessibilityLabel(label)
  }

  @ViewBuilder private var editor: some View {
    if isStill {
      Text(verbatim: text).frame(maxHeight: .infinity, alignment: .top)
    } else {
      TextEditor(text: $text)
        .scrollContentBackground(.hidden)
        .autocorrectionDisabled()
        #if os(iOS)
          .textInputAutocapitalization(.never)
          .keyboardType(.asciiCapable)
        #endif
    }
  }

  /// From 8 rows to 24, as the text needs. It scrolls from there.
  static func rows(of text: String) -> Int {
    var rows = 1
    for unit in text.utf8 where unit == 10 {
      rows += 1
      if rows >= 24 { break }
    }
    return min(max(rows, 8), 24)
  }
}

/// Runs a request or stops it, with a note on what is missing.
public struct RunBar: View {
  private let note: String?
  private let isReady: Bool
  private let isRunning: Bool
  private let runLabel: String
  private let runningLabel: String
  private let stopLabel: String
  private let hasShortcuts: Bool
  private let onRun: () -> Void
  private let onStop: (() -> Void)?
  @Environment(\.theoremTheme) private var theme

  /// The note is an error unless `isReady`. ⌘↩ runs too, unless `hasShortcuts` is off. Of the bars
  /// on a screen, only one can have it on.
  public init(
    note: String? = nil, isReady: Bool, isRunning: Bool, runLabel: String, runningLabel: String,
    stopLabel: String, hasShortcuts: Bool = true, onRun: @escaping () -> Void,
    onStop: (() -> Void)? = nil
  ) {
    self.note = note
    self.isReady = isReady
    self.isRunning = isRunning
    self.runLabel = runLabel
    self.runningLabel = runningLabel
    self.stopLabel = stopLabel
    self.hasShortcuts = hasShortcuts
    self.onRun = onRun
    self.onStop = onStop
  }

  public var body: some View {
    HStack(spacing: theme.space(3)) {
      if let note, !note.isEmpty {
        Text(verbatim: note)
          .typeStyle(theme.type.supporting)
          .foregroundStyle(isReady ? theme.colors.textSecondary : theme.colors.textError)
          .fixedSize(horizontal: false, vertical: true)
      }
      Spacer(minLength: 0)
      if isRunning, let onStop {
        Button(action: onStop) { Text(verbatim: stopLabel) }
          .buttonStyle(TheoremButtonStyle(.secondary))
          .keyboardShortcut(hasShortcuts ? .cancelAction : nil)
      }
      Button(action: onRun) { Text(verbatim: runLabel) }
        .buttonStyle(TheoremButtonStyle(.primary, isLoading: isRunning))
        .keyboardShortcut(hasShortcuts ? KeyboardShortcut(.return, modifiers: .command) : nil)
        .disabled(!isReady || isRunning)
        .accessibilityLabel(isRunning ? runningLabel : runLabel)
        .layoutPriority(1)
    }
  }
}
