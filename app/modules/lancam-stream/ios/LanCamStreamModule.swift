import ExpoModulesCore

struct StreamOptions: Record {
  @Field var cameraId: String? = nil
  @Field var microphoneId: String? = nil
  @Field var width: Int = 1920
  @Field var height: Int = 1080
  @Field var fps: Int = 30
  @Field var bitrate: Int = 10_000_000
  @Field var port: Int = 8547

  func toConfig() -> StreamConfig {
    StreamConfig(
      cameraId: cameraId,
      microphoneId: microphoneId,
      width: width,
      height: height,
      fps: fps,
      bitrate: bitrate,
      port: UInt16(clamping: port)
    )
  }
}

final class LanCamException: GenericException<String> {
  override var reason: String { param }
}

public final class LanCamStreamModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LanCamStream")

    Events("onStatus", "onDevicesChanged")

    OnCreate {
      StreamEngine.shared.onStatus = { [weak self] body in
        self?.sendEvent("onStatus", body)
      }
      StreamEngine.shared.onDevicesChanged = { [weak self] in
        self?.sendEvent("onDevicesChanged", [:])
      }
    }

    AsyncFunction("requestPermissions") { () async -> Bool in
      await StreamEngine.requestPermissions()
    }

    AsyncFunction("getCameras") { () -> [[String: Any]] in
      StreamEngine.listCameras()
    }

    AsyncFunction("getMicrophones") { () throws -> [[String: Any]] in
      do {
        return try StreamEngine.shared.listMicrophones()
      } catch {
        throw LanCamException(error.localizedDescription)
      }
    }

    AsyncFunction("start") { (options: StreamOptions) throws in
      do {
        try StreamEngine.shared.start(options.toConfig())
      } catch {
        throw LanCamException(error.localizedDescription)
      }
    }

    AsyncFunction("update") { (options: StreamOptions) throws in
      do {
        try StreamEngine.shared.update(options.toConfig())
      } catch {
        throw LanCamException(error.localizedDescription)
      }
    }

    AsyncFunction("stop") {
      StreamEngine.shared.stop()
    }

    Function("setDimmed") { (dimmed: Bool) in
      StreamEngine.shared.setDimmed(dimmed)
    }

    Function("getLocalAddress") { () -> String? in
      StreamEngine.wifiAddress()
    }

    View(LanCamPreviewView.self) {}
  }
}
