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
  enum MessageType: UInt8 {
    case hello = 0x01
    case video = 0x02
    case audio = 0x03
    case requestKeyframe = 0x10
  }

  static let flagKeyframe: UInt8 = 0x01
  static let serviceType = "_lancam._tcp."

  struct Stats {
    var videoFrames = 0
    var videoBytes = 0
    var droppedFrames = 0
  }

  /// Called (from a background thread) when the PC connects or disconnects. nil = no PC.
  var onClientChanged: ((String?) -> Void)?
  /// Called when the network is too slow for the current bitrate.
  var onCongestion: (() -> Void)?
  /// Builds the HELLO payload for a new connection.
  var makeHello: (() -> Data)?

  private let lock = NSLock()
  private var listenFD: Int32 = -1
  private var client: Client?
  private var keyframeRequested = false
  private var stats = Stats()
  private var bitrate = 10_000_000
  private var netService: NetService?
  private(set) var port: UInt16 = 0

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
    self.port = port
    lock.unlock()

    let thread = Thread { [weak self] in self?.acceptLoop(fd) }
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
    let current = client
    client = nil
    lock.unlock()
    if fd >= 0 {
      Darwin.shutdown(fd, SHUT_RDWR)
      close(fd)
    }
    current?.close()
    DispatchQueue.main.async { [weak self] in
      self?.netService?.stop()
      self?.netService = nil
    }
  }

  // MARK: state shared with the capture threads

  var hasClient: Bool {
    lock.lock()
    defer { lock.unlock() }
    return client != nil
  }

  func requestKeyframe() {
    lock.lock()
    keyframeRequested = true
    lock.unlock()
  }

  /// Returns true once per pending keyframe request.
  func takeKeyframeRequest() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    let pending = keyframeRequested
    keyframeRequested = false
    return pending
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
    let current = stats
    stats = Stats()
    return current
  }

  // MARK: sending

  func sendHello(_ payload: Data) {
    lock.lock()
    let current = client
    lock.unlock()
    current?.enqueue(Self.frame(.hello, flags: 0, pts: 0, payload: payload), isVideo: false)
  }

  func sendVideo(_ payload: Data, keyframe: Bool, ptsUs: UInt64) {
    lock.lock()
    guard let current = client else {
      lock.unlock()
      return
    }
    let maxQueued = max(bitrate / 8 * 120 / 1000, 200_000)  // ~120 ms of video
    if current.waitingKeyframe && !keyframe {
      stats.droppedFrames += 1
      lock.unlock()
      return
    }
    if current.queuedVideoBytes + payload.count > maxQueued && !keyframe {
      let flushed = current.flushVideo()
      current.waitingKeyframe = true
      keyframeRequested = true
      stats.droppedFrames += flushed + 1
      lock.unlock()
      onCongestion?()
      return
    }
    current.waitingKeyframe = false
    stats.videoFrames += 1
    stats.videoBytes += payload.count
    lock.unlock()
    current.enqueue(
      Self.frame(.video, flags: keyframe ? Self.flagKeyframe : 0, pts: ptsUs, payload: payload),
      isVideo: true
    )
  }

  func sendAudio(_ payload: Data, ptsUs: UInt64) {
    lock.lock()
    let current = client
    lock.unlock()
    guard let current, current.queuedBytes < 2_000_000 else { return }
    current.enqueue(Self.frame(.audio, flags: 0, pts: ptsUs, payload: payload), isVideo: false)
  }

  // MARK: internals

  private func acceptLoop(_ fd: Int32) {
    while true {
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
      let previous = client
      let next = Client(fd: clientFD, peer: ip, bitrate: bitrate)
      client = next
      keyframeRequested = true
      lock.unlock()
      previous?.close()

      if let hello = makeHello?() {
        next.enqueue(Self.frame(.hello, flags: 0, pts: 0, payload: hello), isVideo: false)
      }
      next.onMessage = { [weak self] type in
        if type == MessageType.requestKeyframe.rawValue { self?.requestKeyframe() }
      }
      next.onClosed = { [weak self, weak next] in
        guard let self, let next else { return }
        self.lock.lock()
        let wasCurrent = self.client === next
        if wasCurrent { self.client = nil }
        self.lock.unlock()
        if wasCurrent { self.onClientChanged?(nil) }
      }
      next.start()
      onClientChanged?(ip)
    }
  }

  static func frame(_ type: MessageType, flags: UInt8, pts: UInt64, payload: Data) -> Data {
    var data = Data(capacity: 16 + payload.count)
    withUnsafeBytes(of: UInt16(0x4C43).bigEndian) { data.append(contentsOf: $0) }
    data.append(type.rawValue)
    data.append(flags)
    withUnsafeBytes(of: pts.bigEndian) { data.append(contentsOf: $0) }
    withUnsafeBytes(of: UInt32(payload.count).bigEndian) { data.append(contentsOf: $0) }
    data.append(payload)
    return data
  }
}

