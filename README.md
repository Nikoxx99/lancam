<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/png/lancam-logo-dark.png">
    <img src="brand/png/lancam-logo.png" alt="LanCam" width="260">
  </picture>
</p>

# LanCam turns your iPhone into a webcam for Windows

[Spanish guide](README.es.md) · [Website](https://nikoxx99.github.io/lancam/) · [OBS plugin](obs-plugin/README.md) · [Support](https://nikoxx99.github.io/lancam/support/) · [Privacy](https://nikoxx99.github.io/lancam/privacy/) · [Protocol](docs/protocol.md) · [Testing](docs/validation.md)

Use your iPhone as a low-latency camera and microphone in **OBS Studio** over local Wi-Fi. LanCam sends landscape video at up to **1080p60** and uncompressed audio straight to your PC. Record or stream in OBS, or use **OBS Virtual Camera** in Zoom, Google Meet, Microsoft Teams and Discord.

Install LanCam on your iPhone or iPad and the OBS plugin on your Windows PC. Both are free and open source under the [MIT license](LICENSE).

[![Download LanCam on the App Store](docs/app-store.svg)](https://apps.apple.com/app/id6845757335)

**[Download the OBS plugin for Windows x64](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.exe)** · [Download ZIP](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.zip) · [Plugin 0.2.0 release notes and SHA-256](https://github.com/Nikoxx99/lancam/releases/tag/obs-v0.2.0)

## Connect your iPhone to OBS

- **Windows PC** — Windows 10 or 11 x64 with [OBS Studio](https://obsproject.com/) 32 or later. The plugin uses OBS's FFmpeg libraries. No Python setup is required.
- **iPhone or iPad** — iOS 17 or iPadOS 17 or later. Open LanCam and allow camera, microphone and local network access. English is the default. Switch to Spanish on the permissions screen or by tapping the connection status. LanCam remembers your choice.
- **Network** — Connect both devices to the same trusted local network. The PC can use Ethernet. LanCam sends media directly over TCP without encryption or pairing. Anyone who can reach the iPhone's listening port can take over the stream.

1. Close OBS. The installer is unsigned. Compare the output of `Get-FileHash .\lancam-obs-windows-x64.exe -Algorithm SHA256` with the release hash. Run the EXE and choose **Install** or **Update**. The installer opens in English and also supports Spanish. For the ZIP, verify its hash, extract the archive and run `.\install.ps1` in PowerShell from the extracted folder.
2. Keep LanCam open on the iPhone. Reopen OBS and choose **Sources → + → iPhone (LanCam)**. **Automatic** connects to the first iPhone it finds via Bonjour. Select your phone by name if several appear.
3. Check that the picture moves in the preview and that speaking moves the source meter in the **Audio Mixer**. You can now record or stream in OBS.

## Use the camera and microphone in video calls

Click **Start Virtual Camera** in OBS, then select **OBS Virtual Camera** as the camera in your meeting app. It carries video only. You can keep using your PC microphone.

To use the iPhone microphone in the call, install [VB-CABLE](https://vb-audio.com/Cable/) and route the audio separately.

1. In OBS, set **Settings → Audio → Monitoring Device** to **CABLE Input**.
2. In **Advanced Audio Properties**, set **iPhone (LanCam)** to **Monitoring Enabled** (**Monitor and Output** in older versions). Leave monitoring off for the call audio to avoid echo.
3. In the meeting app, select **CABLE Output** as the microphone. Speak and check its input meter before joining.

## Adjust the shot

- Choose a rear lens or switch to the front camera. Pick a built-in, Bluetooth, wired or USB microphone from the inputs iOS detects. The PC always receives landscape 16:9 video.
- Start with **1080p30** for calls. Use **1080p60** for motion on supported lenses or **720p30** to reduce network and battery use.
- Tap the connection status for the PC address, frame rate, bitrate, dropped frames and thermal state. The battery level stays visible below it, also with the display dimmed. The moon dims the display while streaming. Tap the screen to restore it.
- Tap the padlock to prevent accidental changes. Hold it to unlock. **Pause** stops both audio and video. Hiding a source in OBS leaves it connected by default.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The source is missing in OBS | Close OBS, install the x64 plugin again and reopen OBS. Check the [plugin compatibility notes](obs-plugin/README.md) and look for `lancam.dll` in the current OBS log. |
| OBS cannot find the iPhone | Check Local Network access in iOS and avoid guest Wi-Fi that isolates devices. Tap the connection status in LanCam. Enter the displayed IP and port (default `8547`) in the source properties. Clear the IP to use Bonjour again. |
| The picture keeps disconnecting | Only one receiver can connect at a time. Stop any other receiver and reuse the existing OBS source across scenes. |
| Video stutters or the phone gets hot | Try 1080p30 or 720p30, dim the display and connect the PC by Ethernet. Check the `[lancam]` lines in **Help → Log Files → View Current Log** for input, output and dropped frames. |
| The call is silent | Check **Use the iPhone microphone** in the source properties and unmute the source. If its meter moves, check the monitoring device and the meeting app's microphone selection. |

## Build the iPhone app

The [TestFlight workflow](.github/workflows/ios-testflight.yml) uses the maintainer's signing credentials. For your own [Expo internal distribution build](https://docs.expo.dev/build/internal-distribution/), use Node.js 24, pnpm, an Expo account and a paid Apple Developer membership. In your checkout, set `expo.ios.bundleIdentifier` in [app.json](app/app.json) to a unique ID for your team.

```powershell
cd app
pnpm install --frozen-lockfile
pnpm dlx eas-cli login
pnpm dlx eas-cli init
pnpm dlx eas-cli device:create
pnpm dlx eas-cli build --platform ios --profile preview
```

Register the iPhone before building, then open the build link on that device to install it. The [Swift streaming module](app/modules/lancam-stream/ios/) requires a native build. `pnpm web` simulates the controls in a browser.

## Test without an iPhone

The [Python receiver and phone simulator](desktop/) are optional. With [uv](https://docs.astral.sh/uv/) and Python 3.12, run the following commands from the repository root in two terminals. Keep OBS closed. The second command decodes video without opening a virtual camera or playing the simulator's 440 Hz tone.

```powershell
# Terminal 1
uv run --project desktop lancam fake-phone --no-advertise --fps 60 --bitrate 16
# Terminal 2
uv run --project desktop lancam --host 127.0.0.1 --no-vcam --no-audio
```

For the OBS virtual camera driver, omit `--no-vcam`. For a real iPhone, omit `--host 127.0.0.1` to discover it automatically. Use `uv run --project desktop lancam audio-devices` to list audio outputs.

The iPhone uses VideoToolbox to encode H.264 without B-frames. When the network falls behind, LanCam drops stale frames and requests a fresh keyframe. See the [wire protocol](docs/protocol.md) for packet formats and queue limits, and the [validation guide](docs/validation.md) to measure latency with OBS and a real iPhone.
