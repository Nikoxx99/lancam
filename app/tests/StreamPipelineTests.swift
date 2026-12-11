// From app/ on macOS or Linux:
// swiftc -O modules/lancam-stream/ios/{StreamPacket,StreamQueue}.swift tests/StreamPipelineTests.swift -o /tmp/lancam-tests
// /tmp/lancam-tests --benchmark
import Foundation

@main
enum StreamPipelineTests {
  private static let pts: UInt64 = 0x0102030405060708

  private static func packet(_ avcc: Data, prefix: Data? = nil, width: Int = 4) -> Data? {
    StreamPacket.video(pts: pts, parameterSets: prefix, length: avcc.count, nalHeaderLength: width) { bytes in
      avcc.copyBytes(to: bytes)
      return true
    }
  }

  private static func framing() {
    let sets = Data([0, 0, 0, 1, 0x67, 0, 0, 0, 1, 0x68])
    let header = Data([0x4C, 0x43, 2, 1, 1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 0, 23])
    let annexB = Data([0, 0, 0, 1, 0x65, 0xAA, 0xBB, 0, 0, 0, 1, 0x06, 0xFF])
    for width in [1, 2, 4] {
      let pad = Data(repeating: 0, count: width - 1)
      let input = pad + Data([3, 0x65, 0xAA, 0xBB]) + pad + Data([2, 0x06, 0xFF])
      precondition(packet(input, prefix: sets, width: width) == header + sets + annexB)
      precondition(packet(input, width: width)?.dropFirst(16) == annexB)
      precondition(packet(input, width: width)?[3] == 0)
      precondition(packet(input.dropLast(), width: width) == nil)
      precondition(packet(input + Data([0]), width: width) == nil)
    }
    for invalid in [Data(), Data([0, 0, 0, 0]), Data([255, 255, 255, 255, 0])] {
      precondition(packet(invalid) == nil)
    }
    precondition(packet(annexB, width: 0) == nil && packet(annexB, width: 3) == nil)
    precondition(StreamPacket.video(pts: 0, parameterSets: nil, length: 5, nalHeaderLength: 4) { _ in false } == nil)
    precondition(StreamPacket.hello(Data([123, 125])) == Data([76, 67, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 123, 125]))
    let audio = StreamPacket.make(.audio, pts: pts, length: 2) { $0[0] = 1; $0[1] = 2; return true }
    precondition(audio == Data([76, 67, 3, 0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 0, 2, 1, 2]))
  }

  private static func pressure() {
    let hello = StreamPacket.hello(Data([123, 125]))
    let audio = StreamPacket.make(.audio, pts: pts, length: 480) { _ in true }!
    let idr = StreamPacket.make(.video, pts: pts, keyframe: true, length: 60_000) { _ in true }!
    let delta = StreamPacket.make(.video, pts: pts, length: 16_000) { _ in true }!
    let rate = 2_000_000  // 30,000 bytes in 120 ms
    var queue = StreamQueue()
    queue.reset(hello: hello)
    let generation = queue.generation
    precondition(queue.takeKeyframeRequest() && !queue.takeKeyframeRequest())
    precondition(!queue.enqueueVideo(delta, bitrate: rate, at: 1))
    precondition(!queue.enqueueVideo(idr, bitrate: rate, at: 2))
    precondition(queue.beginWrite(at: 3)?.0 == hello)
    queue.endWrite()
    precondition(queue.beginWrite(at: 4)?.0 == idr)
    queue.endWrite()
    precondition(!queue.enqueueVideo(delta, bitrate: rate, at: 5))
    queue.enqueueAudio(audio, at: 6)
    precondition(queue.enqueueVideo(delta, bitrate: rate, at: 7))
    precondition(queue.isEmpty && queue.takeDrops() == 3 && queue.takeDrops() == 0)
    precondition(queue.generation != generation && queue.takeKeyframeRequest())
    precondition(!queue.enqueueVideo(idr, bitrate: rate, at: 8))
    let beforeIDR = queue.generation
    for _ in 0..<100 { precondition(queue.enqueueVideo(idr, bitrate: rate, at: 9)) }
    precondition(queue.generation == beforeIDR && queue.takeDrops() == 100)
    precondition(queue.beginWrite(at: 10)?.0 == idr && queue.isEmpty)
    queue.enqueueAudio(audio, at: 11)
    precondition(!queue.expire(at: 120_000_009))
    precondition(queue.expire(at: 120_000_010))
    for tick in 121...2000 {
      let now = UInt64(tick * 1_000_000)
      precondition(queue.blocked(at: now) && !queue.expire(at: now))
      queue.enqueueAudio(audio, at: now)
      precondition(queue.isEmpty)
    }
    queue.endWrite()
    precondition(!queue.blocked(at: 2_000_000_000) && queue.takeKeyframeRequest())
    queue.enqueueAudio(audio, at: 2_000_000_000)
    precondition(queue.expire(at: 2_120_000_000) && queue.isEmpty)
    queue.requestKeyframe()
    precondition(queue.takeKeyframeRequest())
    queue.reset(hello: hello)
    let old = queue.generation
    queue.enqueueAudio(audio, at: 3_000_000_000)
    queue.reset(hello: hello, newConnection: false)
    precondition(queue.generation != old && queue.beginWrite(at: 3_000_000_001)?.0 == hello && queue.isEmpty)
    // A delayed first IDR can arrive while the writer is still stuck in HELLO.
    precondition(queue.takeKeyframeRequest())
    precondition(!queue.enqueueVideo(idr, bitrate: rate, at: 3_120_000_001))
    queue.endWrite()
    precondition(queue.takeKeyframeRequest())
  }

