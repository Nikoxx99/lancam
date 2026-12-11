import AVFoundation
import ExpoModulesCore

/// Live camera preview straight from the capture session (no copies, no JS involvement).
///
/// It shows exactly what the PC receives: the landscape 16:9 frame, filling the view. Held in
/// portrait, the image stays landscape (sideways) instead of turning into a small vertical strip,
/// the same way StreamEngine keeps the stream landscape.
final class LanCamPreviewView: ExpoView {
  private let previewLayer = AVCaptureVideoPreviewLayer()
  /// Last landscape angle (0 or 180), kept while the phone is in portrait.
  private var landscapeAngle: CGFloat = 0
  private var coordinator: AVCaptureDevice.RotationCoordinator?
  private var observation: NSKeyValueObservation?
  private var deviceObserver: NSObjectProtocol?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    previewLayer.session = StreamEngine.shared.session
    previewLayer.videoGravity = .resizeAspectFill
    layer.addSublayer(previewLayer)
    deviceObserver = NotificationCenter.default.addObserver(
      forName: StreamEngine.deviceChanged, object: nil, queue: .main
    ) { [weak self] note in
      self?.attach(note.object as? AVCaptureDevice)
    }
    attach(StreamEngine.shared.currentDevice)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  deinit {
    if let deviceObserver { NotificationCenter.default.removeObserver(deviceObserver) }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    previewLayer.frame = bounds
    CATransaction.commit()
  }

  private func attach(_ device: AVCaptureDevice?) {
    observation = nil
    coordinator = nil
    guard let device else { return }
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: previewLayer)
    self.coordinator = coordinator
    apply(coordinator.videoRotationAngleForHorizonLevelPreview)
    observation = coordinator.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.new]) {
      [weak self] coordinator, _ in
      let angle = coordinator.videoRotationAngleForHorizonLevelPreview
      DispatchQueue.main.async { self?.apply(angle) }
    }
  }

  private func apply(_ angle: CGFloat) {
    let normalized = Int(angle.rounded()) % 360
    if normalized == 0 || normalized == 180 { landscapeAngle = CGFloat(normalized) }
    guard let connection = previewLayer.connection, connection.isVideoRotationAngleSupported(landscapeAngle),
      connection.videoRotationAngle != landscapeAngle
    else { return }
    connection.videoRotationAngle = landscapeAngle
  }
}
