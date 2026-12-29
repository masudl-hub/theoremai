import Foundation
import Observation
import SwiftUI
import TheoremWire

/// What a view worked out from a value, until the value or the words change.
@MainActor final class Kept<Key: Equatable, Value> {
  private var held: (key: Key, value: Value)?

  func callAsFunction(_ key: Key, _ make: () -> Value) -> Value {
    // why: The read has the view that asks draw again when the words change.
    _ = TheoremLabels.shared.text(.dataYes)
    if let held, held.key == key { return held.value }
    let value = make()
    held = (key, value)
    withObservationTracking {
      _ = TheoremLabels.shared.text(.dataYes)
    } onChange: { [weak self] in
      MainActor.assumeIsolated { self?.held = nil }
    }
    return value
  }
}

/// A value as another type that is written the same way.
func restated<Other: Decodable>(_ value: some Encodable, as other: Other.Type) throws -> Other {
  try OrderedJSON.decode(other, from: OrderedJSON.encode(value))
}

extension MarkdownLabels {
  @MainActor static var screens: MarkdownLabels {
    MarkdownLabels(code: .screens, task: words(.astryxMarkdownTaskList))
  }
}

extension CodeLabels {
  @MainActor static var screens: CodeLabels {
    CodeLabels(
      copy: words(.astryxCodeBlockCopyCode), copied: words(.astryxCodeBlockCopied),
      code: words(.astryxCodeBlockCode),
      diff: words(.astryxCodeBlockDiffLabel, ["language": "{language}"]))
  }
}

extension View {
  /// The viewer over `items`, in the words of the screens.
  func screenMediaViewer(_ items: [MediaItem], index: Binding<Int?>) -> some View {
    let names = items.map(\.label)
    let line = names.enumerated().map { place, name in
      words(
        .astryxLightboxMediaPosition,
        ["alt": .string(name), "index": .int(place + 1), "total": .int(names.count)])
    }
    return mediaViewer(
      items, index: index,
      labels: MediaViewerLabels(
        viewer: words(.astryxLightboxMediaViewer), close: words(.astryxLightboxClose),
        previous: words(.astryxLightboxPrevious), next: words(.astryxLightboxNext),
        zoom: words(.astryxLightboxZoom), zoomedIn: words(.astryxLightboxZoomedIn),
        zoomedOut: words(.astryxLightboxZoomedOut),
        position: { index, _ in line.indices.contains(index - 1) ? line[index - 1] : "" }))
  }
}
