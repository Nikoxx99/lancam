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

**LanCam** turns an iPhone into a wireless webcam and microphone for a Windows PC on the same local network. The iPhone app captures and encodes video in hardware and streams it over Wi-Fi; a small receiver on the PC exposes it as a camera that Zoom, Google Meet, Microsoft Teams, Discord and OBS can use. It is an open-source alternative to DroidCam, EpocCam and Camo for iPhone users on Windows, and brings the idea of Apple's Continuity Camera to Windows.

```
iPhone (LanCam app)                                 Windows PC (lancam receiver)
camera ─► ISP ─► VideoToolbox H.264 ─┐             ┌─► H.264 decoder ─► virtual webcam (OBS Virtual Camera)
mic ─► PCM 48 kHz ────────────────────┴─ TCP 8547 ─┴─► 40 ms jitter buffer ─► audio output (e.g. VB-CABLE)
                         Bonjour _lancam._tcp ───────► automatic discovery
```

## Features

- **Camera selector:** main, ultra wide, telephoto, front, the auto-switching dual/triple cameras and external cameras. Switch during a call without dropping it.
- **Microphone selector:** the iPhone's bottom, front or back mic (cardioid), AirPods and other Bluetooth headsets, wired or USB mics.
- **720p30, 1080p30 and 1080p60**, limited to what each lens supports.
- **Automatic discovery:** the PC finds the iPhone on the Wi-Fi with Bonjour, or connect by IP.
- **Screen dimming** to save battery while streaming.

## Built for latency

**On the iPhone**

- Native 4:2:0 video-range capture: frames go from the image signal processor to the hardware encoder with zero copies or conversions.
- VideoToolbox with **low-latency rate control**, Constrained High profile, **no B-frames**, real-time priority and speed over quality.
- Bitrate cap of 1.5× the average in any 1 s window, so bursts never flood the Wi-Fi.
- Video stabilization off (it buffers frames), late frames discarded, fixed frame rate.
- Encodes only while a PC is connected: no heat or battery spent while idle.
- Custom TCP socket: `TCP_NODELAY`, ~80 ms send buffer and the Wi-Fi *video* service class (WMM AC_VI).
- Congestion control: if more than ~120 ms is queued it drops stale frames, requests a keyframe and lowers the bitrate by 25 %, then recovers on its own.
- Uncompressed PCM audio (no codec delay) with 5 ms hardware buffers.

**On the PC**

- Slice-threaded decoding (no frame-threading delay) with `LOW_DELAY` and `FAST` flags: about 0.4 ms per 1080p frame.
- Frames go to the virtual camera as I420, never converted to RGB.
- Drops and asks for a keyframe instead of falling behind. Optional GPU decoding with `--hwaccel d3d11va`.

Measured with the built-in iPhone simulator: **1080p60 steady, 0 dropped frames, about 5 ms from packet to virtual camera** (Wi-Fi time not included).

## Requirements

- **PC:** Windows 10 or 11, [uv](https://docs.astral.sh/uv/) and [OBS Studio](https://obsproject.com/) (it installs *OBS Virtual Camera*). To use the iPhone mic in other apps: [VB-CABLE](https://vb-audio.com/Cable/).
- **iPhone:** iOS 17 or later with the LanCam app (built in the cloud with Expo EAS, no Mac required).
- Both on the same network. Best results with the PC wired to the router and the iPhone on 5 GHz or 6 GHz Wi-Fi.

## Install

```powershell
winget install OBSProject.OBSStudio
winget install astral-sh.uv
git clone https://github.com/Nikoxx99/lancam.git
cd lancam/desktop
uv sync
```

Build and install the iPhone app (needs an Expo account and an Apple Developer account):

```powershell
cd app
pnpm install
pnpm dlx eas-cli login
pnpm dlx eas-cli build --profile simulator --platform ios   # compile check, no Apple credentials
pnpm dlx eas-cli build --profile preview --platform ios     # installable build for your registered iPhone
```

## Usage

```powershell
cd desktop
uv run lancam                                   # find the iPhone and publish the virtual camera
uv run lancam --audio-device "CABLE Input"      # iPhone mic shows up as "CABLE Output" in other apps
uv run lancam --host 192.168.1.34 --preview     # fixed IP plus a preview window
uv run lancam audio-devices                     # list audio outputs
```

Then choose **OBS Virtual Camera** as the camera in Zoom, Meet, Teams or OBS.

No iPhone at hand? Simulate one:

```powershell
uv run lancam fake-phone --fps 60 --bitrate 16   # terminal 1
uv run lancam --host 127.0.0.1                    # terminal 2
```

## Project layout

| Folder             | What it is                                                                     |
| ------------------ | ------------------------------------------------------------------------------ |
| `app/`             | iPhone app: Expo SDK 58 plus the native Swift module `modules/lancam-stream`.   |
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

- Windows installer for the receiver (today it is a command-line tool).
- Native Windows 11 virtual camera (`MFCreateVirtualCamera`) so OBS is not required.
- Optional HEVC and 4K30 on cameras that support it.
- USB connection.

## License

[MIT](LICENSE) © Nicolas Echeverry
