// From app/ on macOS:
// swiftc -O modules/lancam-stream/ios/{StreamPacket,StreamQueue,StreamServer}.swift tests/StreamServerTests.swift -o /tmp/lancam-tcp
// /tmp/lancam-tcp
import Darwin
import Foundation

// Stand-in for the engine's error type, so the test does not need UIKit, Expo or a camera.
enum LanCamError: Error {
  case network(String)
}

@main
enum StreamServerTests {
  private static func receiver(_ port: UInt16) -> Int32 {
    let fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP)
    precondition(fd >= 0)
    var address = sockaddr_in()
    address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    address.sin_family = sa_family_t(AF_INET)
    address.sin_port = port.bigEndian
    address.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))
    let connected = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        connect(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
      }
    }
    precondition(connected == 0)
    var timeout = timeval(tv_sec: 3, tv_usec: 0)
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
    return fd
  }

  private static func expect(_ fd: Int32, _ expected: Data) {
    var result = Data(count: expected.count)
    let read = result.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
      recv(fd, bytes.baseAddress!, bytes.count, MSG_WAITALL)
    }
    precondition(read == expected.count && result == expected)
  }

  static func main() throws {
    let server = StreamServer()
    let port = UInt16.random(in: 49152...65535)
    let hello = Data("{}".utf8)
    server.setHello(hello)
    try server.start(port: port, name: "LanCam test")
    defer { server.stop() }
    var fd = receiver(port)
    expect(fd, StreamPacket.hello(hello))
    for i in 1...100 {
      let old = server.beginCapture(video: true)!
      let next = receiver(port)
      expect(next, StreamPacket.hello(hello))
      close(fd)
      fd = next
      let fresh = server.beginCapture(video: true)!
      precondition(fresh.forceKeyframe && fresh.generation != old.generation)
      let stale = StreamPacket.make(.video, pts: 0, keyframe: true, length: 256) { _ in true }!
      let idr = StreamPacket.make(.video, pts: UInt64(i), keyframe: true, length: 50_000) { _ in true }!
      server.send(stale, capture: old, video: true)
      server.send(idr, capture: fresh, video: true)
      expect(fd, idr)
      let audio = StreamPacket.make(.audio, pts: UInt64(i), length: 480) { _ in true }!
      server.send(audio, capture: server.beginCapture(video: false)!, video: false)
      expect(fd, audio)
      let stats = server.takeStats()
      precondition(stats.videoFrames == 1 && stats.videoBytes == 50_000 && stats.peer == "127.0.0.1")
      server.setHello(hello)
      expect(fd, StreamPacket.hello(hello))
      precondition(!server.encodingFailed(fresh))
      let changed = server.beginCapture(video: true)!
      precondition(changed.forceKeyframe && server.encodingFailed(changed))
      precondition(server.beginCapture(video: true)!.forceKeyframe)
    }
    close(fd)
    server.stop()
    precondition(server.beginCapture(video: true) == nil)
    try server.start(port: port, name: "LanCam test")
    let restarted = receiver(port)
    expect(restarted, StreamPacket.hello(hello))
    close(restarted)
    print("100 TCP replacements, format changes, encoder resets and server restart passed")
  }
}
