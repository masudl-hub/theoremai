import ImageIO
import SwiftUI
import Theorem
import TheoremWire
import UniformTypeIdentifiers

/// A decision's answers: one card for each question, in the order that the profile asks them, and
/// one quiet line for the model, the time, the tokens and the cost.
public struct TheoremDecisionAnswers: View {
  /// What the answers were asked about. A box answer is cut from an image here.
  public struct Asked {
    public var images: [String: Client.DecisionAsset]
    public var state: JSONValue

    public init(images: [String: Client.DecisionAsset], state: JSONValue) {
      self.images = images
      self.state = state
    }
  }

  private let iface: Client.DecisionInterface
  private let result: Client.DecisionReplyResult
  private let elapsedMs: Double?
  private let isStale: Bool
  private let asked: Asked?
  private let questionText: [String: String]
  private let onQuestion: ((String) -> Void)?

  /// - Parameters:
  ///   - elapsedMs: how long the decision took, for the line under the answers.
  ///   - isStale: whether a newer decision runs. The answers are dim until it ends.
  ///   - asked: without it, a box is drawn in a plain frame.
  ///   - questionText: the text of each question by its id. The host does not send a question's
  ///     instructions, so only what is given here shows.
  ///   - onQuestion: opens a question where it is set up. Each answer then has a button for it.
  public init(
    iface: Client.DecisionInterface, result: Client.DecisionReplyResult, elapsedMs: Double? = nil,
    isStale: Bool = false, asked: Asked? = nil, questionText: [String: String] = [:],
    onQuestion: ((String) -> Void)? = nil
  ) {
    self.iface = iface
    self.result = result
    self.elapsedMs = elapsedMs
    self.isStale = isStale
    self.asked = asked
    self.questionText = questionText
    self.onQuestion = onQuestion
  }

  public var body: some View {
    let tokens = result.usage?.inputTokens
    ResultStack(
      meta: Client.ResultMetaResult(
        model: result.model,
        usage: result.usage.map {
          .init(inputTokens: $0.inputTokens, costUsd: $0.costUsd)
        },
        elapsedMs: elapsedMs,
        tokens: words(.decisionTokens, ["count": JSONValue(number: tokens ?? 0)])),
      isStale: isStale
    ) {
      CardWall(minWidth: 260) {
        ForEach(iface.questions.filter { result.answers[$0.id] != nil }, id: \.id) { question in
          if let answer = result.answers[question.id] {
            card(question, answer).arrives(question.id)
          }
        }
      }
    }
  }

  @ViewBuilder private func card(
    _ question: Client.DecisionQuestionView, _ answer: Client.DecisionAnswer
  ) -> some View {
    let head = AnswerHead(
      title: [question.id, question.type.words].compactMap(\.self).joined(separator: " · "),
      detail: questionText[question.id],
      edit: onQuestion.map { open in
        (words(.decisionEditQuestion, ["question": .string(question.id)]), { open(question.id) })
      })
    switch answer {
    case .choice(let answer): ChoiceAnswer(head: head, answer: answer, labels: question.labels)
    case .score(let answer): ScoreAnswer(head: head, answer: answer, labels: question.labels)
    case .noul(let answer): AnswerCard(head: head, value: Formats.decimal(answer.noul)) {}
    case .box(let answer):
      BoxAnswer(
        head: head, answer: answer,
        source: asked.flatMap { asked in
          shared(nil) {
            try Client.boxSource(asked.images, state: asked.state, image: question.image)
          }
        })
    case .unknown: AnswerCard(head: head) {}
    }
  }
}

extension Client.DecisionQuestionViewType {
  @MainActor fileprivate var words: String? {
    switch self {
    case .choice: TheoremUI.words(.decisionTypeChoice)
    case .noul: TheoremUI.words(.decisionTypeNoul)
    case .score: TheoremUI.words(.decisionTypeScore)
    case .box: TheoremUI.words(.decisionTypeBox)
    case .unknown: nil
    }
  }
}

private struct AnswerHead {
  let title: String
  let detail: String?
  let edit: (label: String, open: () -> Void)?
}

private struct AnswerCard<Content: View>: View {
  let head: AnswerHead
  var value: String?
  var note: String?
  @ViewBuilder let content: Content

  var body: some View {
    ChartCard(title: head.title, detail: head.detail, value: value, note: note) {
      if let edit = head.edit { IconButton(.edit, label: edit.label, size: 14, action: edit.open) }
    } content: {
      content
    }
  }
}

@MainActor private func confidence(_ share: Double) -> String {
  words(.decisionConfidence, ["percent": .string(Formats.percent(share))])
}

@MainActor private func option(_ label: String, _ share: Double) -> String {
  words(.decisionOption, ["label": .string(label), "percent": .string(Formats.percent(share))])
}

