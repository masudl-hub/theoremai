import AVFoundation

/// Turns one channel into the output's sample rate, as one stream.
final class Resampler {
  private let rate: Double
  private let converter: AVAudioConverter?
  private let input: AVAudioFormat?
  private let output: AVAudioFormat?

  /// why unchecked: The converter takes the buffer before its call returns, on the same thread.
  private final class Once: @unchecked Sendable {
    private var buffer: AVAudioPCMBuffer?
    init(_ buffer: AVAudioPCMBuffer) { self.buffer = buffer }
    func take() -> AVAudioPCMBuffer? {
      defer { buffer = nil }
      return buffer
    }
  }

  init(from rate: Double) {
    self.rate = rate
    input = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)
    output = AVAudioFormat(standardFormatWithSampleRate: Mixer.sampleRate, channels: 1)
    if let input, let output {
      converter = AVAudioConverter(from: input, to: output)
    } else {
      converter = nil
    }
  }

  func turn(_ samples: UnsafeBufferPointer<Float>) -> [Float] {
    if rate == Mixer.sampleRate { return Array(samples) }
    let room = AVAudioFrameCount(Double(samples.count) * Mixer.sampleRate / rate) + 64
    guard let converter, let input, let output, let base = samples.baseAddress,
      let from = AVAudioPCMBuffer(
        pcmFormat: input, frameCapacity: AVAudioFrameCount(samples.count)),
      let to = AVAudioPCMBuffer(pcmFormat: output, frameCapacity: room),
      let channel = from.floatChannelData?[0]
    else { return [] }
    channel.update(from: base, count: samples.count)
    from.frameLength = AVAudioFrameCount(samples.count)
    let once = Once(from)
    var error: NSError?
    let status = converter.convert(to: to, error: &error) { _, status in
      let buffer = once.take()
      status.pointee = buffer == nil ? .noDataNow : .haveData
      return buffer
    }
    guard status != .error, let turned = to.floatChannelData?[0] else { return [] }
    return Array(UnsafeBufferPointer(start: turned, count: Int(to.frameLength)))
  }
}