  // Previous three-copy path, with the same synthetic source and no Apple frameworks in either run.
  @inline(never) private static func baseline(_ source: Data) -> Data {
    var avcc = Data(count: source.count)
    avcc.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in _ = source.copyBytes(to: bytes) }
    var out = Data(capacity: avcc.count + 128)
    var offset = 0
    while offset + 4 <= avcc.count {
      var length = 0
      for i in 0..<4 { length = length << 8 | Int(avcc[offset + i]) }
      offset += 4
      guard length > 0, offset + length <= avcc.count else { break }
      out.append(contentsOf: [0, 0, 0, 1])
      out.append(avcc[offset..<(offset + length)])
      offset += length
    }
    var data = Data(capacity: 16 + out.count)
    withUnsafeBytes(of: UInt16(0x4C43).bigEndian) { data.append(contentsOf: $0) }
    data.append(2)
    data.append(0)
    withUnsafeBytes(of: pts.bigEndian) { data.append(contentsOf: $0) }
    withUnsafeBytes(of: UInt32(out.count).bigEndian) { data.append(contentsOf: $0) }
    data.append(out)
    return data
  }

  private static func benchmark() {
    func cpuNanoseconds() -> UInt64 {
      var time = timespec()
      precondition(clock_gettime(CLOCK_THREAD_CPUTIME_ID, &time) == 0)
      return UInt64(time.tv_sec) * 1_000_000_000 + UInt64(time.tv_nsec)
    }
    for bytes in [20_833, 41_667, 33_333] {
      var sample = Data(repeating: 0x41, count: bytes)
      sample.withUnsafeMutableBytes { $0.storeBytes(of: UInt32(bytes - 4).bigEndian, as: UInt32.self) }
      precondition(baseline(sample) == packet(sample))
      func measure(_ encode: (Data) -> Data) -> Int {
        var checksum = 0
        let start = cpuNanoseconds()
        for index in 0..<5000 { checksum += Int(encode(sample)[16 + index % bytes]) }
        let elapsed = cpuNanoseconds() - start
        precondition(checksum > 0)
        return Int(elapsed / 5000)
      }
      var old = [Int]()
      var new = [Int]()
      for pass in 0..<8 {
        if pass.isMultiple(of: 2) { old.append(measure(baseline)) }
        new.append(measure { packet($0)! })
        if !pass.isMultiple(of: 2) { old.append(measure(baseline)) }
      }
      let before = (old.sorted()[3] + old.sorted()[4]) / 2
      let after = (new.sorted()[3] + new.sorted()[4]) / 2
      print("\(bytes) bytes, median CPU ns/frame: \(before) -> \(after), \((before - after) * 100 / before)% reduction")
    }
  }

  static func main() {
    framing()
    pressure()
    print("Stream packet and backpressure tests passed")
    if CommandLine.arguments.contains("--benchmark") { benchmark() }
  }
}
