import Foundation

/// The marks that Foundation's reader takes another way than the web's.
enum MarkdownMarks {
  /// `text` with the styles inside its links, which Foundation drops, and with a pair of single
  /// tildes as the words they are: `H~2~O` strikes nothing.
  static func restored(_ text: AttributedString, from source: String) -> AttributedString {
    guard source.contains("](") || source.contains("][") || source.contains("~") else { return text }
    var restored = AttributedString()
    for run in text.runs {
      var part = AttributedString(text[run.range])
      let isStruck = run.inlinePresentationIntent?.contains(.strikethrough) == true
      // Finding a place reads the source from its start, so only what may need it does.
      if run.link != nil || isStruck, let position = run.markdownSourcePosition,
        let place = Range(position, in: source)
      {
        if run.link != nil, let words = linkWords(in: source, around: place) {
          part = styled(part, as: words)
        } else if isStruck, isSingle(source[..<place.lowerBound].reversed()),
          isSingle(source[place.upperBound...])
        {
          part.inlinePresentationIntent?.remove(.strikethrough)
          part = tilde(like: part) + part + tilde(like: part)
        }
      }
      restored.append(part)
    }
    return restored
  }

  private static func isSingle(_ marks: some Sequence<Character>) -> Bool {
    marks.prefix { $0 == "~" }.count == 1
  }

  private static func tilde(like part: AttributedString) -> AttributedString {
    var mark = AttributedString("~")
    mark.presentationIntent = part.runs.first?.presentationIntent
    return mark
  }

  /// What a link has in its brackets, marks and all, or nil where it has no mark.
  private static func linkWords(in source: String, around place: Range<String.Index>) -> Substring? {
    let marks: Set<Character> = ["*", "_", "`", "~"]
    let before = source[..<place.lowerBound].reversed().prefix { marks.contains($0) }.count
    let after = source[place.upperBound...].prefix { marks.contains($0) }.count
    let start = source.index(place.lowerBound, offsetBy: -before)
    let end = source.index(place.upperBound, offsetBy: after)
    guard start > source.startIndex, source[source.index(before: start)] == "[",
      end < source.endIndex, source[end] == "]"
    else { return nil }
    let words = source[start..<end]
    return words.contains(where: marks.contains) ? words : nil
  }

  private static func styled(_ link: AttributedString, as words: Substring) -> AttributedString {
    let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnly)
    guard let read = try? AttributedString(markdown: String(words), options: options),
      String(read.characters) == String(link.characters)
    else { return link }
    var styled = AttributedString()
    for run in read.runs {
      var part = AttributedString(String(read[run.range].characters))
      part.mergeAttributes(link.runs.first?.attributes ?? AttributeContainer())
      let intent = (part.inlinePresentationIntent ?? []).union(run.inlinePresentationIntent ?? [])
      if !intent.isEmpty { part.inlinePresentationIntent = intent }
      styled.append(part)
    }
    return styled
  }
}
