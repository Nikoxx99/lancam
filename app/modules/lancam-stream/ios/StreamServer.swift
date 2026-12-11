import Darwin
import Foundation

/// TCP server speaking the LanCam protocol (docs/protocol.md). One PC at a time; a new PC replaces the old one.
///
/// Latency design:
/// - TCP_NODELAY, small SO_SNDBUF (~80 ms of video) so the kernel never hides a backlog.
/// - Our own send queue is visible: if it holds more than ~120 ms of video the network can't keep up,
///   so we flush stale frames, wait for a fresh keyframe and tell the engine to lower the bitrate.
///   The PC always shows "now", never a growing delay.
final class StreamServer {
  static let serviceType = "_lancam._tcp."

  struct Stats {
    var videoFrames = 0
    var videoBytes = 0
    var droppedFrames = 0
    var peer: String?
  }

  struct Capture {
    let generation: UInt64
    let forceKeyframe: Bool
  }

  /// Callbacks only schedule work on the session queue. Never wait on it from the network threads.
  var onClientChanged: (() -> Void)?
  var onCongestion: (() -> Void)?

  // One lock protects client identity, queue admission and consumption. No socket I/O while waiting.
  private let lock = NSCondition()
  private var listenFD: Int32 = -1
  private var listenerGeneration: UInt64 = 0
  private var client: Client?
  private var hello = Data()
  private var queue = StreamQueue()
  private var stats = Stats()
  private var bitrate = 10_000_000
  private var netService: NetService?

  // MARK: lifecycle

  func start(port: UInt16, name: String) throws {
    stop()
    let fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP)
    guard fd >= 0 else { throw LanCamError.network("No pude abrir el puerto de red.") }
    var yes: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))

    var addr = sockaddr_in()
    addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = port.bigEndian
    addr.sin_addr = in_addr(s_addr: 0)  // INADDR_ANY
    let bound = withUnsafePointer(to: &addr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
      }
    }
    guard bound == 0, listen(fd, 2) == 0 else {
      close(fd)
      throw LanCamError.network("El puerto \(port) está ocupado.")
    }

    lock.lock()
    listenFD = fd
    listenerGeneration &+= 1
    let generation = listenerGeneration
    lock.unlock()

    let thread = Thread { [weak self] in self?.acceptLoop(fd, generation: generation) }
    thread.name = "lancam.accept"
    thread.qualityOfService = .userInitiated
    thread.start()

    DispatchQueue.main.async { [weak self] in
      let service = NetService(domain: "local.", type: Self.serviceType, name: name, port: Int32(port))
      service.publish()
      self?.netService = service
    }
  }

  func stop() {
    lock.lock()
    let fd = listenFD
    listenFD = -1
    listenerGeneration &+= 1
    replaceClient(nil)
    lock.unlock()
    if fd >= 0 {
      Darwin.shutdown(fd, SHUT_RDWR)
      close(fd)
    }
    DispatchQueue.main.async { [weak self] in
      self?.netService?.stop()
      self?.netService = nil
    }
  }

  var hasClient: Bool {
    lock.lock()
    defer { lock.unlock() }
    return client != nil
  }

  func setBitrate(_ value: Int) {
    lock.lock()
    bitrate = value
    client?.configureBuffers(bitrate: value)
    lock.unlock()
  }

  func takeStats() -> Stats {
    lock.lock()
    defer { lock.unlock() }
    stats.peer = client?.peer
    stats.droppedFrames = queue.takeDrops()
    defer { stats = Stats() }
    return stats
  }

  func setHello(_ payload: Data) {
    let packet = StreamPacket.hello(payload)
    lock.lock()
    hello = packet
    if client != nil {
      queue.reset(hello: hello, newConnection: false)
      lock.signal()
    }
    lock.unlock()
  }

  func resync() {
    lock.lock()
    queue.discardMedia()
    lock.unlock()
  }

  func recordDrop() {
    lock.lock()
    if client != nil { queue.recordDrop() }
    lock.unlock()
  }

  func encodingFailed(_ capture: Capture) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard client != nil, capture.generation == queue.generation else { return false }
    queue.recordDrop()
    queue.discardMedia()
    return true
  }

  /// Check pressure before conversion or compression, including the in-flight TCP write.
  func beginCapture(video: Bool) -> Capture? {
    lock.lock()
    defer { lock.unlock() }
    guard client != nil else { return nil }
    let now = DispatchTime.now().uptimeNanoseconds
    if queue.expire(at: now) { onCongestion?() }
    if queue.blocked(at: now) {
      if video { queue.recordDrop() }
      return nil
    }
    return Capture(generation: queue.generation, forceKeyframe: video && queue.takeKeyframeRequest())
  }

  func send(_ packet: Data, capture: Capture, video: Bool) {
    lock.lock()
    defer { lock.unlock() }
    // Delayed VideoToolbox callbacks must never leak into a replacement PC or a new format.
    guard client != nil, capture.generation == queue.generation else { return }
    let now = DispatchTime.now().uptimeNanoseconds
    if queue.expire(at: now) {
      onCongestion?()
      if video { queue.recordDrop() }
      return
    }
    if video {
      if queue.enqueueVideo(packet, bitrate: bitrate, at: now) { onCongestion?() }
    } else {
      queue.enqueueAudio(packet, at: now)
    }
    lock.signal()
  }

  // MARK: internals

  /// Called with the lock held. HELLO is installed before any producer can see the PC.
  private func replaceClient(_ next: Client?) {
    let previous = client
    client = next
    queue.reset(hello: next == nil ? nil : hello)
    stats = Stats()
    lock.broadcast()
    previous?.shutdown()
    if (previous == nil) != (next == nil) { onClientChanged?() }
  }

  private func acceptLoop(_ fd: Int32, generation: UInt64) {
    while true {
      lock.lock()
      let active = listenerGeneration == generation
      lock.unlock()
      guard active else { return }
      var addr = sockaddr_in()
      var len = socklen_t(MemoryLayout<sockaddr_in>.size)
      let clientFD = withUnsafeMutablePointer(to: &addr) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { accept(fd, $0, &len) }
      }
      if clientFD < 0 {
        if errno == EINTR || errno == ECONNABORTED { continue }
        return  // listening socket closed
      }
      var ipBuffer = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      var sinAddr = addr.sin_addr
      inet_ntop(AF_INET, &sinAddr, &ipBuffer, socklen_t(INET_ADDRSTRLEN))
      let ip = String(cString: ipBuffer)

      lock.lock()
      guard listenerGeneration == generation else {
        lock.unlock()
        close(clientFD)
        return
      }
      let next = Client(fd: clientFD, peer: ip, bitrate: bitrate)
      replaceClient(next)
      lock.unlock()

      let writer = Thread { [weak self] in self?.writeLoop(next) }
      writer.name = "lancam.write"
      writer.qualityOfService = .userInitiated
      writer.start()
      let reader = Thread { [weak self] in self?.readLoop(next) }
      reader.name = "lancam.read"
      reader.qualityOfService = .userInitiated
      reader.start()
    }
  }

  private func readLoop(_ peer: Client) {
    while peer.readKeyframeRequest() {
      lock.lock()
      if client === peer { queue.requestKeyframe() }
      lock.unlock()
    }
    lock.lock()
    if client === peer { replaceClient(nil) }
    lock.unlock()
  }

  private func writeLoop(_ peer: Client) {
    lock.lock()
    defer { lock.unlock() }
    while client === peer {
      while client === peer && queue.isEmpty { lock.wait() }
      guard client === peer else { return }
      let now = DispatchTime.now().uptimeNanoseconds
      if queue.expire(at: now) { onCongestion?() }
      guard let (data, kind) = queue.beginWrite(at: now) else { continue }
      lock.unlock()
      let sent = peer.writeAll(data)
      lock.lock()
      guard client === peer else { return }
      if queue.expire(at: DispatchTime.now().uptimeNanoseconds) { onCongestion?() }
      queue.endWrite()
      guard sent else {
        replaceClient(nil)
        return
      }
      if kind == .video {
        stats.videoFrames += 1
        stats.videoBytes += data.count - StreamPacket.headerSize
      }
    }
  }
}

