# LanCam streaming protocol v1

[Español](protocol.es.md) · [Setup](../README.md) · [Validation](validation.md)

The iPhone listens on IPv4 TCP port **8547** and advertises `_lancam._tcp.local.` via Bonjour. The PC connects to the advertised address and port or uses a manual address. A new connection replaces the current receiver, even on the same PC.

Use a trusted LAN. Version 1 has no authentication, pairing or transport encryption. Anyone who can reach the listening port can receive the stream and displace the current receiver.

## Message framing

Read exactly **16 bytes** for the header, then exactly `length` bytes for the payload. A TCP read can return part of a message or span several messages. Header fields are unsigned and big-endian (`>HBBQI` in Python).

| Offset | Field | Type | Meaning |
| --- | --- | --- | --- |
| 0 | `magic` | u16 | `0x4C43` (ASCII `LC`) |
| 2 | `type` | u8 | Message type below |
| 3 | `flags` | u8 | Bit 0 marks a video keyframe. Set unused bits to zero. |
| 4 | `pts_us` | u64 | Capture time in microseconds since the Unix epoch on the sender's clock. Use zero for HELLO and control messages. |
| 12 | `length` | u32 | Payload size in bytes, excluding the header |

Both receivers reject an invalid magic number or a payload larger than **16 MiB**. The OBS plugin also closes the connection on an empty HELLO or VIDEO.

| Type | Direction | Payload |
| --- | --- | --- |
| `0x01` HELLO | iPhone → PC | UTF-8 JSON describing the stream on connection and after format changes |
| `0x02` VIDEO | iPhone → PC | One H.264 Annex B access unit. Keyframes include SPS and PPS. |
| `0x03` AUDIO | iPhone → PC | Signed 16-bit little-endian PCM, interleaved. The iPhone sends 48 kHz mono. |
| `0x10` REQUEST_KEYFRAME | PC → iPhone | Empty. Send the 16-byte header only. |

### HELLO

```json
{
  "v": 1,
  "device": "iPhone",
  "clock": "unix",
  "video": { "codec": "h264", "width": 1920, "height": 1080, "fps": 30 },
  "audio": { "codec": "pcm_s16le", "rate": 48000, "channels": 1 }
}
```

After HELLO, reset video decoding, request a keyframe and ignore dependent video frames until a keyframe arrives. Audio can start immediately. Compute sample frames per AUDIO message as `length / (2 × channels)`. Packet duration can vary.

The complete keyframe request in hexadecimal is `4C 43 10 00 00 00 00 00 00 00 00 00 00 00 00 00`. The iPhone closes the session on an invalid control header or a nonzero control payload length.

## Sender behavior

These values describe implementation settings. End-to-end latency depends on capture, network conditions, decoding and output.

- **Encoding.** VideoToolbox encodes H.264 without B-frames. The app targets 5 Mbps at 720p30, 10 Mbps at 1080p30 and 16 Mbps at 1080p60. It requests a one-second rate limit of 1.5 times the target to control bursts.
- **Socket.** `TCP_NODELAY` avoids waiting to combine writes. The sender requests a send buffer of 80 ms of video at the current target, with a minimum of 64 KiB, to limit data hidden in the kernel. The send timeout is 2 s.
- **Queue.** Pending video has a byte budget of 120 ms at the current bitrate. A single large keyframe can exceed it. On overflow, a new keyframe replaces queued video. Otherwise the sender drops pending media and forces a keyframe.
- **Stalls.** Pending media expires after 120 ms on a monotonic clock. A write blocked for 120 ms stops new encoding and audio conversion. A partial packet must finish in order or the connection must close. Connection and format changes invalidate earlier capture callbacks.
- **Recovery.** Congestion reduces the target bitrate by 25% down to 2 Mbps. After more than 5 s without congestion, the sender raises it in 10% steps at similar intervals up to the selected target.

## Receiver behavior

- Both receivers discard a full six-frame decode queue when another frame arrives. They resume with a keyframe. The OBS plugin also resets on a decode error and spaces keyframe requests at least 300 ms apart.
- OBS shares incoming video packets with FFmpeg and flushes the decoder on HELLO. It maps capture timestamps to the OBS clock using the minimum observed arrival offset over four-second windows. Its log estimates latency using wall clocks, so clock skew can distort the result.
- The plugin times out after 1.5 s without incoming data, clears the last frame on disconnect and retries after 250 ms. A failed connection attempt triggers a 1 s wait.
- The Python receiver buffers 40 ms of audio by default to absorb jitter. Above 160 ms it trims back to the target. This buffer is specific to Python.

## Reference implementations

[iOS sender](../app/modules/lancam-stream/ios/StreamServer.swift) · [Packet layout](../app/modules/lancam-stream/ios/StreamPacket.swift) · [Queue](../app/modules/lancam-stream/ios/StreamQueue.swift) · [OBS receiver](../obs-plugin/src/lancam-source.c) · [Python protocol](../desktop/src/lancam_receiver/protocol.py) · [Phone simulator](../desktop/src/lancam_receiver/fake_phone.py)
