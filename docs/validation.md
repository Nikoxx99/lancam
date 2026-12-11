# Validate LanCam on iPhone and Windows

[Español](validation.es.md) · [Setup](../README.md) · [Protocol](protocol.md) · [OBS plugin](../obs-plugin/README.md)

Use the browser for controls, local tests for transport and a real iPhone for camera, microphone, heat and end-to-end latency. Record the app version and build, plugin version, Windows and OBS versions, iPhone model and iOS version with each run.

## Viewfinder and language

From the repository root, use Node.js 24 and pnpm. The web build uses a simulated camera and needs no access to your webcam or microphone.

```powershell
cd app
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo export --platform web
pnpm exec playwright install chromium --only-shell
node tests/viewfinder.cjs
```

Inspect `app/screenshots/` for clipped text, overlapping controls and horizontal scrolling in portrait and landscape. Check both languages with long microphone names, denied permissions, a missing Wi-Fi connection, slow network and high temperature.

On a fresh install, expect English. Switch to Spanish from the connection status, relaunch and verify the selection persists. With permissions denied, switch back to English from the permissions screen. Restore permissions and check that the viewfinder opens in English.

## Native streaming tests

[LanCam app checks](../.github/workflows/app-checks.yml) type-checks the engine against the iOS SDK and runs two Swift tests on macOS. Each test includes local commands at the top.

- [StreamPipelineTests](../app/tests/StreamPipelineTests.swift) checks packet bytes, queue limits and congestion recovery. `--benchmark` measures video packet assembly only.
- [StreamServerTests](../app/tests/StreamServerTests.swift) replaces the TCP receiver 100 times and attempts to send stale samples. Check that each new receiver starts with HELLO and receives only its own media.

## OBS on Windows

Use a dedicated portable copy of OBS Studio 32 or later on Windows x64. With OBS closed, place `portable_mode.txt` in its root and copy the built `obs-plugin/dist/lancam` folder to `<obs>/plugins/lancam`. Launch with `--portable` and create an isolated scene with a visible **iPhone (LanCam)** source. Set the IP to `127.0.0.1`, port to `18547` and enable **Show each frame as soon as it arrives**. Save and close OBS.

Run each command separately from the repository root with [uv](https://docs.astral.sh/uv/). For each loopback test, open portable OBS when the terminal prints `Waiting for OBS`. Close it between tests. These scripts produce no audio.

```powershell
uv run --project desktop python obs-plugin/tests/loopback.py
uv run --project desktop python obs-plugin/tests/loopback.py --faults
uv run --no-project python obs-plugin/tests/refresh.py C:\OBS-portable obs-plugin/dist/lancam
```

| Test | What to verify |
| --- | --- |
| [Loopback](../obs-plugin/tests/loopback.py) | Three reconnects, recovery from a silent socket, steady video and repeated HELLO messages. Compare matching 10-second windows in the OBS log. |
| `--faults` | Check for a repeated keyframe request, recovery after corrupt and empty video, and a switch from 1080p to 720p and back. Inspect the final 10-second window for lost frames even if the script passes. |
| [Refresh](../obs-plugin/tests/refresh.py) | Replace `C:\OBS-portable` with the OBS root. This runs in a separate libobs process. Check the Bonjour button response, list refresh and shutdown with a search pending. |

In **Help → Log Files → View Current Log**, find `[lancam]`. Compare `in` and `out` fps, `dropped` frames and `latency`. Loopback latency starts just before sending an encoded frame and ends when the plugin hands it to OBS. It excludes the sensor, encoder, Wi-Fi and virtual camera. Reconnect timing ends at TCP acceptance. The first visible frame can arrive later.

## Real iPhone and virtual camera

Clear the loopback IP, restore port `8547` and choose automatic discovery. Keep the same phone, lens, framing, lighting, brightness, charging setup, network and OBS scene across builds. Let the phone return to its normal thermal state between runs.

1. **Sustained stream.** Test 1080p30 and, where supported, 1080p60. Run each for at least 30 minutes with the viewfinder visible and again with the display dimmed. Record starting and ending battery levels, time in each thermal state, fps, drops and interruptions. Clap at the start and end to check audio sync in an OBS recording.
2. **End-to-end latency.** Point the camera at a stopwatch on the PC. Capture the original stopwatch and its image in a virtual camera preview in the same screenshot. Subtract the displayed readings across multiple samples and report the sample count, median and 95th percentile. Separate device clocks can skew the OBS log estimate.
3. **Camera and audio.** Change lenses, quality and microphones. Unplug an external microphone. Verify 16:9 landscape output, moving video and a responsive source meter. Select OBS Virtual Camera in a meeting preview and check the [separate microphone route](../README.md#use-the-camera-and-microphone-in-video-calls).
4. **Recovery.** Background and reopen LanCam. Disconnect and restore Wi-Fi. Check brightness, picture and sound after each interruption. Measure from network restoration to the first new visible frame.
5. **Controls.** Lock the controls and try to pause. Unlock and pause to confirm both audio and video stop. Resume, dim the screen and disconnect OBS. Verify capture suspends and resumes when OBS reconnects.
