"""LanCam wire protocol v1 (see docs/protocol.md).

Every message is a 16-byte big-endian header followed by `length` payload bytes:

    magic u16 = 0x4C43 ("LC") | type u8 | flags u8 | pts_us u64 | length u32
"""

from __future__ import annotations

import json
import socket
import struct
from dataclasses import dataclass

MAGIC = 0x4C43
HEADER = struct.Struct(">HBBQI")
HEADER_SIZE = HEADER.size  # 16
MAX_PAYLOAD = 16 * 1024 * 1024

DEFAULT_PORT = 8547
SERVICE_TYPE = "_lancam._tcp.local."

# phone -> PC
MSG_HELLO = 0x01  # JSON stream description; sent on connect and whenever the format changes
MSG_VIDEO = 0x02  # H.264 Annex-B access unit (keyframes carry SPS/PPS)
MSG_AUDIO = 0x03  # PCM s16le interleaved
# PC -> phone
MSG_REQUEST_KEYFRAME = 0x10

FLAG_KEYFRAME = 0x01


class ProtocolError(Exception):
    pass


@dataclass(slots=True)
class Message:
    type: int
    flags: int
    pts_us: int
    payload: bytearray

    @property
    def is_keyframe(self) -> bool:
        return bool(self.flags & FLAG_KEYFRAME)

    def json(self) -> dict:
        return json.loads(self.payload.decode("utf-8"))


def pack(msg_type: int, payload: bytes = b"", flags: int = 0, pts_us: int = 0) -> bytes:
    return HEADER.pack(MAGIC, msg_type, flags, pts_us, len(payload)) + payload


def _recv_into(sock: socket.socket, view: memoryview) -> None:
    while view:
        n = sock.recv_into(view)
        if n == 0:
            raise ConnectionError("connection closed by peer")
        view = view[n:]


def read_message(sock: socket.socket) -> Message:
    header = bytearray(HEADER_SIZE)
    _recv_into(sock, memoryview(header))
    magic, msg_type, flags, pts_us, length = HEADER.unpack(header)
    if magic != MAGIC:
        raise ProtocolError(f"bad magic 0x{magic:04x}")
    if length > MAX_PAYLOAD:
        raise ProtocolError(f"payload too large: {length}")
    payload = bytearray(length)
    if length:
        _recv_into(sock, memoryview(payload))
    return Message(msg_type, flags, pts_us, payload)


def tune_socket(sock: socket.socket) -> None:
    """Low-latency socket settings: no Nagle, big receive buffer so Wi-Fi bursts never stall the phone."""
    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 * 1024 * 1024)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, 256 * 1024)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
