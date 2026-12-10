import AVFoundation
import UIKit

enum LanCamError: LocalizedError {
  case permission(String)
  case camera(String)
  case microphone(String)
  case encoder(String)
  case network(String)

  var errorDescription: String? {
    switch self {
    case .permission(let m), .camera(let m), .microphone(let m), .encoder(let m), .network(let m): return m
    }
  }
}

struct StreamConfig: Equatable {
  var cameraId: String?
  var microphoneId: String?
  var width = 1920
  var height = 1080
  var fps = 30
  var bitrate = 10_000_000
  var port: UInt16 = 8547
}

/// Owns the capture session, the encoder and the server. All capture configuration runs on `sessionQueue`.
final class StreamEngine: NSObject {
  static let shared = StreamEngine()
  static let deviceChanged = Notification.Name("LanCamDeviceChanged")
  /// Since iOS 16 `UIDevice.name` is the generic "iPhone" anyway, and it is main-actor only.
  /// Bonjour renames duplicates ("iPhone (2)") on its own.
  static let deviceName = "iPhone"

  let session = AVCaptureSession()
  var onStatus: (([String: Any]) -> Void)?
  var onDevicesChanged: (() -> Void)?

  private let sessionQueue = DispatchQueue(label: "lancam.session")
  private let videoQueue = DispatchQueue(label: "lancam.video", qos: .userInteractive)
  private let audioQueue = DispatchQueue(label: "lancam.audio", qos: .userInteractive)
  private let videoOutput = AVCaptureVideoDataOutput()
  private let audioOutput = AVCaptureAudioDataOutput()
  private var videoInput: AVCaptureDeviceInput?
  private var audioInput: AVCaptureDeviceInput?
  private let server = StreamServer()
  private let audioConverter = AudioPCMConverter()
  private let encoderLock = NSLock()
  private var _encoder: VideoEncoder?
  /// Read from the capture queue, replaced on the session queue.
  private var encoder: VideoEncoder? {
    get { encoderLock.lock(); defer { encoderLock.unlock() }; return _encoder }
    set { encoderLock.lock(); _encoder = newValue; encoderLock.unlock() }
  }
  private var helloData = Data()
  private var config = StreamConfig()
  private var running = false
  private var outputsReady = false
  private var audioSessionReady = false
  private var rotationCoordinator: AVCaptureDevice.RotationCoordinator?
  private var rotationObservation: NSKeyValueObservation?
  private var wallClockOffset: Double = 0
  private var statusTimer: Timer?
  private var clientIP: String?
  private var capturedDrops = 0
  private var currentBitrate = 10_000_000
  private var lastCongestion = Date.distantPast
  private var savedBrightness: CGFloat?
  private(set) var currentDevice: AVCaptureDevice?