/// Both threads retain the connection until they exit. shutdown wakes blocked I/O immediately,
/// while deferring close prevents either thread from touching a reused file descriptor.
private final class Client {
  private let fd: Int32
  let peer: String

  init(fd: Int32, peer: String, bitrate: Int) {
    self.fd = fd
    self.peer = peer
    var yes: Int32 = 1
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &yes, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_KEEPALIVE, &yes, socklen_t(MemoryLayout<Int32>.size))
    var idle: Int32 = 3
    setsockopt(fd, IPPROTO_TCP, TCP_KEEPALIVE, &idle, socklen_t(MemoryLayout<Int32>.size))
    var timeout = timeval(tv_sec: 2, tv_usec: 0)
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
    // Network service type "video" maps to Wi-Fi WMM AC_VI: higher priority on the air than best effort.
    // SO_NET_SERVICE_TYPE = 0x1116, NET_SERVICE_TYPE_VI = 3 (sys/socket.h); literal to stay SDK-agnostic.
    var serviceType: Int32 = 3
    setsockopt(fd, SOL_SOCKET, 0x1116, &serviceType, socklen_t(MemoryLayout<Int32>.size))
    configureBuffers(bitrate: bitrate)
  }

  func configureBuffers(bitrate: Int) {
    var size = Int32(max(bitrate / 8 * 80 / 1000, 64 * 1024))  // ~80 ms in flight in the kernel
    setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &size, socklen_t(MemoryLayout<Int32>.size))
  }

  func shutdown() {
    Darwin.shutdown(fd, SHUT_RDWR)
  }

  deinit {
    Darwin.close(fd)
  }

  func writeAll(_ data: Data) -> Bool {
    data.withUnsafeBytes { raw -> Bool in
      guard var pointer = raw.baseAddress else { return true }
      var remaining = raw.count
      while remaining > 0 {
        let written = Darwin.send(fd, pointer, remaining, 0)
        if written <= 0 {
          if written < 0 && errno == EINTR { continue }
          return false
        }
        remaining -= written
        pointer = pointer.advanced(by: written)
      }
      return true
    }
  }

  func readKeyframeRequest() -> Bool {
    var header = [UInt8](repeating: 0, count: StreamPacket.headerSize)
    return readExact(&header, count: StreamPacket.headerSize)
      && header[0] == 0x4C && header[1] == 0x43 && header[2] == StreamPacket.Kind.requestKeyframe.rawValue
      && header[12...15].allSatisfy { $0 == 0 }
  }

  private func readExact(_ buffer: inout [UInt8], count: Int) -> Bool {
    var offset = 0
    while offset < count {
      let n = buffer.withUnsafeMutableBytes { raw in
        recv(fd, raw.baseAddress!.advanced(by: offset), count - offset, 0)
      }
      if n < 0 && errno == EINTR { continue }
      if n <= 0 { return false }
      offset += n
    }
    return true
  }
}
