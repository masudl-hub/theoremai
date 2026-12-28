import SwiftUI
import TheoremWire

/// What the person answered to a card: each question with its answer, or a line that they skipped.
struct AskAnswersList: View {
  let card: Client.AskCard
  let response: Wire.AskResponse
  let files: [Client.SentFile]
  /// The profile's own words, which the answers are read in.
  var labels: Client.Labels?
  var dateText: (@MainActor (String) -> String)?
  @State private var kept = Kept<Asked, [Said]>()
  @Environment(\.theoremTheme) private var theme

  private struct Asked: Equatable {
    let card: Client.AskCard
    let answers: [Wire.Answer]
    let labels: Client.Labels?
  }

  private struct Said: Identifiable {
    let id: String
    let question: Client.AskQuestion
    let answer: Client.AskAnswer
    let words: String
  }

  var body: some View {
    switch response {
    case .skipped:
      Text(verbatim: words(.askSkipped)).typeStyle(theme.type.supporting)
        .foregroundStyle(theme.colors.textSecondary)
        .fixedSize(horizontal: false, vertical: true)
    case .answered(let answered):
      let said = kept(Asked(card: card, answers: answered.answers, labels: labels)) {
        read(answered.answers)
      }
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ForEach(said) { line in
          VStack(alignment: .leading, spacing: theme.space(0.5)) {
            Text(verbatim: line.question.label ?? "").typeStyle(theme.type.supporting)
              .foregroundStyle(theme.colors.textSecondary)
              .fixedSize(horizontal: false, vertical: true)
            if case .mediaUpload(let upload) = line.answer, upload.mode == .answered,
              let value = upload.value
            {
              AnsweredFiles(uploads: value, files: files, label: line.question.label ?? "")
            } else {
              Text(verbatim: dates(of: line.answer) ?? line.words)
                .typeStyle(theme.type.body)
                .foregroundStyle(theme.colors.text)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
            }
          }
          .accessibilityElement(children: .contain)
        }
      }
    case .unknown: EmptyView()
    }
  }

  private func read(_ answers: [Wire.Answer]) -> [Said] {
    var byQuestion: [String: Client.AskAnswer] = [:]
    for answer in answers {
      let asked = Client.AskAnswer(answer)
      if let id = asked.questionId { byQuestion[id] = asked }
    }
    return card.questions.compactMap { question in
      guard let id = question.id, let answer = byQuestion[id] else { return nil }
      return Said(
        id: id, question: question, answer: answer,
        words: shared("") { try Client.askAnswerText(question, answer: answer, labels: labels) })
    }
  }

  private func dates(of answer: Client.AskAnswer) -> String? {
    guard case .date(let date) = answer, date.mode == .answered, let value = date.value else {
      return nil
    }
    let start = read(day: value.start)
    if value.start == value.end { return start }
    return words(
      .askAnswerDateRange, ["start": .string(start), "end": .string(read(day: value.end))])
  }

  private func read(day: String) -> String { dateText?(day) ?? CalendarDay.text(day) }
}

/// A day with no clock, such as `2026-03-14`, as people read one.
enum CalendarDay {
  @MainActor static func text(_ day: String) -> String {
    let utc = TimeZone.gmt
    guard let date = try? Date(day, strategy: .iso8601.year().month().day()) else { return day }
    var style = Date.FormatStyle(locale: Formats.locale, timeZone: utc)
    style.calendar.timeZone = utc
    return date.formatted(style.weekday(.abbreviated).day().month(.abbreviated).year())
  }
}

/// The files an answer names, as tiles that open one viewer.
private struct AnsweredFiles: View {
  let uploads: [Wire.MediaUploadValue]
  let files: [Client.SentFile]
  let label: String
  @State private var open: Int?
  @Environment(\.toolMediaAddresses) private var addresses
  @Environment(\.theoremTheme) private var theme

  private struct Named {
    let name: String
    let isPhoto: Bool
    let isFinding: Bool
    let item: MediaItem
  }

  private func reference(_ file: Client.SentFile) -> Client.ToolOutputRefPart? {
    file.uri.map { .saved(file.type, or: .document, file.mimeType, $0, file.metadata) }
  }

  var body: some View {
    let named = uploads.compactMap { upload -> Named? in
      guard files.indices.contains(upload.attachment) else { return nil }
      let file = files[upload.attachment]
      let saved = reference(file).map { addresses?.address(of: $0) ?? .none }
      let name = file.name.isEmpty ? label : file.name
      let isVideo = file.mimeType.hasPrefix("video/")
      return Named(
        name: name, isPhoto: file.mimeType.hasPrefix("image/"), isFinding: saved == .asking,
        item: MediaItem(
          id: String(upload.attachment), kind: isVideo ? .video : .image,
          url: saved.map(\.url)
            ?? MediaSource.url(mimeType: file.mimeType, data: file.data, uri: nil),
          mimeType: file.mimeType, name: name, label: name, fallback: name))
    }
    let shown = named.map(\.item).filter { $0.url != nil }
    FlowLayout(gap: theme.space(2), lineGap: theme.space(2)) {
      ForEach(named, id: \.item.id) { file in
        FileTile(
          name: file.name, label: file.item.mimeType ?? "", mimeType: file.item.mimeType,
          url: file.isPhoto ? file.item.url : nil,
          onOpen: file.item.url == nil
            ? nil : { open = shown.firstIndex { $0.id == file.item.id } }
        )
        .overlay(alignment: .top) {
          if file.isFinding { ProgressView().controlSize(.small).padding(.top, theme.space(6)) }
        }
      }
    }
    .screenMediaViewer(shown, index: $open)
    .task(id: files) { await addresses?.find(files.compactMap(reference)) }
  }
}

extension Client.ToolOutputRefPart {
  /// The reference a saved file is found by. `other` names its kind when the file does not.
  static func saved(
    _ type: Wire.UserFileType?, or other: Wire.UserFileType, _ mimeType: String, _ uri: String,
    _ metadata: JSONObject?, description: String? = nil
  ) -> Client.ToolOutputRefPart {
    Client.ToolOutputRefPart(
      description: description, metadata: metadata, type: type ?? other, mimeType: mimeType,
      uri: uri)
  }
}

extension Client.AskAnswer {
  /// The answer as the client's own type, which tells the same cases.
  fileprivate init(_ answer: Wire.Answer) {
    self = (try? restated(answer, as: Client.AskAnswer.self)) ?? .unknown(.null)
  }
}