  override init() {
    super.init()
    session.automaticallyConfiguresApplicationAudioSession = false
    server.makeHello = { [weak self] in
      guard let self else { return Data() }
      self.encoderLock.lock()
      defer { self.encoderLock.unlock() }
      return self.helloData
    }
    server.onClientChanged = { [weak self] ip in
      guard let self else { return }
      DispatchQueue.main.async { self.clientIP = ip }
    }
    server.onCongestion = { [weak self] in self?.handleCongestion() }

    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(routeChanged), name: AVAudioSession.routeChangeNotification, object: nil)
    center.addObserver(self, selector: #selector(devicesChanged), name: AVCaptureDevice.wasConnectedNotification, object: nil)
    center.addObserver(self, selector: #selector(devicesChanged), name: AVCaptureDevice.wasDisconnectedNotification, object: nil)
    center.addObserver(self, selector: #selector(willEnterForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
  }

  // MARK: public API (called from the Expo module on its background queue)

  static func requestPermissions() async -> Bool {
    let video = await AVCaptureDevice.requestAccess(for: .video)
    let audio = await AVCaptureDevice.requestAccess(for: .audio)
    return video && audio
  }

  static func listCameras() -> [[String: Any]] {
    // TrueDepth is left out: for video it is the same sensor as the front wide-angle camera.
    let types: [AVCaptureDevice.DeviceType] = [
      .builtInTripleCamera, .builtInDualWideCamera, .builtInDualCamera,
      .builtInWideAngleCamera, .builtInUltraWideCamera, .builtInTelephotoCamera, .external,
    ]
    let devices = AVCaptureDevice.DiscoverySession(deviceTypes: types, mediaType: .video, position: .unspecified).devices
    return devices.map { device in
      let position: String
      switch device.position {
      case .front: position = "front"
      case .back: position = "back"
      default: position = "external"
      }
      return [
        "id": device.uniqueID,
        "name": shortName(device),
        "lens": lens(device),
        "position": position,
        "supports1080p30": bestFormat(device, width: 1920, height: 1080, fps: 30) != nil,
        "supports1080p60": bestFormat(device, width: 1920, height: 1080, fps: 60) != nil,
        "supports4k30": bestFormat(device, width: 3840, height: 2160, fps: 30) != nil,
      ]
    }
  }

  /// Short Spanish labels; the UI section title already says "Cámara".
  private static func shortName(_ device: AVCaptureDevice) -> String {
    if device.position == .front { return "Frontal" }
    switch device.deviceType {
    case .builtInWideAngleCamera: return "Principal"
    case .builtInUltraWideCamera: return "Ultra gran angular"
    case .builtInTelephotoCamera: return "Teleobjetivo"
    case .builtInDualCamera: return "Doble (cambia sola)"
    case .builtInDualWideCamera: return "Doble gran angular (cambia sola)"
    case .builtInTripleCamera: return "Triple (cambia sola)"
    default: return device.localizedName
    }
  }

  /// Stable lens id for the UI's lens bar, independent of the display name.
  private static func lens(_ device: AVCaptureDevice) -> String {
    if device.position == .front { return "front" }
    switch device.deviceType {
    case .builtInWideAngleCamera: return "wide"
    case .builtInUltraWideCamera: return "ultraWide"
    case .builtInTelephotoCamera: return "telephoto"
    case .builtInDualCamera: return "dual"
    case .builtInDualWideCamera: return "dualWide"
    case .builtInTripleCamera: return "triple"
    default: return "external"
    }
  }

  func listMicrophones() throws -> [[String: Any]] {
    try sessionQueue.sync { try configureAudioSession() }
    let audioSession = AVAudioSession.sharedInstance()
    var result: [[String: Any]] = []
    for port in audioSession.availableInputs ?? [] {
      if port.portType == .builtInMic, let sources = port.dataSources, !sources.isEmpty {
        for source in sources {
          result.append([
            "id": "\(port.uid)|\(source.dataSourceID)",
            "name": Self.builtInMicName(source),
            "kind": "builtIn",
          ])
        }
      } else {
        result.append(["id": port.uid, "name": port.portName, "kind": Self.kind(of: port.portType)])
      }
    }
    return result
  }

  func start(_ newConfig: StreamConfig) throws {
    try sessionQueue.sync {
      try apply(newConfig)
      if !running {
        try server.start(port: newConfig.port, name: Self.deviceName)
        session.startRunning()
        running = true
        DispatchQueue.main.async {
          UIApplication.shared.isIdleTimerDisabled = true
          self.startStatusTimer()
        }
      }
    }
  }

  func update(_ newConfig: StreamConfig) throws {
    try sessionQueue.sync {
      let portChanged = newConfig.port != config.port
      try apply(newConfig)
      if running && portChanged {
        try server.start(port: newConfig.port, name: Self.deviceName)
      }
    }
  }

  func stop() {
    sessionQueue.sync {
      guard running else { return }
      running = false
      server.stop()
      session.stopRunning()
      encoder?.invalidate()
      encoder = nil
    }
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = false
      self.statusTimer?.invalidate()
      self.statusTimer = nil
      self.clientIP = nil
      self.emitStatus()
    }
  }

  func setDimmed(_ dimmed: Bool) {
    DispatchQueue.main.async {
      let screen = UIScreen.main
      if dimmed {
        if self.savedBrightness == nil { self.savedBrightness = screen.brightness }
        screen.brightness = 0.01
      } else if let saved = self.savedBrightness {
        screen.brightness = saved
        self.savedBrightness = nil
      }
    }
  }

  // MARK: configuration (sessionQueue)

  private func apply(_ newConfig: StreamConfig) throws {
    try configureAudioSession()
    let device = try resolveCamera(newConfig.cameraId)
    guard let format = Self.bestFormat(device, width: newConfig.width, height: newConfig.height, fps: newConfig.fps) else {
      throw LanCamError.camera("Esta cámara no graba en \(newConfig.height)p a \(newConfig.fps) fps.")
    }

    session.beginConfiguration()
    defer { session.commitConfiguration() }

    if videoInput?.device != device {
      if let old = videoInput { session.removeInput(old) }
      let input = try AVCaptureDeviceInput(device: device)
      guard session.canAddInput(input) else { throw LanCamError.camera("No pude usar esa cámara.") }
      session.addInput(input)
      videoInput = input
      currentDevice = device
      NotificationCenter.default.post(name: Self.deviceChanged, object: device)
    }

    if audioInput == nil, let mic = AVCaptureDevice.default(for: .audio) {
      let input = try AVCaptureDeviceInput(device: mic)
      if session.canAddInput(input) {
        session.addInput(input)
        audioInput = input
      }
    }

    if !outputsReady {
      // Native bi-planar 4:2:0 video range: zero-copy hand-off from the ISP to the hardware encoder.
      videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
      videoOutput.alwaysDiscardsLateVideoFrames = true
      videoOutput.setSampleBufferDelegate(self, queue: videoQueue)
      audioOutput.setSampleBufferDelegate(self, queue: audioQueue)
      if session.canAddOutput(videoOutput) { session.addOutput(videoOutput) }
      if session.canAddOutput(audioOutput) { session.addOutput(audioOutput) }
      outputsReady = true
    }

    try device.lockForConfiguration()
    device.activeFormat = format
    let frameDuration = CMTime(value: 1, timescale: CMTimeScale(newConfig.fps))
    device.activeVideoMinFrameDuration = frameDuration
    device.activeVideoMaxFrameDuration = frameDuration
    if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
    if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
    device.unlockForConfiguration()

    if let connection = videoOutput.connection(with: .video) {
      // Stabilization buffers frames to smooth motion: pure latency for a webcam.
      if connection.isVideoStabilizationSupported { connection.preferredVideoStabilizationMode = .off }
      connection.automaticallyAdjustsVideoMirroring = false
      if connection.isVideoMirroringSupported { connection.isVideoMirrored = false }
    }
    observeRotation(device)

    try applyMicrophone(newConfig.microphoneId)

    let clock = session.synchronizationClock ?? CMClockGetHostTimeClock()
    wallClockOffset = Date().timeIntervalSince1970 - CMClockGetTime(clock).seconds

    let encoderChanged = encoder == nil || newConfig.width != config.width || newConfig.height != config.height
      || newConfig.fps != config.fps
    if encoderChanged {
      encoder?.invalidate()
      currentBitrate = newConfig.bitrate
      encoder = try VideoEncoder(width: newConfig.width, height: newConfig.height, fps: newConfig.fps, bitrate: newConfig.bitrate) {
        [weak self] data, keyframe, pts in
        guard let self else { return }
        self.server.sendVideo(data, keyframe: keyframe, ptsUs: self.wallClockMicros(pts))
      }
    } else if newConfig.bitrate != config.bitrate {
      currentBitrate = newConfig.bitrate
      encoder?.setBitrate(newConfig.bitrate)
    }
    server.setBitrate(currentBitrate)

    let changed = newConfig != config
    config = newConfig
    let hello = helloPayload()
    encoderLock.lock()
    helloData = hello
    encoderLock.unlock()
    if changed {
      server.sendHello(hello)
      server.requestKeyframe()
    }
  }

  private func resolveCamera(_ id: String?) throws -> AVCaptureDevice {
    if let id, let device = AVCaptureDevice(uniqueID: id) { return device }
    if let back = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) { return back }
    if let any = AVCaptureDevice.default(for: .video) { return any }
    throw LanCamError.camera("No encontré ninguna cámara.")
  }

