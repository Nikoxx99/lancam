"""Connects to the phone, demuxes the stream and keeps reconnecting until stopped."""

from __future__ import annotations

import logging
import socket
import threading
import time

from . import protocol as p
from .audio import AudioPlayer
from .stats import Stats
from .video import VideoPipeline, VirtualCamera

log = logging.getLogger(__name__)


class Receiver:
    def __init__(
        self,
        host: str,
        port: int,
        *,
        vcam: bool = True,
        vcam_backend: str | None = "obs",
        vcam_device: str | None = None,
        preview: bool = False,
        hwaccel: str | None = None,
        audio: bool = True,
        audio_device: int | None = None,
        audio_buffer_ms: int = 40,
    ) -> None:
        self.host, self.port = host, port
        self.stats = Stats()
        self.sock: socket.socket | None = None
        self.send_lock = threading.Lock()
        self.stop_event = threading.Event()
        self.video = VideoPipeline(
            self.stats,
            self.request_keyframe,
            VirtualCamera(vcam_backend, vcam_device) if vcam else None,
            preview,
            hwaccel,
        )
        self.audio = AudioPlayer(self.stats, audio_device, target_ms=audio_buffer_ms) if audio else None
        self._last_keyframe_request = 0.0

    def request_keyframe(self) -> None:
        now = time.monotonic()
        if now - self._last_keyframe_request < 0.3:  # the phone needs a moment to answer
            return
        self._last_keyframe_request = now
        sock = self.sock
        if sock is None:
            return
        try:
            with self.send_lock:
                sock.sendall(p.pack(p.MSG_REQUEST_KEYFRAME))
        except OSError:
            pass

    def run(self) -> None:
        self.video.start()
        threading.Thread(target=self._report, name="stats", daemon=True).start()
        try:
            while not self.stop_event.is_set():
                try:
                    self._session()
                except (ConnectionError, TimeoutError, OSError, p.ProtocolError) as exc:
                    if self.stop_event.is_set():
                        break
                    log.warning("Sin conexión con el iPhone (%s). Reintento en 1 s…", exc)
                    time.sleep(1)
        finally:
            self.video.stop()
            if self.audio:
                self.audio.close()

    def stop(self) -> None:
        self.stop_event.set()
        if self.sock is not None:
            try:
                self.sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def _session(self) -> None:
        sock = socket.create_connection((self.host, self.port), timeout=3)
        p.tune_socket(sock)
        sock.settimeout(5)  # the phone sends audio every ~20 ms, so silence means a dead link
        self.sock = sock
        log.info("Conectado a %s:%d", self.host, self.port)
        try:
            while not self.stop_event.is_set():
                msg = p.read_message(sock)
                if msg.type == p.MSG_VIDEO:
                    self.video.submit(msg)
                elif msg.type == p.MSG_AUDIO:
                    if self.audio:
                        self.audio.push(msg.payload)
                elif msg.type == p.MSG_HELLO:
                    hello = msg.json()
                    v, a = hello.get("video", {}), hello.get("audio", {})
                    log.info(
                        "Transmisión de %s: %sx%s a %s fps, %s; audio %s Hz",
                        hello.get("device", "iPhone"),
                        v.get("width"),
                        v.get("height"),
                        v.get("fps"),
                        v.get("codec"),
                        a.get("rate"),
                    )
                    self.video.configure(hello)
                    if self.audio and a:
                        self.audio.configure(int(a.get("rate", 48000)), int(a.get("channels", 1)))
                    self.request_keyframe()
        finally:
            self.sock = None
            sock.close()
            if self.audio:
                self.audio.reset()

    def _report(self) -> None:
        while not self.stop_event.wait(2):
            if self.stats.frames_in:
                log.info(self.stats.line())