private struct ChoiceAnswer: View {
  let head: AnswerHead
  let answer: Client.DecisionAnswerChoice
  let labels: [String]
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    AnswerCard(head: head, value: answer.choice, note: confidence(answer.confidence)) {
      VStack(alignment: .leading, spacing: theme.space(2)) {
        ForEach(options, id: \.label) { row in
          VStack(alignment: .leading, spacing: theme.space(1)) {
            HStack(alignment: .firstTextBaseline, spacing: theme.space(2)) {
              Text(verbatim: row.label)
                .foregroundStyle(theme.colors.textSecondary)
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
              Text(verbatim: Formats.percent(row.share))
                .foregroundStyle(theme.colors.text)
                .fixedSize()
            }
            .typeStyle(theme.type.supporting, tabular: true)
            ShareBar(share: row.share, isLead: row.label == answer.choice)
          }
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(option(row.label, row.share))
        }
      }
    }
  }

  // why: The probabilities come in no order, so options that are as likely keep the question's.
  private var options: [(label: String, share: Double)] {
    let place = Dictionary(labels.enumerated().map { ($1, $0) }, uniquingKeysWith: min)
    return answer.probabilities.map { (label: $0.key, share: $0.value) }.sorted {
      if $0.share != $1.share { return $0.share > $1.share }
      let (one, other) = (place[$0.label] ?? .max, place[$1.label] ?? .max)
      return one == other ? $0.label < $1.label : one < other
    }
  }
}

/// How likely each level is, as a column, with a mark where the score falls between them.
private struct ScoreAnswer: View {
  let head: AnswerHead
  let answer: Client.DecisionAnswerScore
  let labels: [String]
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let nearest = min(max(answer.score.rounded(), 0), Double(max(labels.count - 1, 0)))
    let lead = Int(nearest)
    AnswerCard(
      head: head,
      value: labels.indices.contains(lead)
        ? Self.shortName(labels[lead]) : Formats.decimal(answer.score),
      note: [
        words(
          .decisionScoreOf,
          [
            "score": .string(Formats.decimal(answer.score)),
            "max": .string(Formats.decimal(Double(labels.count - 1))),
          ]),
        confidence(answer.confidence),
      ].joined(separator: " · ")
    ) {
      if !labels.isEmpty {
        VStack(alignment: .leading, spacing: theme.space(1)) {
          columns(lead: lead)
          HStack(spacing: 4) {
            ForEach(Array(labels.enumerated()), id: \.offset) { _, label in
              Text(verbatim: Self.shortName(label))
                .typeStyle(theme.type.supporting)
                .foregroundStyle(theme.colors.textSecondary)
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
                .help(label)
            }
          }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
          labels.enumerated().map { option($1, share(of: $0)) }.joined(separator: "; "))
      }
    }
  }

  private func columns(lead: Int) -> some View {
    HStack(alignment: .bottom, spacing: 4) {
      ForEach(labels.indices, id: \.self) { level in
        RoundedRectangle(cornerRadius: 4)
          .fill(theme.charts.style(level == lead ? .clear : .shade2, in: scheme))
          .frame(height: 56 * CGFloat(min(max(share(of: level), 0.04), 1)))
          .frame(maxWidth: .infinity)
      }
    }
    .frame(height: 56, alignment: .bottom)
    .overlay(alignment: .leading) {
      GeometryReader { room in
        let place = min(max((answer.score + 0.5) / Double(labels.count), 0), 1)
        DashedRule()
          .stroke(theme.colors.textSecondary, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
          .frame(width: 1.5)
          .padding(.leading, room.size.width * CGFloat(place))
      }
      .padding(.vertical, -4)
    }
  }

  private func share(of level: Int) -> Double { answer.probabilities[String(level)] ?? 0 }

  /// The words before a level's colon or dash, where they are few: "Low: easy to undo" is "Low".
  static func shortName(_ label: String) -> String {
    guard let end = label.firstRange(of: /[:—–]\s/) else { return label }
    let head = label[..<end.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines)
    return head.isEmpty || head.utf16.count > 32 ? label : head
  }
}

private struct DashedRule: Shape {
  func path(in rect: CGRect) -> Path {
    Path {
      $0.move(to: CGPoint(x: rect.midX, y: rect.minY))
      $0.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
    }
  }
}

/// A box cut from its image, or drawn in a frame that stands for the image where none is known.
private struct BoxAnswer: View {
  let head: AnswerHead
  let answer: Client.DecisionAnswerBox
  let source: Client.DecisionAsset?

  var body: some View {
    let box = answer.box
    let edges = words(
      .decisionBoxEdges,
      [
        "left": .string(Formats.percent(box.left)), "top": .string(Formats.percent(box.top)),
        "right": .string(Formats.percent(box.right)),
        "bottom": .string(Formats.percent(box.bottom)),
      ])
    AnswerCard(head: head, value: edges, note: confidence(answer.confidence)) {
      if let source, box.right > box.left, box.bottom > box.top {
        BoxCrop(source: source, box: box, caption: "\(head.title): \(edges)")
      } else {
        BoxFrame(box: box)
      }
    }
  }
}

