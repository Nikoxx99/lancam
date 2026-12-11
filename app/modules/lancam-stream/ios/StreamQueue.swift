import Foundation

/// One producer generation per decoder reset. All access is serialized by StreamServer.
struct StreamQueue {
  private struct Item {
    let packet: Data
    let kind: StreamPacket.Kind
    let time: UInt64
  }

  private static let maxAge: UInt64 = 120_000_000  // 120 ms, monotonic nanoseconds
  private var pending: [Item] = []
  private var videoBytes = 0
  private var writingSince: UInt64?
  private var keyframeRequested = true
  private var waitingKeyframe = true
  private(set) var generation: UInt64 = 0
  private(set) var dropped = 0

  var isEmpty: Bool { pending.isEmpty }

  mutating func reset(hello: Data?, newConnection: Bool = true) {
    discardMedia()
    pending.removeAll(keepingCapacity: true)
    if newConnection {
      writingSince = nil
      dropped = 0
    }
    if let hello { pending.append(Item(packet: hello, kind: .hello, time: 0)) }
  }

  mutating func requestKeyframe() {
    keyframeRequested = true
  }

  mutating func takeKeyframeRequest() -> Bool {
    defer { keyframeRequested = false }
    return keyframeRequested
  }

  /// Stop feeding the hardware encoder while send() is blocked. A partial TCP packet
  /// must finish before the writer can send the next keyframe.
  func blocked(at now: UInt64) -> Bool {
    guard let start = writingSince else { return false }
    return now >= start && now - start >= Self.maxAge
  }

  /// Returns true only once per stall, even if hundreds of capture callbacks follow.
  mutating func expire(at now: UInt64) -> Bool {
    let stale = pending.first(where: { $0.kind != .hello }).map {
      now >= $0.time && now - $0.time >= Self.maxAge
    } ?? false
    guard stale || (blocked(at: now) && !waitingKeyframe) else { return false }
    discardMedia()
    return true
  }

  mutating func discardMedia() {
    dropped += pending.lazy.filter { $0.kind == .video }.count
    pending.removeAll { $0.kind != .hello }
    videoBytes = 0
    generation &+= 1
    waitingKeyframe = true
    keyframeRequested = true
  }

  mutating func takeDrops() -> Int {
    defer { dropped = 0 }
    return dropped
  }

  mutating func recordDrop() {
    dropped += 1
  }

  mutating func enqueueAudio(_ packet: Data, at now: UInt64) {
    guard !blocked(at: now) else { return }
    pending.append(Item(packet: packet, kind: .audio, time: now))
  }

  /// Report congestion, allowing a lone IDR to exceed the byte budget. Its age still
  /// counts and additional IDRs cannot grow the backlog without bound.
  mutating func enqueueVideo(_ packet: Data, bitrate: Int, at now: UInt64) -> Bool {
    let keyframe = packet[3] & 1 != 0
    guard !blocked(at: now), keyframe || !waitingKeyframe else {
      if keyframe { keyframeRequested = true }
      recordDrop()
      return false
    }
    let length = packet.count - StreamPacket.headerSize
    let overflow = videoBytes > 0 && videoBytes + length > bitrate / 8 * 120 / 1000
    if overflow && !keyframe {
      discardMedia()
      recordDrop()
      return true
    }
    if overflow {
      // This IDR already resets the decoder. Retain its generation so subsequent
      // dependent frames already submitted to VideoToolbox are still delivered.
      dropped += pending.lazy.filter { $0.kind == .video }.count
      pending.removeAll { $0.kind == .video }
      videoBytes = 0
    }
    waitingKeyframe = false
    pending.append(Item(packet: packet, kind: .video, time: now))
    videoBytes += length
    return overflow
  }

  mutating func beginWrite(at now: UInt64) -> (Data, StreamPacket.Kind)? {
    guard !pending.isEmpty else { return nil }
    let item = pending.removeFirst()
    if item.kind == .video { videoBytes -= item.packet.count - StreamPacket.headerSize }
    writingSince = now
    return (item.packet, item.kind)
  }

  mutating func endWrite() {
    writingSince = nil
  }
}
