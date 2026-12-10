from __future__ import annotations

import statistics
import time
from collections import deque
from dataclasses import dataclass, field


@dataclass
class Stats:
    frames_in: int = 0
    frames_out: int = 0
    frames_dropped: int = 0
    video_bytes: int = 0
    audio_bytes: int = 0
    audio_underruns: int = 0
    audio_trimmed_ms: float = 0.0
    resolution: str = "-"
    decode_ms: deque = field(default_factory=lambda: deque(maxlen=120))
    latency_ms: deque = field(default_factory=lambda: deque(maxlen=120))
    _last: float = field(default_factory=time.monotonic)
    _last_in: int = 0
    _last_out: int = 0
    _last_bytes: int = 0

    def line(self) -> str:
        now = time.monotonic()
        dt = max(now - self._last, 1e-6)
        fps_in = (self.frames_in - self._last_in) / dt
        fps_out = (self.frames_out - self._last_out) / dt
        mbps = (self.video_bytes - self._last_bytes) * 8 / dt / 1e6
        self._last, self._last_in, self._last_out, self._last_bytes = (
            now,
            self.frames_in,
            self.frames_out,
            self.video_bytes,
        )
        dec = statistics.median(self.decode_ms) if self.decode_ms else 0.0
        parts = [
            f"{self.resolution}",
            f"entrada {fps_in:4.1f} fps",
            f"salida {fps_out:4.1f} fps",
            f"{mbps:5.1f} Mbps",
            f"decodificación {dec:4.1f} ms",
            f"descartados {self.frames_dropped}",
        ]
        if self.latency_ms:
            parts.append(f"latencia ~{statistics.median(self.latency_ms):.0f} ms")
        if self.audio_underruns:
            parts.append(f"cortes de audio {self.audio_underruns}")
        return " | ".join(parts)