/// One connected PC: a writer thread draining our queue and a reader thread for control messages.
private final class Client {
  let fd: Int32
  let peer: String
  var onMessage: ((UInt8) -> Void)?
  var onClosed: (() -> Void)?
  var waitingKeyframe = false  // guarded by StreamServer.lock

  private let condition = NSCondition()
  private var queue: [(data: Data, isVideo: Bool)] = []
  private var closed = false
  private(set) var queuedBytes = 0
  private(set) var queuedVideoBytes = 0

  init(fd: Int32, peer: String, bitrate: Int) {
    self.fd = fd
    self.peer = peer
    var yes: Int32 = 1
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &yes, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_KEEPALIVE, &yes, socklen_t(MemoryLayout<Int32>.size))
    var idle: Int32 = 3
    setsockopt(fd, IPPROTO_TCP, TCP_KEEPALIVE, &idle, socklen_t(MemoryLayout<Int32>.size))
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

  func start() {
    let writer = Thread { [weak self] in self?.writeLoop() }
    writer.name = "lancam.write"
    writer.qualityOfService = .userInteractive
    writer.start()
    let reader = Thread { [weak self] in self?.readLoop() }
    reader.name = "lancam.read"
    reader.qualityOfService = .userInitiated
    reader.start()
  }

  func enqueue(_ data: Data, isVideo: Bool) {
    condition.lock()
    if !closed {
      queue.append((data, isVideo))
      queuedBytes += data.count
      if isVideo { queuedVideoBytes += data.count }
      condition.signal()
    }
    condition.unlock()
  }

  /// Drops queued (not yet written) video frames. Returns how many were dropped.
  func flushVideo() -> Int {
    condition.lock()
    defer { condition.unlock() }
    let before = queue.count
    queue.removeAll { $0.isVideo }
    queuedBytes -= queuedVideoBytes
    queuedVideoBytes = 0
    return before - queue.count
  }

  func close() {
    condition.lock()
    let wasClosed = closed
    closed = true
    queue.removeAll()
    condition.broadcast()
    condition.unlock()
    guard !wasClosed else { return }
    Darwin.shutdown(fd, SHUT_RDWR)
    onClosed?()
  }

  private func writeLoop() {
    while true {
      condition.lock()
      while queue.isEmpty && !closed { condition.wait() }
      if closed {
        condition.unlock()
        break
      }
      let item = queue.removeFirst()
      queuedBytes -= item.data.count
      if item.isVideo { queuedVideoBytes -= item.data.count }
      condition.unlock()
      if !writeAll(item.data) {
        close()
        break
      }
    }
    Darwin.close(fd)
  }

  private func writeAll(_ data: Data) -> Bool {
    data.withUnsafeBytes { raw -> Bool in
      guard var pointer = raw.baseAddress else { return true }
      var remaining = raw.count
      while remaining > 0 {
        let written = Darwin.send(fd, pointer, remaining, 0)
        if written < 0 {
          if errno == EINTR { continue }
          return false
        }
        remaining -= written
        pointer = pointer.advanced(by: written)
      }
      return true
    }
  }

  private func readLoop() {
    var header = [UInt8](repeating: 0, count: 16)
    while readExact(&header, count: 16) {
      guard header[0] == 0x4C, header[1] == 0x43 else { break }
      let length = Int(header[12]) << 24 | Int(header[13]) << 16 | Int(header[14]) << 8 | Int(header[15])
      if length > 0 {
        guard length < 1_000_000 else { break }
        var payload = [UInt8](repeating: 0, count: length)
        guard readExact(&payload, count: length) else { break }
      }
      onMessage?(header[2])
    }
    close()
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
