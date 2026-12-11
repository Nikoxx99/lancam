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

  // Scratch storage belongs exclusively to audioQueue and never holds an extra chunk in flight.
  private var inputBuffer: AVAudioPCMBuffer?
  private var outputBuffer: AVAudioPCMBuffer?

  func convert(_ sample: CMSampleBuffer, pts: UInt64) -> Data? {
    guard
      let description = CMSampleBufferGetFormatDescription(sample),
      let asbdPointer = CMAudioFormatDescriptionGetStreamBasicDescription(description)
    else { return nil }

    var asbd = asbdPointer.pointee
    let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))
    guard frames > 0 else { return nil }
    // A single mono channel is already interleaved on the wire regardless of its layout flag.
    if asbd.mFormatID == kAudioFormatLinearPCM, asbd.mSampleRate == Double(Self.sampleRate),
      asbd.mChannelsPerFrame == 1, asbd.mBitsPerChannel == 16, asbd.mBytesPerFrame == 2,
      asbd.mFormatFlags & kAudioFormatFlagIsSignedInteger != 0,
      asbd.mFormatFlags & (kAudioFormatFlagIsBigEndian | kAudioFormatFlagIsFloat) == 0,
      let block = CMSampleBufferGetDataBuffer(sample), CMBlockBufferGetDataLength(block) == Int(frames) * 2
    {
      if converter != nil { reset() }
      return StreamPacket.make(.audio, pts: pts, length: Int(frames) * 2) { bytes in
        guard let base = bytes.baseAddress else { return false }
        return CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: bytes.count, destination: base) == noErr
      }
    }
    guard asbd.mSampleRate > 0 else { return nil }
    if inFormat == nil || !Self.same(inFormat!.streamDescription.pointee, asbd) {
      reset()
      guard let format = AVAudioFormat(streamDescription: &asbd),
        let resampler = AVAudioConverter(from: format, to: outFormat)
      else { return nil }
      inFormat = format
      converter = resampler
    }
    guard let inFormat, let converter else { return nil }

    if (inputBuffer?.frameCapacity ?? 0) < frames {
      inputBuffer = AVAudioPCMBuffer(pcmFormat: inFormat, frameCapacity: frames)
    }
    guard let input = inputBuffer else { return nil }
    input.frameLength = frames
    let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(
      sample, at: 0, frameCount: Int32(frames), into: input.mutableAudioBufferList
    )
    guard status == noErr else { return nil }

    let capacity = AVAudioFrameCount(Double(frames) * outFormat.sampleRate / inFormat.sampleRate) + 64
    if (outputBuffer?.frameCapacity ?? 0) < capacity {
      outputBuffer = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: capacity)
    }
    guard let output = outputBuffer else { return nil }
    output.frameLength = 0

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
    if error != nil {
      reset()
      return nil
    }
    guard output.frameLength > 0, let channel = output.int16ChannelData else { return nil }
    let length = Int(output.frameLength) * MemoryLayout<Int16>.size * Self.channels
    return StreamPacket.make(.audio, pts: pts, length: length) { bytes in
      bytes.copyMemory(from: UnsafeRawBufferPointer(start: channel[0], count: length))
      return true
    }
  }

  func reset() {
    inFormat = nil
    converter = nil
    inputBuffer = nil
    outputBuffer = nil
  }

  private static func same(_ a: AudioStreamBasicDescription, _ b: AudioStreamBasicDescription) -> Bool {
    a.mSampleRate == b.mSampleRate && a.mFormatID == b.mFormatID && a.mFormatFlags == b.mFormatFlags
      && a.mChannelsPerFrame == b.mChannelsPerFrame && a.mBitsPerChannel == b.mBitsPerChannel
      && a.mBytesPerFrame == b.mBytesPerFrame
  }
}
