import CoreMedia
import Foundation
import VideoToolbox

/// Hardware H.264 encoder tuned for interactive latency (WWDC21 "low-latency video encoding"):
/// low-latency rate control, no B-frames, real-time priority, speed over quality.
/// Emits Annex-B access units; keyframes carry SPS/PPS in-band so the PC can join at any keyframe.
final class VideoEncoder {
  typealias Output = (_ data: Data, _ keyframe: Bool, _ pts: CMTime) -> Void

  let width: Int32
  let height: Int32
  let fps: Int
  private(set) var bitrate: Int
  private var session: VTCompressionSession?
  private let onOutput: Output
  private static let startCode: [UInt8] = [0, 0, 0, 1]

  init(width: Int, height: Int, fps: Int, bitrate: Int, onOutput: @escaping Output) throws {
    self.width = Int32(width)
    self.height = Int32(height)
    self.fps = fps
    self.bitrate = bitrate
    self.onOutput = onOutput

    let spec = [kVTVideoEncoderSpecification_EnableLowLatencyRateControl as String: true] as CFDictionary
    var created: VTCompressionSession?
    let status = VTCompressionSessionCreate(
      allocator: kCFAllocatorDefault,
      width: self.width,
      height: self.height,
      codecType: kCMVideoCodecType_H264,
      encoderSpecification: spec,
      imageBufferAttributes: nil,
      compressedDataAllocator: nil,
      outputCallback: nil,
      refcon: nil,
      compressionSessionOut: &created
    )
    guard status == noErr, let created else {
      throw LanCamError.encoder("No pude iniciar el codificador de video (\(status)).")
    }
    session = created

    set(kVTCompressionPropertyKey_RealTime, kCFBooleanTrue)
    if !set(kVTCompressionPropertyKey_ProfileLevel, kVTProfileLevel_H264_ConstrainedHigh_AutoLevel) {
      set(kVTCompressionPropertyKey_ProfileLevel, kVTProfileLevel_H264_High_AutoLevel)
    }
    set(kVTCompressionPropertyKey_AllowFrameReordering, kCFBooleanFalse)
    set(kVTCompressionPropertyKey_ExpectedFrameRate, NSNumber(value: fps))
    set(kVTCompressionPropertyKey_MaxKeyFrameInterval, NSNumber(value: fps * 2))
    set(kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration, NSNumber(value: 2))
    set(kVTCompressionPropertyKey_PrioritizeEncodingSpeedOverQuality, kCFBooleanTrue)
    set(kVTCompressionPropertyKey_ColorPrimaries, kCVImageBufferColorPrimaries_ITU_R_709_2)
    set(kVTCompressionPropertyKey_TransferFunction, kCVImageBufferTransferFunction_ITU_R_709_2)
    set(kVTCompressionPropertyKey_YCbCrMatrix, kCVImageBufferYCbCrMatrix_ITU_R_709_2)
    setBitrate(bitrate)
    VTCompressionSessionPrepareToEncodeFrames(created)
  }

  deinit {
    invalidate()
  }

  func setBitrate(_ value: Int) {
    bitrate = value
    set(kVTCompressionPropertyKey_AverageBitRate, NSNumber(value: value))
    // Hard cap at 1.5x average over any 1 s window keeps Wi-Fi bursts (and queueing delay) bounded.
    let limits = [NSNumber(value: Double(value) * 1.5 / 8), NSNumber(value: 1.0)] as CFArray
    set(kVTCompressionPropertyKey_DataRateLimits, limits)
  }

  func encode(_ pixelBuffer: CVPixelBuffer, pts: CMTime, forceKeyframe: Bool) {
    guard let session else { return }
    let props: CFDictionary? = forceKeyframe
      ? [kVTEncodeFrameOptionKey_ForceKeyFrame as String: true] as CFDictionary
      : nil
    VTCompressionSessionEncodeFrame(
      session,
      imageBuffer: pixelBuffer,
      presentationTimeStamp: pts,
      duration: .invalid,
      frameProperties: props,
      infoFlagsOut: nil
    ) { [weak self] status, _, sampleBuffer in
      guard status == noErr, let sampleBuffer, let self else { return }
      self.emit(sampleBuffer)
    }
  }

  func invalidate() {
    guard let session else { return }
    VTCompressionSessionCompleteFrames(session, untilPresentationTimeStamp: .invalid)
    VTCompressionSessionInvalidate(session)
    self.session = nil
  }

  @discardableResult
  private func set(_ key: CFString, _ value: CFTypeRef?) -> Bool {
    guard let session else { return false }
    return VTSessionSetProperty(session, key: key, value: value) == noErr
  }

  private func emit(_ sample: CMSampleBuffer) {
    guard let block = CMSampleBufferGetDataBuffer(sample) else { return }
    let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]]
    let notSync = (attachments?.first?[kCMSampleAttachmentKey_NotSync] as? Bool) ?? false
    let keyframe = !notSync

    let length = CMBlockBufferGetDataLength(block)
    var out = Data()
    out.reserveCapacity(length + 128)

    var nalHeaderLength: Int32 = 4
    if keyframe, let format = CMSampleBufferGetFormatDescription(sample) {
      var count = 0
      CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
        format, parameterSetIndex: 0, parameterSetPointerOut: nil, parameterSetSizeOut: nil,
        parameterSetCountOut: &count, nalUnitHeaderLengthOut: &nalHeaderLength
      )
      for index in 0..<count {
        var pointer: UnsafePointer<UInt8>?
        var size = 0
        let status = CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
          format, parameterSetIndex: index, parameterSetPointerOut: &pointer, parameterSetSizeOut: &size,
          parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil
        )
        if status == noErr, let pointer {
          out.append(contentsOf: Self.startCode)
          out.append(pointer, count: size)
        }
      }
    }

    // AVCC (length-prefixed NAL units) -> Annex-B (start codes).
    var avcc = Data(count: length)
    let copied = avcc.withUnsafeMutableBytes { raw -> OSStatus in
      guard let base = raw.baseAddress else { return -1 }
      return CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: base)
    }
    guard copied == noErr else { return }
    let headerLength = Int(nalHeaderLength)
    var offset = 0
    while offset + headerLength <= length {
      var nalLength = 0
      for i in 0..<headerLength {
        nalLength = (nalLength << 8) | Int(avcc[offset + i])
      }
      offset += headerLength
      guard nalLength > 0, offset + nalLength <= length else { break }
      out.append(contentsOf: Self.startCode)
      out.append(avcc[offset..<(offset + nalLength)])
      offset += nalLength
    }

    onOutput(out, keyframe, CMSampleBufferGetPresentationTimeStamp(sample))
  }
}
