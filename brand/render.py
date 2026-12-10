"""Render the LanCam brand SVGs to every PNG the app, README and website need.

    uv run --no-project --with resvg-py --with pillow python brand/render.py
"""

import io
from pathlib import Path

import resvg_py
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"


def render(svg: Path, width: int) -> Image.Image:
    png = bytes(resvg_py.svg_to_bytes(svg_path=str(svg), width=width))
    return Image.open(io.BytesIO(png)).convert("RGBA")


def save(img: Image.Image, path: Path, opaque: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if opaque:
        # iOS rejects app icons with an alpha channel.
        img = img.convert("RGB")
    img.save(path, optimize=True)
    print(f"{path.relative_to(ROOT)}  {img.size[0]}x{img.size[1]}")


icon = BRAND / "lancam-icon.svg"
logo = BRAND / "lancam-logo.svg"
mark = BRAND / "lancam-mark.svg"
social = BRAND / "lancam-social.svg"

# App
save(render(icon, 1024), ROOT / "app/assets/icon.png", opaque=True)
save(render(mark, 1024), ROOT / "app/assets/splash-icon.png")
save(render(mark, 64), ROOT / "app/assets/favicon.png")

# Brand kit / README
save(render(icon, 512), BRAND / "png/lancam-icon-512.png", opaque=True)
save(render(mark, 512), BRAND / "png/lancam-mark-512.png")
save(render(logo, 980), BRAND / "png/lancam-logo.png")
save(render(BRAND / "lancam-logo-dark.svg", 980), BRAND / "png/lancam-logo-dark.png")
save(render(social, 1280), BRAND / "png/lancam-social-1280x640.png", opaque=True)

# Website (docs/ is served by GitHub Pages)
site = ROOT / "docs"
save(render(mark, 32), site / "favicon-32.png")
save(render(icon, 180), site / "apple-touch-icon.png", opaque=True)
save(render(mark, 512), site / "icon-512.png")
save(render(social, 1280), site / "og.png", opaque=True)
(site / "favicon.svg").write_text(mark.read_text(encoding="utf-8"), encoding="utf-8")
