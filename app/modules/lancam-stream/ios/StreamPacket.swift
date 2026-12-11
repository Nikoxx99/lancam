import Foundation

/// Build the final wire packet at the producer. The writer only retains this Data and sends it.
enum StreamPacket {
  static let headerSize = 16
  enum Kind: UInt8 {
    case hello = 0x01
    case video = 0x02
    case audio = 0x03
    case requestKeyframe = 0x10
  }

  static func make(
    _ kind: Kind, pts: UInt64, keyframe: Bool = false, length: Int,
    fill: (UnsafeMutableRawBufferPointer) -> Bool
  ) -> Data? {
    guard length > 0, let size = UInt32(exactly: length) else { return nil }
    var packet = Data(count: headerSize + length)
    let valid = packet.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) -> Bool in
      bytes.storeBytes(of: UInt16(0x4C43).bigEndian, as: UInt16.self)
      bytes[2] = kind.rawValue
      bytes[3] = keyframe ? 1 : 0
      bytes.storeBytes(of: pts.bigEndian, toByteOffset: 4, as: UInt64.self)
      bytes.storeBytes(of: size.bigEndian, toByteOffset: 12, as: UInt32.self)
      return fill(UnsafeMutableRawBufferPointer(rebasing: bytes[headerSize...]))
    }
    return valid ? packet : nil
  }

  static func hello(_ data: Data) -> Data {
    make(.hello, pts: 0, length: data.count) { bytes in
      data.copyBytes(to: bytes)
      return true
    } ?? Data()
  }

  /// VideoToolbox normally emits four-byte lengths. Copy even a fragmented CMBlockBuffer
  /// directly into the send packet and replace each length with a start code in place.
  static func video(
    pts: UInt64, parameterSets: Data?, length: Int, nalHeaderLength: Int,
    copy: (UnsafeMutableRawBufferPointer) -> Bool
  ) -> Data? {
    guard length > 0 else { return nil }
    if nalHeaderLength != 4 {
      // Short AVCC prefixes expand in Annex B. Only this uncommon case needs a scratch copy.
      guard nalHeaderLength == 1 || nalHeaderLength == 2 else { return nil }
      var avcc = Data(count: length)
      guard avcc.withUnsafeMutableBytes(copy) else { return nil }
      return avcc.withUnsafeBytes { raw in
        var annexB = parameterSets ?? Data()
        var offset = 0
        while offset < length {
          guard length - offset >= nalHeaderLength else { return nil }
          var size = 0
          for _ in 0..<nalHeaderLength {
            size = size << 8 | Int(raw[offset])
            offset += 1
          }
          guard size > 0, size <= length - offset else { return nil }
          annexB.append(contentsOf: [0, 0, 0, 1])
          annexB.append(contentsOf: raw[offset..<(offset + size)])
          offset += size
        }
        return make(.video, pts: pts, keyframe: parameterSets != nil, length: annexB.count) { bytes in
          annexB.copyBytes(to: bytes)
          return true
        }
      }
    }

    let prefix = parameterSets?.count ?? 0
    return make(.video, pts: pts, keyframe: parameterSets != nil, length: prefix + length) { bytes in
      if let parameterSets { parameterSets.copyBytes(to: bytes) }
      guard copy(UnsafeMutableRawBufferPointer(rebasing: bytes[prefix...])) else { return false }
      var offset = prefix
      while offset < bytes.count {
        guard bytes.count - offset >= 4 else { return false }
        let size = Int(UInt32(bigEndian: bytes.loadUnaligned(fromByteOffset: offset, as: UInt32.self)))
        guard size > 0, size <= bytes.count - offset - 4 else { return false }
        bytes.storeBytes(of: UInt32(1).bigEndian, toByteOffset: offset, as: UInt32.self)
        offset += 4 + size
      }
      return true
    }
  }
}
