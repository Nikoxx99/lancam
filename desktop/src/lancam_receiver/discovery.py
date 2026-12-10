"""Find LanCam phones on the local network via Bonjour / mDNS."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass

from zeroconf import ServiceBrowser, ServiceListener, Zeroconf

from .protocol import SERVICE_TYPE


@dataclass(frozen=True, slots=True)
class Phone:
    name: str
    host: str
    port: int


class _Collector(ServiceListener):
    def __init__(self) -> None:
        self.found: dict[str, Phone] = {}
        self.event = threading.Event()

    def add_service(self, zc: Zeroconf, type_: str, name: str) -> None:
        info = zc.get_service_info(type_, name, timeout=2000)
        if not info:
            return
        addresses = info.parsed_scoped_addresses()
        ipv4 = [a for a in addresses if ":" not in a]
        if not (ipv4 or addresses):
            return
        label = name.removesuffix("." + type_)
        self.found[name] = Phone(label, (ipv4 or addresses)[0], info.port or 0)
        self.event.set()

    def update_service(self, zc: Zeroconf, type_: str, name: str) -> None:
        self.add_service(zc, type_, name)

    def remove_service(self, zc: Zeroconf, type_: str, name: str) -> None:
        self.found.pop(name, None)


def discover(timeout: float = 3.0, first: bool = False) -> list[Phone]:
    zc = Zeroconf()
    collector = _Collector()
    browser = ServiceBrowser(zc, SERVICE_TYPE, collector)
    try:
        deadline = time.monotonic() + timeout
        if first:
            collector.event.wait(timeout)
        else:
            while time.monotonic() < deadline:
                time.sleep(0.1)
        return list(collector.found.values())
    finally:
        browser.cancel()
        zc.close()
