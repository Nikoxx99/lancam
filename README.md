<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/png/lancam-logo-dark.png">
    <img src="brand/png/lancam-logo.png" alt="LanCam" width="360">
  </picture>
</p>

<p align="center">
  <strong>Use your iPhone as a low-latency 1080p60 webcam and microphone for Windows, over Wi-Fi.</strong><br>
  Free and open source. Pick any lens and any mic.
</p>

<p align="center">
  <a href="https://nikoxx99.github.io/lancam/">Website</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="docs/protocol.md">Protocol</a> ·
  <a href="#install">Install</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-0A84FF">
  <img alt="iOS 17+" src="https://img.shields.io/badge/iOS-17%2B-0A84FF">
  <img alt="Windows 10/11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0A84FF">
  <img alt="1080p60" src="https://img.shields.io/badge/video-1080p60-0A84FF">
</p>

---

**LanCam** turns an iPhone into a wireless webcam and microphone for a Windows PC on the same local network. The iPhone app captures and encodes video in hardware and streams it over Wi-Fi; a plugin for OBS Studio receives it on the PC, and OBS's virtual camera makes it available to Zoom, Google Meet, Microsoft Teams and Discord. It is an open-source alternative to DroidCam, EpocCam and Camo for iPhone users on Windows, and brings the idea of Apple's Continuity Camera to Windows.

```
iPhone (LanCam app)                                 Windows PC (OBS + LanCam plugin)
camera ─► ISP ─► VideoToolbox H.264 ─┐             ┌─► H.264 decoder ─► "iPhone (LanCam)" source ─► OBS Virtual Camera
mic ─► PCM 48 kHz ────────────────────┴─ TCP 8547 ─┴─► source audio ─► OBS mixer (monitor to VB-CABLE for other apps)
                         Bonjour _lancam._tcp ───────► automatic discovery
```

## Features

- **Camera selector:** main, ultra wide, telephoto, front, the auto-switching dual/triple cameras and external cameras. Switch during a call without dropping it.
- **Microphone selector:** the iPhone's bottom, front or back mic (cardioid), AirPods and other Bluetooth headsets, wired or USB mics.
- **720p30, 1080p30 and 1080p60**, limited to what each lens supports.
- **Automatic discovery:** the PC finds the iPhone on the Wi-Fi with Bonjour, or connect by IP.
- **Stream controls.** Tap the status for the connected PC, frame rate, bitrate, dropped frames and thermal state. Tap the padlock to lock controls. Hold to unlock.
- **Screen dimming.** The moon button removes the preview while streaming continues. With no connected PC, capture stops until needed again.

## Built for latency

**On the iPhone**

- Native 4:2:0 video-range capture: frames go from the image signal processor to the hardware encoder with zero copies or conversions.
- VideoToolbox with **low-latency rate control**, Constrained High profile, **no B-frames**, real-time priority and speed over quality.
- Bitrate cap of 1.5× the average in any 1 s window, so bursts never flood the Wi-Fi.
- Video stabilization off (it buffers frames), late frames discarded, fixed frame rate.
- Encodes only while a PC is connected. Standard H.264 output is copied once into the final packet. Compatible mono audio bypasses resampling.
- Custom TCP socket: `TCP_NODELAY`, ~80 ms send buffer and the Wi-Fi *video* service class (WMM AC_VI).
- Congestion control: if more than ~120 ms is queued it drops stale frames, requests a keyframe and lowers the bitrate by 25 %, then recovers on its own.
- Uncompressed PCM audio (no codec delay) with 5 ms hardware buffers.

**On the PC**

- The plugin shares incoming video packets with FFmpeg and reuses the decoder across format changes. It detects a stalled connection after 1.5 s without data and retries 250 ms after a disconnect.
- Frames go to the virtual camera as I420, never converted to RGB.
- Drops and asks for a keyframe instead of falling behind. The Python receiver supports optional GPU decoding with `--hwaccel d3d11va`.

Previous Python receiver measurement with the built-in iPhone simulator: **1080p60 steady, 0 dropped frames, about 5 ms from packet to virtual camera** (Wi-Fi time not included).

## Requirements

