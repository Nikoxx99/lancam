"""Simulated iPhone: speaks the same protocol with a synthetic 1080p stream.

Lets you test the receiver, the virtual camera and latency on the PC alone:
    uv run lancam fake-phone        # terminal 1
    uv run lancam --host 127.0.0.1  # terminal 2
"""

from __future__ import annotations

import json
import logging
import math
import socket
import threading
import time
from fractions import Fraction

import av
import numpy as np

from . import protocol as p

log = logging.getLogger(__name__)


class FakePhone:
    def __init__(
        self, port: int, width: int, height: int, fps: int, bitrate_mbps: float, advertise: bool
    ) -> None:
        self.port, self.width, self.height, self.fps = port, width, height, fps
        self.bitrate = int(bitrate_mbps * 1_000_000)
        self.advertise = advertise
        self.force_keyframe = threading.Event()

    def _encoder(self):
        enc = av.CodecContext.create("libx264", "w")
        enc.width, enc.height = self.width, self.height
        enc.pix_fmt = "yuv420p"
        enc.framerate = self.fps
        enc.time_base = Fraction(1, self.fps)
        enc.bit_rate = self.bitrate
        enc.max_b_frames = 0
        enc.gop_size = self.fps * 2
        enc.options = {"preset": "ultrafast", "tune": "zerolatency", "profile": "high"}
        return enc

    def _frames(self):
        w, h = self.width, self.height
        y = (np.add.outer(np.arange(h) // 4, np.arange(w) // 4) % 256).astype(np.uint8)
        uv = np.full((h // 4, w), 128, dtype=np.uint8)  # u + v planes stacked, I420 layout
        box = 120
        n = 0
        while True:
            luma = np.roll(y, n * 8, axis=1)
            x = int((math.sin(n / self.fps) * 0.45 + 0.5) * (w - box))
            luma[h // 2 - box // 2 : h // 2 + box // 2, x : x + box] = 235
            yield np.vstack([luma, uv, uv])
            n += 1

    def serve(self) -> None:
        zc = info = None
        if self.advertise:
            from zeroconf import ServiceInfo, Zeroconf

            zc = Zeroconf()
            name = f"LanCam simulado ({socket.gethostname()})"
            info = ServiceInfo(
                p.SERVICE_TYPE,
                f"{name}.{p.SERVICE_TYPE}",
                port=self.port,
                addresses=[socket.inet_aton("127.0.0.1")],
                server=f"{socket.gethostname()}.local.",
            )
            zc.register_service(info)
        srv = socket.create_server(("0.0.0.0", self.port))
        log.info("iPhone simulado esperando conexión en el puerto %d", self.port)
        try:
            while True:
                conn, addr = srv.accept()
                log.info("PC conectado desde %s", addr[0])
                try:
                    self._stream(conn)
                except (ConnectionError, OSError) as exc:
                    log.info("PC desconectado (%s)", exc)
                finally:
                    conn.close()
        finally:
            srv.close()
            if zc and info:
                zc.unregister_service(info)
                zc.close()

    def _control(self, conn: socket.socket) -> None:
        try:
            while True:
                msg = p.read_message(conn)
                if msg.type == p.MSG_REQUEST_KEYFRAME:
                    self.force_keyframe.set()
        except (ConnectionError, OSError, p.ProtocolError):
            pass

    def _stream(self, conn: socket.socket) -> None:
        p.tune_socket(conn)
        hello = {
            "v": 1,
            "device": "iPhone simulado",
            "clock": "unix",
            "video": {"codec": "h264", "width": self.width, "height": self.height, "fps": self.fps},
            "audio": {"codec": "pcm_s16le", "rate": 48000, "channels": 1},
        }
        conn.sendall(p.pack(p.MSG_HELLO, json.dumps(hello).encode()))
        threading.Thread(target=self._control, args=(conn,), daemon=True).start()
        enc = self._encoder()
        frames = self._frames()
        period = 1 / self.fps
        samples_per_frame = 48000 // self.fps
        phase = 0
        start = time.perf_counter()
        for i, plane in enumerate(frames):
            capture_us = time.time_ns() // 1000
            frame = av.VideoFrame.from_ndarray(plane, format="yuv420p")
            frame.pts = i
            if self.force_keyframe.is_set() or i == 0:
                self.force_keyframe.clear()
                frame.pict_type = av.video.frame.PictureType.I
            for pkt in enc.encode(frame):
                flags = p.FLAG_KEYFRAME if pkt.is_keyframe else 0
                conn.sendall(p.pack(p.MSG_VIDEO, bytes(pkt), flags, capture_us))
            t = (np.arange(samples_per_frame) + phase) / 48000
            phase += samples_per_frame
            tone = (np.sin(2 * np.pi * 440 * t) * 3000).astype("<i2").tobytes()
            conn.sendall(p.pack(p.MSG_AUDIO, tone, 0, capture_us))
            sleep = start + (i + 1) * period - time.perf_counter()
            if sleep > 0:
                time.sleep(sleep)
