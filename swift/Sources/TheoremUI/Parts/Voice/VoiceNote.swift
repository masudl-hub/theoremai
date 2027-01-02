import SwiftUI

/// The words of a voice note.
public struct VoiceNoteLabels: Sendable, Hashable {
  public var play: String
  public var pause: String
  public var remove: String

  public init(play: String, pause: String, remove: String = "") {
    self.play = play
    self.pause = pause
    self.remove = remove
  }
}

/// A recorded clip as a small card with a wave. A tap plays or pauses it.
public struct VoiceNote: View {
  private let url: URL?
  private let mimeType: String?
  private let labels: VoiceNoteLabels
  private let onRemove: (() -> Void)?
  @State private var playback = MediaPlayback()
  @State private var isWaiting = false
  @Environment(\.theoremTheme) private var theme

  /// `url` can be a web address, a file or a `data:` address.
  public init(
    url: URL?, mimeType: String? = nil, labels: VoiceNoteLabels, onRemove: (() -> Void)? = nil
  ) {
    self.url = url
    self.mimeType = mimeType
    self.labels = labels
    self.onRemove = onRemove
  }

  public var body: some View {
    let isPlaying = playback.isPlaying
    Button(action: toggle) {
      InkWaveform(.pill, status: isPlaying ? .speaking : .ready, isFrozen: !isPlaying) {
        InkWaveLevels(output: Self.level(at: Date.timeIntervalSinceReferenceDate))
      }
      .foregroundStyle(theme.colors.icon)
      .padding(.horizontal, theme.space(2))
      .padding(.top, theme.space(2))
      .frame(width: 160, height: 64)
      .background(theme.colors.card, in: shape)
      .clipShape(shape)
      .overlay(shape.strokeBorder(theme.colors.border))
      .overlay { if isWaiting { ProgressView().controlSize(.small) } }
      .opacity(playback.hasFailed ? 0.5 : 1)
    }
    .buttonStyle(PressableRowStyle())
    .disabled(playback.hasFailed)
    .accessibilityLabel(isPlaying ? labels.pause : labels.play)
    .accessibilityAddTraits(.startsMediaSession)
    .help(isPlaying ? labels.pause : labels.play)
    .overlay(alignment: .topTrailing) {
      if let onRemove {
        Button(action: onRemove) {
          IconView(.close, size: 9)
            .foregroundStyle(theme.colors.onAccent)
            .frame(width: 20, height: 20)
            .background(theme.colors.accent, in: Circle())
            .touchTarget(20)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(labels.remove)
        .help(labels.remove)
        .offset(x: 6, y: -6)
      }
    }
    .onChange(of: url) { playback.close() }
    .onDisappear { playback.close() }
  }

  private func toggle() {
    guard playback.player == nil else { return playback.toggle() }
    guard !isWaiting else { return }
    isWaiting = true
    Task {
      await playback.open(url, mimeType: mimeType)
      isWaiting = false
      playback.play()
    }
  }

  private var shape: RoundedRectangle {
    RoundedRectangle(cornerRadius: theme.radius.card, style: .circular)
  }

  /// A soft swell that stands in for the clip's own loudness.
  static func level(at seconds: Double) -> Double {
    0.28 + 0.22 * (0.5 + 0.5 * sin(seconds * 8))
  }
}
