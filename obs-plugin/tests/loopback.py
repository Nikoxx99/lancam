"""Silent OBS integration benchmark. Run from the repository root:

uv run --project desktop python obs-plugin/tests/loopback.py

Use an isolated portable OBS scene with a visible LanCam source on 127.0.0.1
port 18547, low latency on. Start OBS while this script is listening. Compare
the [lancam] log lines across builds for the same 10 s windows. The timestamps
start just before send, excluding encoding. Reconnect timing ends at TCP accept.
Use --faults for the separate recovery checks on the updated plugin.
"""

import argparse
import json
import select
import socket
import time

import av
from lancam_receiver import protocol as p
from lancam_receiver.fake_phone import FakePhone

FPS = 60


def hello(width=1920, height=1080):
    return p.pack(
        p.MSG_HELLO,
        json.dumps(
            {
                "v": 1,
                "device": "Loopback",
                "clock": "unix",
                "video": {"codec": "h264", "width": width, "height": height, "fps": FPS},
            }
        ).encode(),
    )


def encode(slices, width=1920, height=1080):
    phone = FakePhone(0, width, height, FPS, 16, False)
    encoder = phone._encoder()
    if slices:
        encoder.options = {
            **encoder.options,
            "x264-params": f"slices={slices}:sliced-threads=0",
        }
    frames = phone._frames()
    packets = []
    for i in range(FPS):
        frame = av.VideoFrame.from_ndarray(next(frames), format="yuv420p")
        frame.pts = i
        for packet in encoder.encode(frame):
            packets.append((bytes(packet), int(packet.is_keyframe)))
    for packet in encoder.encode(None):
        packets.append((bytes(packet), int(packet.is_keyframe)))
    assert len(packets) == FPS and packets[0][1]
    return packets


def accept(server, label=None, start=None):
    conn, _ = server.accept()
    if label:
        print(f"{label}: {(time.perf_counter() - start) * 1000:.1f} ms", flush=True)
    p.tune_socket(conn)
    conn.settimeout(8)
    conn.sendall(hello())
    request = p.read_message(conn)
    assert request.type == p.MSG_REQUEST_KEYFRAME and not request.payload
    return conn


def stream(conn, packets, seconds, resets=False):
    start = time.perf_counter()
    index = 0
    for i in range(FPS * seconds):
        if i and resets and i % FPS == 0:
            conn.sendall(hello())
            index = 0
        # Match the phone: a recovery request forces the very next frame to be intra.
        if select.select([conn], [], [], 0)[0]:
            assert p.read_message(conn).type == p.MSG_REQUEST_KEYFRAME
            index = 0
        payload, flags = packets[index]
        index = (index + 1) % len(packets)
        conn.sendall(p.pack(p.MSG_VIDEO, payload, flags, time.time_ns() // 1000))
        delay = start + (i + 1) / FPS - time.perf_counter()
        if delay > 0:
            time.sleep(delay)


def check_recovery(server, packets, smaller):
    with accept(server) as conn:
        # Ignore the first request. A P-frame after the rate limit must trigger another.
        time.sleep(0.35)
        conn.sendall(p.pack(p.MSG_VIDEO, packets[1][0]))
        assert p.read_message(conn).type == p.MSG_REQUEST_KEYFRAME
        stream(conn, packets, 1)
        conn.sendall(p.pack(p.MSG_VIDEO, b"invalid access unit", p.FLAG_KEYFRAME))
        assert p.read_message(conn).type == p.MSG_REQUEST_KEYFRAME
        stream(conn, packets, 1)
        # A zero-length packet must not put the decoder into EOF/drain mode.
        conn.sendall(p.pack(p.MSG_VIDEO))
        try:
            assert conn.recv(1) == b""
        except ConnectionResetError:
            pass  # Winsock can signal a reset instead of EOF on close.
    with accept(server) as conn:
        stream(conn, packets, 1)
        conn.sendall(hello(1280, 720))
        assert p.read_message(conn).type == p.MSG_REQUEST_KEYFRAME
        stream(conn, smaller, 1)
        conn.sendall(hello())
        assert p.read_message(conn).type == p.MSG_REQUEST_KEYFRAME
        stream(conn, packets, 11)
    print("Recovery checks passed. Check the final 10 s window for 60 fps and zero drops.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18547)
    parser.add_argument("--faults", action="store_true")
    parser.add_argument("--slices", type=int, default=0, help="0 uses simulator defaults")
    args = parser.parse_args()
    packets = encode(args.slices)
    smaller = encode(args.slices, 1280, 720) if args.faults else None
    with socket.create_server(("127.0.0.1", args.port)) as server:
        server.settimeout(60)
        print("Waiting for OBS", flush=True)
        if args.faults:
            check_recovery(server, packets, smaller)
            return
        conn = accept(server)
        server.settimeout(12)
        for i in range(3):
            with conn:
                stream(conn, packets, 1)
                start = time.perf_counter()
            conn = accept(server, f"Reconnect {i + 1}", start)
        with conn:
            print("Silent socket", flush=True)
            start = time.perf_counter()
            replacement = accept(server, "Silent recovery", start)
        with replacement:
            print("Steady stream", flush=True)
            stream(replacement, packets, 21)
            print("Repeated format announcements", flush=True)
            stream(replacement, packets, 11, resets=True)


if __name__ == "__main__":
    main()