- **PC:** Windows 10 or 11 and [OBS Studio](https://obsproject.com/) 32 or later. To use the iPhone mic in other apps: [VB-CABLE](https://vb-audio.com/Cable/).
- **iPhone:** iOS 17 or later with the LanCam app.
- Both on the same network. Best results with the PC wired to the router and the iPhone on 5 GHz or 6 GHz Wi-Fi.

## Install

**OBS plugin.** Close OBS, [download LanCam for Windows x64](https://github.com/Nikoxx99/lancam/releases/latest/download/lancam-obs-windows-x64.exe) and open the installer. Confirm the installation or update and reopen OBS. The executable is currently unsigned. Check its SHA-256 in [Releases](https://github.com/Nikoxx99/lancam/releases).

You can also install it from PowerShell.

```powershell
irm https://raw.githubusercontent.com/Nikoxx99/lancam/main/obs-plugin/scripts/get.ps1 | iex
```

The plugin is installed in `C:\ProgramData\obs-studio\plugins\lancam`. You can also download `lancam-obs-windows-x64.zip` from [Releases](https://github.com/Nikoxx99/lancam/releases), unzip it and run `install.ps1`. To build it yourself, see [`obs-plugin/`](obs-plugin/README.md).

**iPhone app.** Every push to `main` that touches `app/` builds the app on a GitHub macOS runner and uploads it to TestFlight (`.github/workflows/ios-testflight.yml`). To build it with Expo EAS instead (needs an Expo account and an Apple Developer account):

```powershell
cd app
pnpm install
pnpm dlx eas-cli login
pnpm dlx eas-cli build --profile simulator --platform ios   # compile check, no Apple credentials
pnpm dlx eas-cli build --profile preview --platform ios     # installable build for your registered iPhone
```

## Usage

1. Open LanCam on the iPhone.
2. In OBS: **Sources > + > iPhone (LanCam)**. It finds the iPhone on your Wi-Fi by itself; if it does not show up, type its IP in the source's properties.
3. For Zoom, Meet or Teams, click **Start Virtual Camera** in OBS and choose **OBS Virtual Camera** there.

The iPhone mic arrives as the source's audio. For other apps to hear it, set **Settings > Audio > Monitoring Device** to *CABLE Input*, set the source to *Monitor and Output* in **Advanced Audio Properties**, and pick *CABLE Output* as the microphone in the other app.

### Command-line receiver (Python)

The `lancam` receiver in `desktop/` does the same without opening OBS (it still uses OBS's virtual camera driver) and includes the iPhone simulator used in tests. It needs [uv](https://docs.astral.sh/uv/):

```powershell
cd desktop
uv sync
uv run lancam                                   # find the iPhone and publish the virtual camera
uv run lancam --audio-device "CABLE Input"      # iPhone mic shows up as "CABLE Output" in other apps
uv run lancam --host 192.168.1.34 --preview     # fixed IP plus a preview window
uv run lancam audio-devices                     # list audio outputs
```

No iPhone at hand? Simulate one; the OBS plugin finds it too:

```powershell
uv run lancam fake-phone --fps 60 --bitrate 16   # terminal 1
uv run lancam --host 127.0.0.1 --no-audio         # terminal 2 (or add the OBS source)
```

## Project layout

| Folder             | What it is                                                                     |
| ------------------ | ------------------------------------------------------------------------------ |
| `app/`             | iPhone app: Expo SDK 58 plus the native Swift module `modules/lancam-stream`.   |
| `obs-plugin/`      | OBS Studio source plugin in C: Bonjour discovery, H.264 decoding, audio.        |
| `desktop/`         | Windows receiver in Python (uv): virtual camera, audio and the iPhone simulator. |
| `docs/`            | Network protocol and the website (GitHub Pages).                               |
| `brand/`           | Logo, app icon and social images (SVG sources plus the render script).         |
| `site/`            | Website generator (English and Spanish from one template).                     |

## FAQ

**Is LanCam free?** Yes. MIT licensed, no ads, watermarks or resolution limits.

**Do I need a Mac?** No. The iPhone app is compiled in the cloud with Expo EAS from Windows. Installing it on your iPhone needs an Apple Developer account.

**Is it on the App Store?** Not yet. LanCam is in early development; for now you build and install it yourself.

**How is it different from DroidCam, EpocCam or Camo?** It is open source, made only for the local network and tuned for latency: hardware H.264 without B-frames, uncompressed audio, and a sender that drops frames instead of building up delay. You can also pick any of the iPhone's lenses and microphones.

**Is this Continuity Camera for Windows?** Same idea. Continuity Camera works with Macs; LanCam brings iPhone-as-webcam to Windows PCs.

**Does it work over USB?** Not yet; Wi-Fi only for now.

## Roadmap

- Native Windows 11 virtual camera (`MFCreateVirtualCamera`) so OBS is not required.
- Optional HEVC and 4K30 on cameras that support it.
- USB connection.

## License

[MIT](LICENSE) © Nicolas Echeverry
