# LanCam for OBS Studio — iPhone webcam and microphone for Windows

[Spanish guide](README.es.md) · [Website](https://nikoxx99.github.io/lancam/) · [Windows x64 installer](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.exe) · [Releases](https://github.com/Nikoxx99/lancam/releases)

LanCam adds **iPhone (LanCam)** to OBS Studio. Stream video up to **1080p at 60 fps** and microphone audio from your iPhone over Wi-Fi. The plugin finds your phone with Bonjour, decodes H.264 with the FFmpeg libraries included in OBS and sends audio to the OBS mixer. Everything runs on your local network. The plugin works without Python.

You need **OBS Studio 32 or later on Windows 10 or 11 (x64)** and the free LanCam app on an iPhone or iPad running iOS 17 or iPadOS 17 or later. Available resolutions and frame rates depend on the lens.

[![Download LanCam on the App Store](../docs/app-store.svg)](https://apps.apple.com/app/id6845757335)

## Install or update

1. Close OBS and [download the installer](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.exe). The executable is unsigned. Before opening it, run `Get-FileHash .\lancam-obs-windows-x64.exe -Algorithm SHA256` in PowerShell and compare the result with the SHA-256 in the [release notes](https://github.com/Nikoxx99/lancam/releases/tag/obs-v0.2.0).
2. Open the file and choose **Install** or **Update**. The installer starts in English. Use the language button to switch to Spanish. If OBS is still running, finish your stream, close OBS and choose **Retry**.
3. Connect the PC and iPhone to the same trusted network. Open LanCam on the iPhone and allow camera, microphone and local network access. The stream has no encryption or pairing.
4. Open OBS and choose **Sources > + > iPhone (LanCam)**. After an update, keep using the existing source. The plugin follows the OBS language, with Spanish available and US English as the fallback.

For Zoom, Meet or Teams, start the virtual camera in OBS and select **OBS Virtual Camera** in the meeting app. The virtual camera carries video only. To send the iPhone microphone to another app, follow the [audio routing instructions](../README.md#use-the-camera-and-microphone-in-video-calls).

The installer works offline with your account's permissions. It writes to `%ProgramData%\obs-studio\plugins\lancam`. If Windows blocks replacement of the DLL, the installer restores the previous translations. To uninstall, close OBS and delete only that folder.

### ZIP and PowerShell

With OBS closed, [download the ZIP](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.zip), verify its SHA-256, extract it and run `.\install.ps1` in PowerShell. You can also install the latest stable plugin directly from PowerShell.

```powershell
irm https://raw.githubusercontent.com/Nikoxx99/lancam/main/obs-plugin/scripts/get.ps1 | iex
```

## Source properties

| Setting | How to use it |
| --- | --- |
| iPhone | Leave **Automatic** selected to connect to the first iPhone found, or choose one by name. |
| Search for iPhones | Refresh the list while keeping the properties window responsive. |
| iPhone IP (optional) | If Bonjour is blocked, enter the address shown in LanCam to connect directly. |
| Port | Use the port shown in the app for a direct connection. The default is `8547`. |
| Use the iPhone microphone | Turn this off when using another microphone. |
| Show each frame as soon as it arrives | On by default for low latency. Turn it off to smooth playback using the iPhone timestamps. |
| Disconnect when not showing | Release the iPhone when the source is hidden in every scene. |

The status at the top shows the connection state, resolution and frame rate. Every 10 seconds the OBS log reports input and output frame rates, dropped frames and estimated latency when the phone and PC clocks are synchronized. See the [streaming protocol](../docs/protocol.md) for details.

## Build on Windows

Use a Developer PowerShell for Visual Studio 2022 with MSVC, CMake 3.28 or later, Ninja and Git on your PATH. With portable MSVC, run `setup_x64.bat` first. Run these commands from the repository root.

```powershell
.\obs-plugin\scripts\build.ps1            # Build and stage in obs-plugin/dist/lancam
.\obs-plugin\scripts\build.ps1 -Install   # Also install into OBS on this PC
.\obs-plugin\scripts\build.ps1 -Package   # Build the EXE and ZIP
.\obs-plugin\scripts\test-installer.ps1   # Test the packages in isolation
```

The first build downloads libobs headers (`-ObsVersion`, default `33.0.3`) and obs-deps with FFmpeg (`-ObsDepsVersion`) into `obs-plugin/.deps`. Add new libobs imports to `cmake/obs.def`. The plugin links against `avcodec-62.dll` and `avutil-60.dll`. If OBS changes FFmpeg major versions, rebuild with matching obs-deps.

`-Package` uses the Windows .NET Framework compiler and `brand/png/lancam.ico`. It produces `obs-plugin/build/lancam-obs-windows-x64.exe` and `obs-plugin/lancam-obs-windows-x64.zip`. Run the installer test in 64-bit Windows PowerShell. It checks a clean install, identical EXE and ZIP payloads, translation keys and placeholders, rollback with a locked DLL and an update that preserves unrelated files.

## Test without an iPhone

```powershell
Set-Location desktop
uv run lancam fake-phone --fps 60 --bitrate 16
```

Select the simulated iPhone in the source properties. The simulator advertises itself over Bonjour and sends a 440 Hz tone. Keep audio monitoring off or route it to a virtual output.

## Publish

[GitHub Actions](../.github/workflows/obs-plugin.yml) builds and tests both packages on pull requests and pushes to `main` that change the plugin, icon or workflow. Set the version in `CMakeLists.txt` before tagging `obs-vX.Y.Z`. The tag must match the installer version. The workflow publishes the EXE and ZIP with SHA-256 checksums. `scripts/get.ps1` installs the latest stable `obs-v*` ZIP and checks its digest when GitHub provides one.
