import SwiftUI
import Theorem
import TheoremWire
import UniformTypeIdentifiers

/// What was recorded of a profile's runs: the overview, the charts, the story, the time line and
/// each step. What is open stays open when new records come.
public struct TraceInspector: View {
  private let records: [Wire.TraceRecord]
  @State private var model = TraceModel()

  public init(_ records: [Wire.TraceRecord]) { self.records = records }

  public var body: some View {
    RaisedPane { isWide in
      TracePane(model: model, isWide: isWide) { EmptyView() }
    }
    .follows(records, with: model)
  }
}

extension View {
  /// Reads the records again when they change.
  func follows(_ records: [Wire.TraceRecord], with model: TraceModel) -> some View {
    onChange(of: TraceStamp(records), initial: true) { model.show(records) }
  }
}

/// The inspector over a model. `end` stands at the end of its first row.
struct TracePane<End: View>: View {
  let model: TraceModel
  let isWide: Bool
  @ViewBuilder let end: End
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    if let reading = model.reading, !reading.turns.isEmpty {
      PaneLayout(
        isWide: isWide, label: words(.panelTraceName), 
        detailLabel: model.openSpan?.mark.label ?? words(.panelTraceDetails),
        hasDetail: model.openSpan != nil
      ) {
        if let turn = model.turn {
          TraceTurn(model: model, reading: reading, turn: turn) { controls }.id(turn.id)
        } else {
          TraceConversation(model: model, reading: reading) { controls }
        }
      } detail: {
        if let span = model.openSpan {
          TraceSpanDetail(
            span: span, isWide: isWide, onBack: { model.close() }, onOpen: { model.open($0) }
          )
          .id(span.mark.id)
        }
      }
    } else {
      VStack(spacing: 0) {
        HStack { end }
          .frame(maxWidth: .infinity, alignment: .trailing)
          .padding(theme.space(4))
        if model.isEmpty {
          PaneState(
            icon: .trace, title: words(.panelTraceEmptyTitle),
            message: words(.panelTraceEmptyDescription)
          ) { EmptyView() }
        }
        Spacer(minLength: 0)
      }
    }
  }

  @ViewBuilder private var controls: some View {
    TraceDownload(records: model.records)
    end
  }
}

/// Saves the records as one JSON file.
private struct TraceDownload: View {
  let records: [Wire.TraceRecord]
  @State private var file: Client.TraceFile?
  @State private var isSaving = false

  var body: some View {
    IconButton(.download, label: words(.panelTraceDownload)) {
      Task {
        do {
          file = try await Client.traceFile(records)
          isSaving = true
        } catch { assertionFailure("The shared core failed: \(error)") }
      }
    }
    .fileExporter(
      isPresented: $isSaving, document: file.map { TextFile(text: $0.text) }, contentType: .json,
      defaultFilename: file?.name
    ) { _ in file = nil }
  }
}

private struct TextFile: FileDocument {
  static let readableContentTypes: [UTType] = [.json]
  let text: String

  init(text: String) { self.text = text }

  init(configuration: ReadConfiguration) throws {
    text = String(decoding: configuration.file.regularFileContents ?? Data(), as: UTF8.self)
  }

  func fileWrapper(configuration: WriteConfiguration) -> FileWrapper {
    FileWrapper(regularFileWithContents: Data(text.utf8))
  }
}