  static func bestFormat(_ device: AVCaptureDevice, width: Int, height: Int, fps: Int) -> AVCaptureDevice.Format? {
    let candidates = device.formats.filter { format in
      let dims = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
      let subtype = CMFormatDescriptionGetMediaSubType(format.formatDescription)
      return Int(dims.width) == width && Int(dims.height) == height
        && (subtype == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
          || subtype == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)
        && format.videoSupportedFrameRateRanges.contains { $0.maxFrameRate >= Double(fps) - 0.01 }
    }
    // Prefer the native video-range format with the lowest max fps that still fits: less sensor/ISP load, less heat.
    return candidates.min { a, b in
      let aMax = a.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0
      let bMax = b.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0
      let aFull = CMFormatDescriptionGetMediaSubType(a.formatDescription) == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
      let bFull = CMFormatDescriptionGetMediaSubType(b.formatDescription) == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
      if aFull != bFull { return !aFull }
      return aMax < bMax
    }
  }

  private func observeRotation(_ device: AVCaptureDevice) {
    if rotationCoordinator?.device == device { return }
    rotationObservation = nil
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: nil)
    rotationCoordinator = coordinator
    applyRotation(coordinator.videoRotationAngleForHorizonLevelCapture)
    rotationObservation = coordinator.observe(\.videoRotationAngleForHorizonLevelCapture, options: [.new]) {
      [weak self] coordinator, _ in
      let angle = coordinator.videoRotationAngleForHorizonLevelCapture
      self?.sessionQueue.async { self?.applyRotation(angle) }
    }
  }

  /// The PC always gets landscape 16:9. Follow the phone between the two landscape orientations, ignore portrait.
  private func applyRotation(_ angle: CGFloat) {
    let normalized = Int(angle.rounded()) % 360
    guard normalized == 0 || normalized == 180 else { return }
    let target = CGFloat(normalized)
    guard let connection = videoOutput.connection(with: .video),
      connection.isVideoRotationAngleSupported(target), connection.videoRotationAngle != target
    else { return }
    connection.videoRotationAngle = target
  }

  private func configureAudioSession() throws {
    guard !audioSessionReady else { return }
    let audioSession = AVAudioSession.sharedInstance()
    do {
      try audioSession.setCategory(.playAndRecord, mode: .default, options: [.allowBluetooth, .mixWithOthers, .defaultToSpeaker])
      try audioSession.setPreferredSampleRate(Double(AudioPCMConverter.sampleRate))
      try audioSession.setPreferredIOBufferDuration(0.005)  // 5 ms hardware buffers
      try audioSession.setActive(true)
    } catch {
      throw LanCamError.microphone("No pude preparar el micrófono: \(error.localizedDescription)")
    }
    audioSessionReady = true
  }

  private func applyMicrophone(_ id: String?) throws {
    let audioSession = AVAudioSession.sharedInstance()
    guard let id, !id.isEmpty else {
      try? audioSession.setPreferredInput(nil)
      return
    }
    let parts = id.split(separator: "|", maxSplits: 1).map(String.init)
    guard let port = audioSession.availableInputs?.first(where: { $0.uid == parts[0] }) else {
      throw LanCamError.microphone("Ese micrófono ya no está conectado.")
    }
    do {
      try audioSession.setPreferredInput(port)
      if parts.count > 1, let source = port.dataSources?.first(where: { "\($0.dataSourceID)" == parts[1] }) {
        if source.supportedPolarPatterns?.contains(.cardioid) == true {
          try? source.setPreferredPolarPattern(.cardioid)
        }
        try port.setPreferredDataSource(source)
      }
    } catch {
      throw LanCamError.microphone("No pude cambiar al micrófono elegido: \(error.localizedDescription)")
    }
    audioConverter.reset()
  }

  // MARK: helpers

  private func helloPayload() -> Data {
    let body: [String: Any] = [
      "v": 1,
      "device": Self.deviceName,
      "clock": "unix",
      "video": ["codec": "h264", "width": config.width, "height": config.height, "fps": config.fps],
      "audio": ["codec": "pcm_s16le", "rate": AudioPCMConverter.sampleRate, "channels": AudioPCMConverter.channels],
    ]
    return (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
  }

  private func wallClockMicros(_ pts: CMTime) -> UInt64 {
    guard pts.isValid else { return UInt64(Date().timeIntervalSince1970 * 1_000_000) }
    return UInt64(max(0, (pts.seconds + wallClockOffset) * 1_000_000))
  }

  /// Simple adaptive bitrate: back off 25% on congestion (floor 2 Mbps); recover 10% every 5 s of clean sending.
  private func handleCongestion() {
    sessionQueue.async {
      self.lastCongestion = Date()
      let lowered = max(2_000_000, self.currentBitrate * 3 / 4)
      guard lowered != self.currentBitrate else { return }
      self.currentBitrate = lowered
      self.encoder?.setBitrate(lowered)
      self.server.setBitrate(lowered)
    }
  }

  private func recoverBitrate() {
    sessionQueue.async {
      guard self.running, self.currentBitrate < self.config.bitrate,
        Date().timeIntervalSince(self.lastCongestion) > 5
      else { return }
      self.lastCongestion = Date()
      self.currentBitrate = min(self.config.bitrate, self.currentBitrate * 11 / 10)
      self.encoder?.setBitrate(self.currentBitrate)
      self.server.setBitrate(self.currentBitrate)
    }
  }

  private func startStatusTimer() {
    statusTimer?.invalidate()
    statusTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      self?.emitStatus()
      self?.recoverBitrate()
    }
    emitStatus()
  }

  private func emitStatus() {
    let stats = server.takeStats()
    let thermal: String
    switch ProcessInfo.processInfo.thermalState {
    case .nominal: thermal = "nominal"
    case .fair: thermal = "fair"
    case .serious: thermal = "serious"
    case .critical: thermal = "critical"
    @unknown default: thermal = "nominal"
    }
    let state = !running ? "stopped" : (clientIP == nil ? "waiting" : "streaming")
    var body: [String: Any] = [
      "state": state,
      "fps": stats.videoFrames,
      "kbps": stats.videoBytes * 8 / 1000,
      "targetKbps": currentBitrate / 1000,
      "dropped": stats.droppedFrames,
      "thermal": thermal,
      "port": Int(config.port),
    ]
    if let clientIP { body["client"] = clientIP }
    if let ip = Self.wifiAddress() { body["ip"] = ip }
    onStatus?(body)
  }

  static func wifiAddress() -> String? {
    var pointer: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&pointer) == 0, let first = pointer else { return nil }
    defer { freeifaddrs(pointer) }
    var fallback: String?
    for entry in sequence(first: first, next: { $0.pointee.ifa_next }) {
      let interface = entry.pointee
      guard let addr = interface.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET) else { continue }
      let name = String(cString: interface.ifa_name)
      var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
      getnameinfo(addr, socklen_t(addr.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST)
      let ip = String(cString: host)
      if name == "en0" { return ip }  // Wi-Fi
      if name.hasPrefix("bridge") || name.hasPrefix("en") { fallback = fallback ?? ip }  // hotspot / USB
    }
    return fallback
  }

  private static func builtInMicName(_ source: AVAudioSessionDataSourceDescription) -> String {
    switch source.orientation {
    case .bottom?: return "Inferior"
    case .front?: return "Frontal"
    case .back?: return "Trasero"
    case .top?: return "Superior"
    default: return source.dataSourceName
    }
  }

  private static func kind(of type: AVAudioSession.Port) -> String {
    switch type {
    case .bluetoothHFP, .bluetoothLE: return "bluetooth"
    case .headsetMic: return "wired"
    case .usbAudio: return "usb"
    case .builtInMic: return "builtIn"
    default: return "other"
    }
  }

  // MARK: notifications

  @objc private func routeChanged(_ note: Notification) {
    onDevicesChanged?()
  }

  @objc private func devicesChanged(_ note: Notification) {
    onDevicesChanged?()
  }

  /// iOS tears down listening sockets while the app is suspended; reopen on return.
  @objc private func willEnterForeground(_ note: Notification) {
    sessionQueue.async {
      guard self.running else { return }
      try? self.server.start(port: self.config.port, name: Self.deviceName)
      if !self.session.isRunning { self.session.startRunning() }
    }
  }
}

extension StreamEngine: AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    // Encode only while a PC is watching: no heat or battery spent when idle.
    guard server.hasClient else { return }
    if output === videoOutput {
      guard let encoder, let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
      encoder.encode(
        pixelBuffer,
        pts: CMSampleBufferGetPresentationTimeStamp(sampleBuffer),
        forceKeyframe: server.takeKeyframeRequest()
      )
    } else if let pcm = audioConverter.convert(sampleBuffer) {
      server.sendAudio(pcm, ptsUs: wallClockMicros(CMSampleBufferGetPresentationTimeStamp(sampleBuffer)))
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didDrop sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    if output === videoOutput { capturedDrops += 1 }
  }
}
