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
  // Encoder lifecycle, bitrate and encode calls are serialized on videoQueue. Conversion
  // and resampler resets run on audioQueue. Neither queue ever waits for sessionQueue.
  private var encoder: VideoEncoder?
  private var videoClockOffset = 0.0
  private var audioClockOffset = 0.0
  private var dimmed = false
  private var inBackground = false
  private var needsEncoderReset = false
  private var needsSessionRecovery = false
  private var needsListener = false
  private var config = StreamConfig()
  private var running = false
  private var outputsReady = false
  private var audioSessionReady = false
  private var rotationCoordinator: AVCaptureDevice.RotationCoordinator?
  private var rotationObservation: NSKeyValueObservation?
  private var statusTimer: Timer?
  private var currentBitrate = 10_000_000
  private var lastCongestion = Date.distantPast
  private var savedBrightness: CGFloat?
  private(set) var currentDevice: AVCaptureDevice?

  override init() {
    super.init()
    session.automaticallyConfiguresApplicationAudioSession = false
    server.onClientChanged = { [weak self] in
      self?.sessionQueue.async { [weak self] in self?.updateCaptureDemand() }
    }
    server.onCongestion = { [weak self] in self?.handleCongestion() }

    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(routeChanged), name: AVAudioSession.routeChangeNotification, object: nil)
    center.addObserver(self, selector: #selector(devicesChanged), name: AVCaptureDevice.wasConnectedNotification, object: nil)
    center.addObserver(self, selector: #selector(devicesChanged), name: AVCaptureDevice.wasDisconnectedNotification, object: nil)
    center.addObserver(self, selector: #selector(sessionInterrupted), name: AVCaptureSession.wasInterruptedNotification, object: session)
    center.addObserver(self, selector: #selector(sessionEndedInterruption), name: AVCaptureSession.interruptionEndedNotification, object: session)
    center.addObserver(self, selector: #selector(runtimeError), name: AVCaptureSession.runtimeErrorNotification, object: session)
    center.addObserver(self, selector: #selector(audioInterrupted), name: AVAudioSession.interruptionNotification, object: nil)
    center.addObserver(self, selector: #selector(didEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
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
      let reopen = !running || newConfig.port != config.port || needsListener
      try apply(newConfig)
      if reopen {
        needsListener = true
        try server.start(port: newConfig.port, name: Self.deviceName)
        needsListener = false
      }
      if !running {
        running = true
        updateCaptureDemand()
        DispatchQueue.main.async {
          UIApplication.shared.isIdleTimerDisabled = true
          self.startStatusTimer()
        }
      }
    }
  }

  func update(_ newConfig: StreamConfig) throws {
    try start(newConfig)
  }

  func stop() {
    sessionQueue.sync {
      running = false
      needsSessionRecovery = false
      needsEncoderReset = false
      server.stop()
      if session.isRunning { session.stopRunning() }
      videoQueue.sync {
        encoder?.invalidate()
        encoder = nil
      }
      audioQueue.sync { audioConverter.reset() }
      if audioSessionReady {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        audioSessionReady = false
      }
    }
    setDimmed(false)
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = false
      self.statusTimer?.invalidate()
      self.statusTimer = nil
      self.emitStatus()
    }
  }

  func setDimmed(_ dimmed: Bool) {
    sessionQueue.async {
      self.dimmed = dimmed
      self.updateCaptureDemand()
    }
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

  /// A visible preview uses its own layer. Disable both data outputs while waiting,
  /// and release the camera entirely if neither a preview nor a receiver needs it.
  private func updateCaptureDemand() {
    guard running, !inBackground else { return }
    let live = server.hasClient
    videoOutput.connection(with: .video)?.isEnabled = live
    audioOutput.connection(with: .audio)?.isEnabled = live
    if !live { audioQueue.sync { audioConverter.reset() } }
    if dimmed && !live {
      if session.isRunning { session.stopRunning() }
    } else if !session.isRunning && !session.isInterrupted {
      session.startRunning()
      synchronizeClocks()
    }
  }

  private func synchronizeClocks() {
    let clock = session.synchronizationClock ?? CMClockGetHostTimeClock()
    let offset = Date().timeIntervalSince1970 - CMClockGetTime(clock).seconds
    videoQueue.sync { videoClockOffset = offset }
    audioQueue.sync { audioClockOffset = offset }
  }

  private func apply(_ newConfig: StreamConfig) throws {
    try configureAudioSession()
    let formatChanged = newConfig.width != config.width || newConfig.height != config.height || newConfig.fps != config.fps
    let needsEncoder = !running || formatChanged || needsEncoderReset
    let cameraChanged = videoInput == nil || newConfig.cameraId != config.cameraId
    let microphoneChanged = !running || newConfig.microphoneId != config.microphoneId
    let bitrate = !running || newConfig.bitrate != config.bitrate ? newConfig.bitrate : currentBitrate

    // Validate the encoder and microphone before disturbing a working live camera.
    let replacement = needsEncoder ? try makeEncoder(newConfig, bitrate: bitrate) : nil
    if microphoneChanged {
      try applyMicrophone(newConfig.microphoneId)
      audioQueue.sync { audioConverter.reset() }
    }
    if !running || cameraChanged || formatChanged {
      try configureCamera(newConfig)
      synchronizeClocks()
    }
    if let replacement {
      videoQueue.sync {
        server.setHello(helloPayload(newConfig))
        encoder?.invalidate()
        encoder = replacement
      }
      needsEncoderReset = false
    } else {
      if cameraChanged { server.resync() }
      if bitrate != currentBitrate { videoQueue.sync { encoder?.setBitrate(bitrate) } }
    }
    if bitrate != currentBitrate || !running { server.setBitrate(bitrate) }
    currentBitrate = bitrate
    config = newConfig
    if running && (cameraChanged || formatChanged) { updateCaptureDemand() }
  }

  private func makeEncoder(_ value: StreamConfig, bitrate: Int) throws -> VideoEncoder {
    try VideoEncoder(width: value.width, height: value.height, fps: value.fps, bitrate: bitrate) {
      [weak self] packet, capture in
      guard let self else { return }
      if let packet {
        self.server.send(packet, capture: capture, video: true)
      } else if self.server.encodingFailed(capture) {
        self.sessionQueue.async { self.needsEncoderReset = true }
      }
    }
  }

  private func configureCamera(_ newConfig: StreamConfig) throws {
    let device = try resolveCamera(newConfig.cameraId)
    guard let format = Self.bestFormat(device, width: newConfig.width, height: newConfig.height, fps: newConfig.fps) else {
      throw LanCamError.camera("Esta cámara no graba en \(newConfig.height)p a \(newConfig.fps) fps.")
    }

    session.beginConfiguration()
    defer { session.commitConfiguration() }

    if videoInput?.device != device {
      let input = try AVCaptureDeviceInput(device: device)
      if let old = videoInput { session.removeInput(old) }
      guard session.canAddInput(input) else {
        if let old = videoInput, session.canAddInput(old) { session.addInput(old) }
        throw LanCamError.camera("No pude usar esa cámara.")
      }
      session.addInput(input)
      videoInput = input
      DispatchQueue.main.async {
        self.currentDevice = device
        NotificationCenter.default.post(name: Self.deviceChanged, object: device)
      }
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
      videoOutput.automaticallyConfiguresOutputBufferDimensions = false
      videoOutput.deliversPreviewSizedOutputBuffers = false
      videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
      videoOutput.alwaysDiscardsLateVideoFrames = true
      videoOutput.setSampleBufferDelegate(self, queue: videoQueue)
      audioOutput.setSampleBufferDelegate(self, queue: audioQueue)
      if !session.outputs.contains(videoOutput), session.canAddOutput(videoOutput) { session.addOutput(videoOutput) }
      if !session.outputs.contains(audioOutput), session.canAddOutput(audioOutput) { session.addOutput(audioOutput) }
      guard session.outputs.contains(videoOutput), session.outputs.contains(audioOutput), audioInput != nil else {
        throw LanCamError.camera("No pude activar la cámara y el micrófono.")
      }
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
        && format.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= Double(fps) && $0.maxFrameRate >= Double(fps) }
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
    guard let uid = parts.first, let port = audioSession.availableInputs?.first(where: { $0.uid == uid }) else {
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
  }

  // MARK: helpers

  private func helloPayload(_ config: StreamConfig) -> Data {
    let body: [String: Any] = [
      "v": 1,
      "device": Self.deviceName,
      "clock": "unix",
      "video": ["codec": "h264", "width": config.width, "height": config.height, "fps": config.fps],
      "audio": ["codec": "pcm_s16le", "rate": AudioPCMConverter.sampleRate, "channels": AudioPCMConverter.channels],
    ]
    return (try? JSONSerialization.data(withJSONObject: body)) ?? Data()
  }

  private func wallClockMicros(_ pts: CMTime, offset: Double) -> UInt64 {
    guard pts.isNumeric, offset.isFinite else { return UInt64(Date().timeIntervalSince1970 * 1_000_000) }
    return UInt64(max(0, (pts.seconds + offset) * 1_000_000))
  }

  /// Simple adaptive bitrate: back off 25% on congestion (floor 2 Mbps); recover 10% every 5 s of clean sending.
  private func handleCongestion() {
    sessionQueue.async {
      guard self.running, self.server.hasClient else { return }
      self.lastCongestion = Date()
      let lowered = max(2_000_000, self.currentBitrate * 3 / 4)
      guard lowered != self.currentBitrate else { return }
      self.currentBitrate = lowered
      self.videoQueue.sync { self.encoder?.setBitrate(lowered) }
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
      self.videoQueue.sync { self.encoder?.setBitrate(self.currentBitrate) }
      self.server.setBitrate(self.currentBitrate)
    }
  }

  private func startStatusTimer() {
    statusTimer?.invalidate()
    statusTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      self?.emitStatus()
      self?.recoverBitrate()
      self?.sessionQueue.async { [weak self] in self?.recoverSession() }
    }
    emitStatus()
  }

  private func emitStatus() {
    sessionQueue.async { self.collectStatus() }
  }

  private func collectStatus() {
    let stats = server.takeStats()
    let thermal: String
    switch ProcessInfo.processInfo.thermalState {
    case .nominal: thermal = "nominal"
    case .fair: thermal = "fair"
    case .serious: thermal = "serious"
    case .critical: thermal = "critical"
    @unknown default: thermal = "nominal"
    }
    let clientIP = stats.peer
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
    DispatchQueue.main.async { [body] in self.onStatus?(body) }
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
    audioQueue.async { self.audioConverter.reset() }
    onDevicesChanged?()
  }

  @objc private func devicesChanged(_ note: Notification) {
    onDevicesChanged?()
  }

  @objc private func sessionInterrupted(_ note: Notification) {
    sessionQueue.async {
      guard self.running else { return }
      self.server.resync()
      self.needsSessionRecovery = true
    }
  }

  @objc private func sessionEndedInterruption(_ note: Notification) {
    sessionQueue.async {
      self.needsSessionRecovery = true
      self.recoverSession()
    }
  }

  @objc private func audioInterrupted(_ note: Notification) {
    guard let value = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
    sessionQueue.async {
      self.audioSessionReady = false
      self.audioQueue.sync { self.audioConverter.reset() }
      self.needsSessionRecovery = true
      if value == AVAudioSession.InterruptionType.ended.rawValue { self.recoverSession() }
    }
  }

  @objc private func runtimeError(_ note: Notification) {
    sessionQueue.async {
      guard self.running else { return }
      self.audioSessionReady = false
      self.needsEncoderReset = true
      self.needsSessionRecovery = true
    }
  }

  /// Retry at most once per timer tick if the media services or encoder are still unavailable.
  private func recoverSession() {
    guard running, !inBackground else { return }
    if needsListener {
      do {
        try server.start(port: config.port, name: Self.deviceName)
        needsListener = false
      } catch { /* Keep the preview alive and retry on the next tick. */ }
    }
    guard !session.isInterrupted else { return }
    if needsSessionRecovery {
      do {
        try configureAudioSession()
        try? applyMicrophone(config.microphoneId)
        audioQueue.sync { audioConverter.reset() }
        updateCaptureDemand()
        synchronizeClocks()
        server.resync()
        needsSessionRecovery = !session.isRunning && (!dimmed || server.hasClient)
      } catch { return }
    }
    if needsEncoderReset {
      guard let replacement = try? makeEncoder(config, bitrate: currentBitrate) else { return }
      videoQueue.sync {
        server.resync()
        encoder?.invalidate()
        encoder = replacement
      }
      needsEncoderReset = false
    }
  }

  @objc private func didEnterBackground(_ note: Notification) {
    sessionQueue.async {
      self.inBackground = true
      guard self.running else { return }
      self.server.stop()
      if self.session.isRunning { self.session.stopRunning() }
    }
    if let savedBrightness { UIScreen.main.brightness = savedBrightness }
  }

  /// iOS tears down listening sockets while the app is suspended; reopen on return.
  @objc private func willEnterForeground(_ note: Notification) {
    if savedBrightness != nil { UIScreen.main.brightness = 0.01 }
    sessionQueue.async {
      self.inBackground = false
      guard self.running else { return }
      self.needsListener = true
      self.needsSessionRecovery = true
      self.recoverSession()
    }
  }
}

extension StreamEngine: AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
    if output === videoOutput {
      guard let encoder, let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer),
        CVPixelBufferGetWidth(pixelBuffer) == Int(encoder.width),
        CVPixelBufferGetHeight(pixelBuffer) == Int(encoder.height),
        let capture = server.beginCapture(video: true)
      else { return }
      encoder.encode(pixelBuffer, pts: pts, micros: wallClockMicros(pts, offset: videoClockOffset), capture: capture)
    } else if let capture = server.beginCapture(video: false),
      let packet = audioConverter.convert(sampleBuffer, pts: wallClockMicros(pts, offset: audioClockOffset))
    {
      server.send(packet, capture: capture, video: false)
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didDrop sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    if output === videoOutput { server.recordDrop() }
  }
}
