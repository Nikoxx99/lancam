import AVFoundation
import ExpoModulesCore

/// Live camera preview straight from the capture session (no copies, no JS involvement).
///
/// Like the iOS camera, the image stays level with the horizon and fills the view: full screen in
/// portrait, the 16:9 frame the PC receives in landscape.
final class LanCamPreviewView: ExpoView {
  private let previewLayer = AVCaptureVideoPreviewLayer()
  private var coordinator: AVCaptureDevice.RotationCoordinator?
  private var observation: NSKeyValueObservation?
  private var deviceObserver: NSObjectProtocol?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    previewLayer.videoGravity = .resizeAspectFill
    layer.addSublayer(previewLayer)
    deviceObserver = NotificationCenter.default.addObserver(
      forName: StreamEngine.deviceChanged, object: nil, queue: .main
    ) { [weak self] note in
      guard let self, self.window != nil else { return }
      self.attach(note.object as? AVCaptureDevice)
    }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  deinit {
    if let deviceObserver { NotificationCenter.default.removeObserver(deviceObserver) }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    // React Native may retain a detached view for reuse. Drop its preview connection
    // immediately in screen-saver mode without touching the PC's video output.
    if window == nil {
      attach(nil)
      previewLayer.session = nil
    } else if previewLayer.session == nil {
      previewLayer.session = StreamEngine.shared.session
      attach(StreamEngine.shared.currentDevice)
    }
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
    guard let connection = previewLayer.connection, connection.isVideoRotationAngleSupported(angle),
      connection.videoRotationAngle != angle
    else { return }
    connection.videoRotationAngle = angle
  }
}