private struct BoxFrame: View {
  let box: Client.DecisionBox
  @Environment(\.theoremTheme) private var theme
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    GeometryReader { room in
      RoundedRectangle(cornerRadius: 2)
        .fill(theme.charts.style(.clear, in: scheme))
        .frame(
          width: max(0, room.size.width * CGFloat(box.right - box.left)),
          height: max(0, room.size.height * CGFloat(box.bottom - box.top))
        )
        .offset(x: room.size.width * CGFloat(box.left), y: room.size.height * CGFloat(box.top))
    }
    .environment(\.layoutDirection, .leftToRight)
    .frame(height: 72)
    .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(theme.colors.border))
    .accessibilityHidden(true)
  }
}

/// The part of the image in the box. It opens the whole image with the box marked.
private struct BoxCrop: View {
  let source: Client.DecisionAsset
  let box: Client.DecisionBox
  let caption: String
  @State private var marked: String?
  @State private var open: Int?
  @State private var isMarking = false
  @Environment(\.self) private var environment
  @Environment(\.theoremTheme) private var theme

  var body: some View {
    let src = shared("") { try Client.imageSrc(source) }
    MediaReader(url: URL(string: src)) { state in
      switch state {
      case .loaded(let picture):
        Button {
          show(picture)
        } label: {
          crop(picture)
        }
        .buttonStyle(PressableRowStyle())
        .accessibilityLabel(words(.decisionOpenBox))
        .accessibilityValue(words(.decisionBoxIn))
        .help(words(.decisionOpenBox))
      case .loading: Color.clear.frame(height: 72)
      case .failed: BoxFrame(box: box)
      }
    }
    .screenMediaViewer(
      [
        MediaItem(
          id: caption, url: URL(string: marked ?? src), mimeType: "image/png",
          name: words(.decisionBoxMarked), label: words(.decisionBoxMarked),
          fallback: words(.decisionBoxMarked), caption: caption)
      ], index: $open)
  }

  @ViewBuilder private func crop(_ picture: Picture) -> some View {
    if let cut = shared(nil, { try Client.cropOf(box) as Client.CropOf? }) {
      let ratio = picture.ratio * CGFloat((box.right - box.left) / (box.bottom - box.top))
      Color.clear
        .aspectRatio(max(ratio, 0.001), contentMode: .fit)
        .overlay(alignment: .topLeading) {
          GeometryReader { room in
            PictureFace(picture: picture)
              .frame(
                width: room.size.width * CGFloat(cut.width / 100),
                height: room.size.height * CGFloat(cut.height / 100)
              )
              .offset(
                x: room.size.width * CGFloat(cut.left / 100),
                y: room.size.height * CGFloat(cut.top / 100))
          }
          .environment(\.layoutDirection, .leftToRight)
        }
        .clipShape(RoundedRectangle(cornerRadius: 4))
        .frame(maxHeight: 168)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
  }

  private func show(_ picture: Picture) {
    guard !isMarking else { return }
    isMarking = true
    let image = picture.frames[0]
    let rect = shared(nil) {
      try Client.boxRect(box, width: Double(image.width), height: Double(image.height))
        as Client.BoxRect?
    }
    let (outline, shade) = (color(theme.colors.accent), color(theme.colors.overlay))
    Task {
      let png = await Task.detached {
        rect.flatMap { MarkedBox.png(image, $0, outline: outline, shade: shade) }
      }.value
      marked = png.map { "data:image/png;base64,\($0.base64EncodedString())" }
      isMarking = false
      open = 0
    }
  }

  private func color(_ color: ThemeColor) -> CGColor {
    color.color(in: environment.colorScheme).resolve(in: environment).cgColor
  }
}

/// The whole image with the box outlined and the rest shaded.
enum MarkedBox {
  /// How much of the shade's colour lies over the rest of the image.
  private static let shadeAlpha: CGFloat = 0.45

  static func png(_ image: CGImage, _ rect: Client.BoxRect, outline: CGColor, shade: CGColor)
    -> Data?
  {
    let whole = CGRect(x: 0, y: 0, width: image.width, height: image.height)
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
      let canvas = CGContext(
        data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
        space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    canvas.draw(image, in: whole)
    // A canvas here counts from the bottom, and a box from the top.
    let box = CGRect(
      x: rect.x, y: whole.height - rect.y - rect.height, width: rect.width, height: rect.height)
    canvas.setFillColor(shade)
    canvas.setAlpha(shadeAlpha)
    canvas.addRects([whole, box])
    canvas.fillPath(using: .evenOdd)
    canvas.setAlpha(1)
    canvas.setStrokeColor(outline)
    canvas.stroke(box, width: rect.line)
    let data = NSMutableData()
    guard let drawn = canvas.makeImage(),
      let file = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
    else { return nil }
    CGImageDestinationAddImage(file, drawn, nil)
    return CGImageDestinationFinalize(file) ? data as Data : nil
  }
}
