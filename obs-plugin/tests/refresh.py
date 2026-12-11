"""Measure the Bonjour button in an isolated libobs process, without a window.

uv run --no-project python obs-plugin/tests/refresh.py <obs-root> obs-plugin/dist/lancam

The test creates a private hidden source with automatic connection disabled.
No graphics context is needed. libobs may log null graphics diagnostics at teardown.
"""

import argparse
import ctypes as c
import os
import threading
import time
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("obs_root", type=Path)
    parser.add_argument("plugin_dir", type=Path)
    args = parser.parse_args()
    binaries = args.obs_root.resolve() / "bin" / "64bit"
    plugin = args.plugin_dir.resolve()
    with os.add_dll_directory(str(binaries)):
        run(c.CDLL(str(binaries / "obs.dll")), plugin)


def run(obs, plugin):
    ptr, string, flag = c.c_void_p, c.c_char_p, c.c_bool

    def bind(name, ret, *params):
        fun = getattr(obs, name)
        fun.restype = ret
        fun.argtypes = params
        return fun

    updated = threading.Event()

    @c.CFUNCTYPE(None, ptr, ptr)
    def on_updated(*args):
        updated.set()

    if not bind("obs_startup", flag, string, ptr, ptr)(b"en-US", None, None):
        raise RuntimeError("Cannot start libobs")
    source = props = None
    try:
        mod = ptr()
        load = bind("obs_open_module", c.c_int, c.POINTER(ptr), string, string)
        code = load(
            c.byref(mod), (plugin / "lancam.dll").as_posix().encode(), (plugin / "data").as_posix().encode()
        )
        if code or not bind("obs_init_module", flag, ptr)(mod):
            raise RuntimeError(f"Cannot load LanCam ({code})")
        settings = bind("obs_data_create", ptr)()
        bind("obs_data_set_bool", None, ptr, string, flag)(settings, b"close_when_hidden", True)
        create = bind("obs_source_create_private", ptr, string, string, ptr)
        source = create(b"lancam_source", b"Loopback", settings)
        bind("obs_data_release", None, ptr)(settings)
        assert source
        signal = bind("obs_source_get_signal_handler", ptr, ptr)(source)
        connect = bind("signal_handler_connect", None, ptr, string, ptr, ptr)
        connect(signal, b"update_properties", on_updated, None)
        props = bind("obs_source_properties", ptr, ptr)(source)
        button = bind("obs_properties_get", ptr, ptr, string)(props, b"refresh")
        assert button
        click = bind("obs_property_button_clicked", flag, ptr, ptr)
        start = time.perf_counter()
        immediate = click(button, source)
        elapsed = time.perf_counter() - start
        print(f"Blocked for {elapsed * 1000:.2f} ms")
        if not immediate:
            assert elapsed < 0.25
            assert updated.wait(4), "OBS did not receive the refreshed list"
            print(f"List updated after {(time.perf_counter() - start) * 1000:.2f} ms")
            # Destroy a source with a search still pending.
            click(button, source)
    finally:
        if props:
            bind("obs_properties_destroy", None, ptr)(props)
        if source:
            bind("obs_source_release", None, ptr)(source)
        bind("obs_shutdown", None)()
    assert bind("bnum_allocs", c.c_long)() == 0, "libobs allocations remained after shutdown"


if __name__ == "__main__":
    main()
