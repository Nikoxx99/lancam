"""LanCam receiver: turns the iPhone stream into a Windows webcam + microphone."""

from __future__ import annotations

import argparse
import logging
import signal
import sys

from .protocol import DEFAULT_PORT

log = logging.getLogger("lancam")


def _cmd_run(args: argparse.Namespace) -> None:
    from .audio import resolve_device
    from .discovery import discover
    from .receiver import Receiver

    host, port = args.host, args.port
    if not host:
        log.info("Buscando tu iPhone en la red local…")
        phones = discover(timeout=args.discover_timeout, first=True)
        if not phones:
            sys.exit(
                "No encontré ningún iPhone con LanCam abierto. Revisa que estén en la misma red "
                "o pasa la IP que muestra la app: lancam --host 192.168.x.x"
            )
        host, port = phones[0].host, phones[0].port
        log.info("Encontré «%s» en %s:%d", phones[0].name, host, port)

    receiver = Receiver(
        host,
        port,
        vcam=not args.no_vcam,
        vcam_backend=args.vcam_backend,
        preview=args.preview,
        hwaccel=args.hwaccel,
        audio=not args.no_audio,
        audio_device=resolve_device(args.audio_device),
        audio_buffer_ms=args.audio_buffer_ms,
    )
    signal.signal(signal.SIGINT, lambda *_: receiver.stop())
    receiver.run()


def _cmd_discover(args: argparse.Namespace) -> None:
    from .discovery import discover

    phones = discover(timeout=args.discover_timeout)
    if not phones:
        print("No encontré ningún iPhone con LanCam abierto.")
    for ph in phones:
        print(f"{ph.name}\t{ph.host}:{ph.port}")


def _cmd_audio_devices(_args: argparse.Namespace) -> None:
    from .audio import list_output_devices

    for idx, name, api in list_output_devices():
        print(f"{idx:3d}  {name}  [{api}]")


def _cmd_fake_phone(args: argparse.Namespace) -> None:
    from .fake_phone import FakePhone

    w, h = (int(x) for x in args.size.split("x"))
    FakePhone(args.port, w, h, args.fps, args.bitrate, advertise=not args.no_advertise).serve()


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="lancam", description="Usa la cámara y el micrófono de tu iPhone en el PC."
    )
    parser.add_argument("--host", help="IP del iPhone (si no la pasas, lo busco en la red)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--discover-timeout", type=float, default=5.0)
    parser.add_argument("--no-vcam", action="store_true", help="no publicar la cámara virtual")
    parser.add_argument("--vcam-backend", default="obs", help="backend de pyvirtualcam (obs por defecto)")
    parser.add_argument("--preview", action="store_true", help="abrir una ventana de vista previa")
    parser.add_argument("--hwaccel", choices=["d3d11va", "dxva2", "cuda", "qsv"], help="decodificar por GPU")
    parser.add_argument("--no-audio", action="store_true")
    parser.add_argument(
        "--audio-device", help="salida de audio (índice o parte del nombre, p. ej. «CABLE Input»)"
    )
    parser.add_argument("--audio-buffer-ms", type=int, default=40, help="colchón de audio contra cortes")
    parser.add_argument("-v", "--verbose", action="store_true")
    parser.set_defaults(func=_cmd_run)

    sub = parser.add_subparsers()
    sp = sub.add_parser("discover", help="listar iPhones con LanCam abierto")
    sp.add_argument("--discover-timeout", type=float, default=3.0)
    sp.set_defaults(func=_cmd_discover)
    sub.add_parser("audio-devices", help="listar salidas de audio").set_defaults(func=_cmd_audio_devices)
    sp = sub.add_parser("fake-phone", help="simular un iPhone para probar sin el teléfono")
    sp.add_argument("--port", type=int, default=DEFAULT_PORT)
    sp.add_argument("--size", default="1920x1080")
    sp.add_argument("--fps", type=int, default=30)
    sp.add_argument("--bitrate", type=float, default=10, help="Mbps")
    sp.add_argument("--no-advertise", action="store_true")
    sp.set_defaults(func=_cmd_fake_phone)

    args = parser.parse_args()
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        datefmt="%H:%M:%S",
    )
    args.func(args)
