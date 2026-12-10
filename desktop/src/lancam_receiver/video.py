"""H.264 decode + virtual camera / preview output, tuned for latency over smoothness."""

from __future__ import annotations

import logging
import queue
import threading
import time
from collections.abc import Callable

import av
from av.codec.context import CodecContext, Flags, Flags2

from .protocol import Message
from .stats import Stats

log = logging.getLogger(__name__)

# If more than this many frames pile up waiting for the decoder we are falling behind:
# drop everything, ask the phone for a fresh keyframe and resync instead of drifting late.
MAX_QUEUED_FRAMES = 6


def _make_decoder(hwaccel: str | None) -> CodecContext:
    hw = None
    if hwaccel:
        hw = av.codec.hwaccel.HWAccel(device_type=hwaccel, allow_software_fallback=True)
    ctx = CodecContext.create("h264", "r", hwaccel=hw)
    # Slice threads decode one frame on several cores without the 1-frame-per-thread delay
    # that frame threading adds. low_delay + fast skip reorder buffering (the phone never sends B-frames).
    ctx.thread_type = "SLICE"
    ctx.thread_count = 0
    ctx.flags |= Flags.low_delay
    ctx.flags2 |= Flags2.fast
    return ctx


class VirtualCamera:
    """Lazy pyvirtualcam wrapper: opens on the first frame and reopens if the size changes."""

    def __init__(self, backend: str | None, device: str | None) -> None:
        self.backend = backend
        self.device = device
        self.cam = None
        self.shape: tuple[int, int, str] | None = None
        self.fps = 30.0

    def send(self, frame: av.VideoFrame) -> None:
        import pyvirtualcam

        fmt = frame.format.name
        if fmt in ("yuv420p", "yuvj420p"):
            pix, data = pyvirtualcam.PixelFormat.I420, frame.to_ndarray()
        elif fmt == "nv12":
            pix, data = pyvirtualcam.PixelFormat.NV12, frame.to_ndarray()
        else:
            pix, data = pyvirtualcam.PixelFormat.I420, frame.reformat(format="yuv420p").to_ndarray()
        shape = (frame.width, frame.height, pix.name)
        if self.cam is None or shape != self.shape:
            self.close()
            self.cam = pyvirtualcam.Camera(
                frame.width, frame.height, self.fps, fmt=pix, backend=self.backend, device=self.device
            )
            self.shape = shape
            log.info("Cámara virtual lista: %s (%dx%d)", self.cam.device, frame.width, frame.height)
        self.cam.send(data)

    def close(self) -> None:
        if self.cam is not None:
            self.cam.close()
            self.cam = None


class Preview:
    def __init__(self) -> None:
        import cv2

        self.cv2 = cv2
        cv2.namedWindow("LanCam", cv2.WINDOW_NORMAL)

    def show(self, frame: av.VideoFrame) -> bool:
        img = frame.to_ndarray(format="bgr24")
        self.cv2.imshow("LanCam", img)
        return self.cv2.waitKey(1) != 27  # Esc closes

    def close(self) -> None:
        self.cv2.destroyAllWindows()


class VideoPipeline:
    def __init__(
        self,
        stats: Stats,
        request_keyframe: Callable[[], None],
        vcam: VirtualCamera | None,
        preview: bool,
        hwaccel: str | None,
    ) -> None:
        self.stats = stats
        self.request_keyframe = request_keyframe
        self.vcam = vcam
        self.want_preview = preview
        self.hwaccel = hwaccel
        self.queue: queue.Queue[Message | None] = queue.Queue()
        self.waiting_keyframe = True
        self.clock_is_unix = False
        self.thread = threading.Thread(target=self._run, name="decode", daemon=True)
        self.stopped = threading.Event()

    def start(self) -> None:
        self.thread.start()

    def configure(self, hello: dict) -> None:
        video = hello.get("video", {})
        if self.vcam is not None:
            self.vcam.fps = float(video.get("fps", 30))
        self.clock_is_unix = hello.get("clock") == "unix"
        self.reset()

    def reset(self) -> None:
        self.waiting_keyframe = True
        self._drain()
        self.queue.put(None)  # tells the decoder to start over with a fresh context

    def submit(self, msg: Message) -> None:
        """Called from the network thread. Never blocks."""
        self.stats.video_bytes += len(msg.payload)
        self.stats.frames_in += 1
        if self.waiting_keyframe:
            if not msg.is_keyframe:
                self.stats.frames_dropped += 1
                return
            self.waiting_keyframe = False
        if self.queue.qsize() >= MAX_QUEUED_FRAMES:
            log.warning(
                "El decodificador va atrasado: descarto %d cuadros y pido un keyframe", self.queue.qsize()
            )
            self.stats.frames_dropped += self._drain()
            self.waiting_keyframe = not msg.is_keyframe
            if self.waiting_keyframe:
                self.stats.frames_dropped += 1
                self.request_keyframe()
                return
        self.queue.put(msg)

    def stop(self) -> None:
        self.stopped.set()
        self.queue.put(None)
        self.thread.join(timeout=2)

    def _drain(self) -> int:
        dropped = 0
        while True:
            try:
                if self.queue.get_nowait() is not None:
                    dropped += 1
            except queue.Empty:
                return dropped

    def _run(self) -> None:
        decoder = _make_decoder(self.hwaccel)
        preview = Preview() if self.want_preview else None
        try:
            while not self.stopped.is_set():
                msg = self.queue.get()
                if msg is None:
                    decoder = _make_decoder(self.hwaccel)
                    continue
                t0 = time.perf_counter()
                try:
                    frames = decoder.decode(av.Packet(bytes(msg.payload)))
                except av.error.FFmpegError as exc:
                    log.warning("Error decodificando (%s); pido un keyframe", exc)
                    self.waiting_keyframe = True
                    self.request_keyframe()
                    continue
                for frame in frames:
                    self.stats.decode_ms.append((time.perf_counter() - t0) * 1000)
                    if self.vcam is not None:
                        self.vcam.send(frame)
                    if preview is not None and not preview.show(frame):
                        preview.close()
                        preview = None
                    self.stats.frames_out += 1
                    self.stats.resolution = f"{frame.width}x{frame.height}"
                    if self.clock_is_unix and msg.pts_us:
                        self.stats.latency_ms.append(time.time() * 1000 - msg.pts_us / 1000)
        finally:
            if preview is not None:
                preview.close()
            if self.vcam is not None:
                self.vcam.close()
