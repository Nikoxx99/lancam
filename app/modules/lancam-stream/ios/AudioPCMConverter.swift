import AVFoundation
import CoreMedia

/// Converts whatever the selected microphone delivers (48 kHz built-in, 16/24 kHz Bluetooth HFP,
/// stereo USB…) into the wire format: 48 kHz, mono, signed 16-bit little-endian PCM.
/// Raw PCM costs ~0.8 Mbps and zero codec delay, which is the right trade-off on a LAN.
final class AudioPCMConverter {
  static let sampleRate = 48_000
  static let channels = 1

  private let outFormat = AVAudioFormat(
    commonFormat: .pcmFormatInt16,
    sampleRate: Double(AudioPCMConverter.sampleRate),
    channels: AVAudioChannelCount(AudioPCMConverter.channels),
    interleaved: true
  )!
  private var inFormat: AVAudioFormat?
  private var converter: AVAudioConverter?

  func convert(_ sample: CMSampleBuffer) -> Data? {
    guard
      let description = CMSampleBufferGetFormatDescription(sample),
      let asbdPointer = CMAudioFormatDescriptionGetStreamBasicDescription(description)
    else { return nil }

    var asbd = asbdPointer.pointee
    if inFormat == nil || !Self.same(inFormat!.streamDescription.pointee, asbd) {
      guard let format = AVAudioFormat(streamDescription: &asbd) else { return nil }
      inFormat = format
      converter = AVAudioConverter(from: format, to: outFormat)
    }
    guard let inFormat, let converter else { return nil }

    let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))
    guard frames > 0, let input = AVAudioPCMBuffer(pcmFormat: inFormat, frameCapacity: frames) else { return nil }
    input.frameLength = frames
    let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(
      sample, at: 0, frameCount: Int32(frames), into: input.mutableAudioBufferList
    )
    guard status == noErr else { return nil }

    let capacity = AVAudioFrameCount(Double(frames) * outFormat.sampleRate / inFormat.sampleRate) + 64
    guard let output = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: capacity) else { return nil }

    var consumed = false
    var error: NSError?
    // `.noDataNow` (not end-of-stream) keeps the resampler state between chunks: no clicks.
    _ = converter.convert(to: output, error: &error) { _, inputStatus in
      if consumed {
        inputStatus.pointee = .noDataNow
        return nil
      }
      consumed = true
      inputStatus.pointee = .haveData
      return input
    }
    guard error == nil, output.frameLength > 0, let channel = output.int16ChannelData else { return nil }
    return Data(bytes: channel[0], count: Int(output.frameLength) * MemoryLayout<Int16>.size * Self.channels)
  }

  func reset() {
    inFormat = nil
    converter = nil
  }

  private static func same(_ a: AudioStreamBasicDescription, _ b: AudioStreamBasicDescription) -> Bool {
    a.mSampleRate == b.mSampleRate && a.mFormatID == b.mFormatID && a.mFormatFlags == b.mFormatFlags
      && a.mChannelsPerFrame == b.mChannelsPerFrame && a.mBitsPerChannel == b.mBitsPerChannel
      && a.mBytesPerFrame == b.mBytesPerFrame
  }
}
