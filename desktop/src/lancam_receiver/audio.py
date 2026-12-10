"""Low-latency PCM playback with a tiny jitter buffer.

Route it to a virtual cable (e.g. VB-CABLE "CABLE Input") so other apps can pick
"CABLE Output" as their microphone.
"""

from __future__ import annotations

import logging
import threading

import sounddevice as sd

from .stats import Stats

log = logging.getLogger(__name__)


def list_output_devices() -> list[tuple[int, str, str]]:
    apis = sd.query_hostapis()
    out = []
    for idx, dev in enumerate(sd.query_devices()):
        if dev["max_output_channels"] > 0:
            out.append((idx, dev["name"], apis[dev["hostapi"]]["name"]))
    return out


def resolve_device(spec: str | None) -> int | None:
    """Index, or case-insensitive name fragment. Prefers WASAPI (lowest latency on Windows)."""
    if spec is None or spec == "":
        return None
    if spec.isdigit():
        return int(spec)
    matches = [d for d in list_output_devices() if spec.lower() in d[1].lower()]
    if not matches:
        raise SystemExit(f"No encontré una salida de audio que contenga «{spec}». Usa: lancam audio-devices")
    matches.sort(key=lambda d: (d[2] != "Windows WASAPI", d[0]))
    return matches[0][0]


class AudioPlayer:
    def __init__(self, stats: Stats, device: int | None, target_ms: int = 40, max_ms: int = 160) -> None:
        self.stats = stats
        self.device = device
        self.target_ms = target_ms
        self.max_ms = max_ms
        self.lock = threading.Lock()
        self.buf = bytearray()
        self.primed = False
        self.stream: sd.RawOutputStream | None = None
        self.rate = 0
        self.channels = 0
        self.bytes_per_ms = 0.0

    def configure(self, rate: int, channels: int) -> None:
        if (rate, channels) == (self.rate, self.channels) and self.stream is not None:
            return
        self.close()
        self.rate, self.channels = rate, channels
        self.bytes_per_ms = rate * channels * 2 / 1000
        self.stream = sd.RawOutputStream(
            samplerate=rate,
            channels=channels,
            dtype="int16",
            device=self.device,
            latency="low",
            callback=self._callback,
        )
        self.stream.start()
        log.info(
            "Audio: %d Hz, %d canal(es) -> %s", rate, channels, sd.query_devices(self.stream.device)["name"]
        )

    def push(self, pcm: bytes) -> None:
        self.stats.audio_bytes += len(pcm)
        with self.lock:
            self.buf += pcm
            max_bytes = int(self.max_ms * self.bytes_per_ms)
            if len(self.buf) > max_bytes:
                # Too far behind (Wi-Fi burst, clock drift): jump back to the target delay.
                keep = int(self.target_ms * self.bytes_per_ms)
                keep -= keep % (2 * self.channels)
                trimmed = len(self.buf) - keep
                del self.buf[:trimmed]
                self.stats.audio_trimmed_ms += trimmed / self.bytes_per_ms

    def _callback(self, outdata, frames, _time, _status) -> None:
        need = len(outdata)
        with self.lock:
            if not self.primed and len(self.buf) >= self.target_ms * self.bytes_per_ms:
                self.primed = True
            if self.primed and len(self.buf) >= need:
                outdata[:] = self.buf[:need]
                del self.buf[:need]
                return
            if self.primed:
                self.stats.audio_underruns += 1
                self.primed = False
        outdata[:] = b"\x00" * need

    def reset(self) -> None:
        with self.lock:
            self.buf.clear()
            self.primed = False

    def close(self) -> None:
        if self.stream is not None:
            self.stream.stop()
            self.stream.close()
            self.stream = None
        self.reset()
