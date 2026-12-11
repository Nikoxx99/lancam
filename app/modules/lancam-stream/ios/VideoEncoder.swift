import CoreMedia
import Foundation
import VideoToolbox

/// Hardware H.264 encoder tuned for interactive latency (WWDC21 "low-latency video encoding"):
/// low-latency rate control, no B-frames, real-time priority, speed over quality.
/// Emits Annex-B access units; keyframes carry SPS/PPS in-band so the PC can join at any keyframe.
final class VideoEncoder {
  typealias Output = (Data?, StreamServer.Capture) -> Void

  let width: Int32
  let height: Int32
  let fps: Int
  private(set) var bitrate: Int
  private var session: VTCompressionSession?
  private let onOutput: Output
  private static let forceIDR = [kVTEncodeFrameOptionKey_ForceKeyFrame as String: true] as CFDictionary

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
    let prepared = VTCompressionSessionPrepareToEncodeFrames(created)
    guard prepared == noErr else {
      invalidate()
      throw LanCamError.encoder("No pude preparar el codificador de video (\(prepared)).")
    }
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

  func encode(_ pixelBuffer: CVPixelBuffer, pts: CMTime, micros: UInt64, capture: StreamServer.Capture) {
    guard let session else { return }
    let result = VTCompressionSessionEncodeFrame(
      session,
      imageBuffer: pixelBuffer,
      presentationTimeStamp: pts,
      duration: .invalid,
      frameProperties: capture.forceKeyframe ? Self.forceIDR : nil,
      infoFlagsOut: nil
    ) { [weak self] status, _, sampleBuffer in
      guard let self else { return }
      guard status == noErr, let sampleBuffer else {
        self.onOutput(nil, capture)
        return
      }
      self.onOutput(Self.packet(sampleBuffer, pts: micros), capture)
    }
    if result != noErr { onOutput(nil, capture) }
  }

  func invalidate() {
    guard let session else { return }
    // Don't drain stale frames into a new session. Generations also reject late callbacks.
    VTCompressionSessionInvalidate(session)
    self.session = nil
  }

  @discardableResult
  private func set(_ key: CFString, _ value: CFTypeRef?) -> Bool {
    guard let session else { return false }
    return VTSessionSetProperty(session, key: key, value: value) == noErr
  }

  private static func packet(_ sample: CMSampleBuffer, pts: UInt64) -> Data? {
    guard let block = CMSampleBufferGetDataBuffer(sample),
      let format = CMSampleBufferGetFormatDescription(sample)
    else { return nil }
    let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]]
    let keyframe = (attachments?.first?[kCMSampleAttachmentKey_NotSync] as? Bool) != true
    var count = 0
    var headerLength: Int32 = 0
    guard CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
      format, parameterSetIndex: 0, parameterSetPointerOut: nil, parameterSetSizeOut: nil,
      parameterSetCountOut: &count, nalUnitHeaderLengthOut: &headerLength
    ) == noErr, count >= 2 else { return nil }
    var parameterSets: Data?
    if keyframe {
      var sets = Data(capacity: 128)
      for index in 0..<count {
        var pointer: UnsafePointer<UInt8>?
        var size = 0
        guard CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
          format, parameterSetIndex: index, parameterSetPointerOut: &pointer, parameterSetSizeOut: &size,
          parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil
        ) == noErr, let pointer, size > 0 else { return nil }
        sets.append(contentsOf: [0, 0, 0, 1])
        sets.append(pointer, count: size)
      }
      parameterSets = sets
    }

    let length = CMBlockBufferGetDataLength(block)
    return StreamPacket.video(
      pts: pts, parameterSets: parameterSets, length: length, nalHeaderLength: Int(headerLength)
    ) { bytes in
      guard let base = bytes.baseAddress else { return false }
      return CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: base) == noErr
    }
  }
}
