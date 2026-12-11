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

# Keep standalone SVGs portable. The icon and custom lettering are the two masters.
def contents(path: Path) -> str:
    return path.read_text(encoding="utf-8").split("</title>", 1)[1].split("</svg>")[0]


def compose(path: Path, w: int, h: int, body: str) -> None:
    path.write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">\n'
        f"  <title>LanCam</title>\n{body}\n</svg>\n",
        encoding="utf-8",
    )


tile = contents(icon).replace('<rect width="1024"', '<rect rx="232" width="1024"')
letters = contents(BRAND / "wordmark.svg")
compose(mark, 1024, 1024, tile)
for path, ink in [(logo, "#09131B"), (BRAND / "lancam-logo-dark.svg", "#F5FCFF")]:
    compose(path, 980, 280, f"""
  <g transform="translate(20 20) scale(.234375)">{tile}</g>
  <g transform="translate(300 77) scale(1.14)" color="{ink}">{letters}</g>""")

compose(social, 1280, 640, f"""
  <rect width="1280" height="640" fill="#09131B"/>
  <g transform="translate(800 112) scale(.40625)">{tile}</g>
  <g transform="translate(86 184)" color="#F5FCFF">{letters}</g>
  <g font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="42">
    <text x="88" y="388" fill="#F5FCFF">Your iPhone as a webcam and mic</text>
    <text x="88" y="452" fill="#55EBD0">Windows · OBS Studio · 1080p60</text>
  </g>""")

(BRAND / "png").mkdir(exist_ok=True)
render(mark, 256).save(BRAND / "png/lancam.ico", sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])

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
