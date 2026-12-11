"""Builds the LanCam website (GitHub Pages serves docs/) in English and Spanish from one template.

    py site/build.py

Edit the copy here, never the generated HTML.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs"
BASE = "https://nikoxx99.github.io/lancam/"
REPO = "https://github.com/Nikoxx99/lancam"

APP_VERSION = "0.3.0"
PLUGIN_VERSION = "0.2.0"
TAG = f"obs-v{PLUGIN_VERSION}"
RELEASE = f"{REPO}/releases/tag/{TAG}"
DOWNLOAD = f"{REPO}/releases/download/{TAG}/lancam-obs-windows-x64"
INSTALLER = f"{DOWNLOAD}.exe"
ZIP = f"{DOWNLOAD}.zip"
LICENSE = f"{REPO}/blob/main/LICENSE"
DOWNLOAD_ICON = (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>'
)

COPY = {
    "en": {
        "lang": "en",
        "path": "",
        "title": "iPhone webcam for OBS Studio on Windows | LanCam",
        "description": (
            "Use your iPhone as a webcam and microphone in OBS Studio over Wi-Fi. Download the Windows x64 plugin "
            "and set up video calls with OBS Virtual Camera."
        ),
        "og_locale": "en_US",
        "image_alt": "LanCam for iPhone, Windows and OBS Studio",
        "skip": "Skip to content",
        "nav_how": "How it works",
        "nav_setup": "Set up",
        "nav_faq": "Troubleshooting",
        "nav_lang": "Español",
        "h1": "Use your iPhone as a webcam for Windows",
        "lede": (
            "The LanCam iPhone app sends video and audio to OBS Studio over Wi-Fi. "
            "Stream in 1080p at up to 60 fps on supported cameras."
        ),
        "cta_primary": "Download OBS plugin",
        "cta_secondary": "Setup guide",
        "download_note": "Windows x64 · OBS Studio 32+ · Unsigned EXE",
        "release": "Release notes and SHA-256",
        "build_anchor": "#build-the-iphone-app",
        "guide": "iPhone build guide",
        "live": "Live",
        "you": "You",
        "lens_h": "Frame the room or fill the screen",
        "lens_p": (
            "Switch to the ultra wide lens for a group shot or move in with the telephoto lens. "
            "LanCam shows the cameras available on your iPhone."
        ),
        "lens_chips": ["Main", "Ultra wide", "Telephoto"],
        "camera": "Camera",
        "connected": "Connected to your PC",
        "pause": "Pause",
        "mic_h": "Bring your voice into the mix",
        "mic_p": (
            "Choose the iPhone mic or a connected headset. The audio appears in the OBS mixer "
            "alongside your other sources, ready for recording or streaming."
        ),
        "mic_chips": ["Bottom", "Front", "AirPods"],
        "microphone": "Microphone",
        "lat_h": "Keep up with the action",
        "lat_p": (
            "The iPhone encodes video in hardware. When Wi-Fi slows down, LanCam drops late frames "
            "and lowers the bitrate to keep the live view close to real time."
        ),
        "stats": [
            ("H.264", "Hardware encoding"),
            ("16:9", "Landscape video"),
            ("48 kHz", "Mono PCM audio"),
        ],
        "apps_h": "Take your OBS scene into a call",
        "apps_p": (
            "Click Start Virtual Camera in OBS, then choose OBS Virtual Camera in your meeting app. "
            "It carries video only. Keep your PC microphone or route the iPhone audio separately."
        ),
        "mic_link": "Use the iPhone mic in calls",
        "setup_h": "Set up LanCam in OBS Studio",
        "steps": [
            (
                "Install the plugin",
                (
                    f"Close OBS Studio 32+ on Windows x64. Check the unsigned LanCam {PLUGIN_VERSION} installer "
                    "against the release SHA-256, then run it. For the ZIP, extract the files and run install.ps1."
                ),
            ),
            (
                "Prepare your iPhone",
                (
                    f"On iOS 17 or later, install LanCam {APP_VERSION} through TestFlight with an invitation or "
                    "build it from source. Allow camera, microphone and local network access. "
                    "English is the default. Tap the connection status to switch to Spanish."
                ),
            ),
            (
                "Add the source",
                (
                    "Keep LanCam open on the same trusted network as your PC. The stream is unencrypted. Reopen OBS and choose Sources → + → "
                    "iPhone (LanCam). Select your phone and check the preview and the audio meter."
                ),
            ),
        ],
        "faq_h": "Connection and audio troubleshooting",
        "faq": [
            (
                "discovery",
                "OBS can’t find my iPhone",
                (
                    "In the source properties, click Search for iPhones. If Bonjour discovery fails, tap the status "
                    "in LanCam and enter the address under iPhone IP in OBS. Use TCP port 8547. "
                    "Guest Wi-Fi may block connections between devices even with a manual IP."
                ),
            ),
            (
                "audio",
                "I see video but hear no audio in OBS",
                (
                    "Enable Use the iPhone microphone in the source properties, check the microphone permission "
                    "on the iPhone and unmute the source in the OBS mixer. Speak and watch the meter before recording."
                ),
            ),
            (
                "calls",
                "I want to use my iPhone mic in a call",
                (
                    "With VB-CABLE installed, open Settings → Audio in OBS and set Monitoring Device to CABLE Input. "
                    "In Advanced Audio Properties, set LanCam to Monitoring Enabled (Monitor and Output in older versions). "
                    "Choose CABLE Output as the microphone in Zoom, Google Meet, Teams or Discord."
                ),
            ),
            (
                "quality",
                "Video stutters or 60 fps is unavailable",
                (
                    "Try 1080p at 30 fps for calls or 720p at 30 fps to reduce network use. "
                    "1080p at 60 fps depends on the lens. For a steadier connection, connect the PC by Ethernet "
                    "and use 5 GHz Wi-Fi on the iPhone."
                ),
            ),
            (
                "install",
                "The source is missing after installation",
                (
                    "Close OBS completely, check that you have OBS Studio 32 or later for Windows x64 and run "
                    "the installer again. In PowerShell, run Get-FileHash .\\lancam-obs-windows-x64.exe in the "
                    "download folder before installing. Compare the hash with the one on GitHub."
                ),
            ),
        ],
        "footer_made": "Free and open source under the MIT license.",
        "footer_protocol": "Protocol",
        "footer_nav": "Resources",
    },
    "es": {
        "lang": "es",
        "path": "es/",
        "title": "Tu iPhone como webcam en OBS Studio para Windows | LanCam",
        "description": (
            "Usa tu iPhone como cámara web y micrófono en OBS Studio por Wi-Fi. Descarga el plugin para "
            "Windows x64 y configura la cámara virtual de OBS para tus llamadas."
        ),
        "og_locale": "es_CO",
        "image_alt": "LanCam para iPhone, Windows y OBS Studio",
        "skip": "Saltar al contenido",
        "nav_how": "Cómo funciona",
        "nav_setup": "Instalación",
        "nav_faq": "Ayuda",
        "nav_lang": "English",
        "h1": "Usa tu iPhone como webcam en Windows",
        "lede": (
            "La app LanCam para iPhone envía video y audio a OBS Studio por Wi-Fi. "
            "Transmite hasta en 1080p a 60 fps con cámaras compatibles."
        ),
        "cta_primary": "Descargar plugin OBS",
        "cta_secondary": "Cómo instalarlo",
        "download_note": "Windows x64 · OBS Studio 32+ · EXE sin firma",
        "release": "Notas de la versión y SHA-256",
        "build_anchor": "#compila-la-app-para-iphone",
        "guide": "Guía para compilar la app",
        "live": "En vivo",
        "you": "Tú",
        "lens_h": "Del plano general al primer plano",
        "lens_p": (
            "Usa el ultra gran angular para que todos salgan en la toma o acércate con el teleobjetivo. "
            "LanCam te muestra las cámaras disponibles en tu iPhone."
        ),
        "lens_chips": ["Principal", "Ultra gran angular", "Teleobjetivo"],
        "camera": "Cámara",
        "connected": "Conectado al PC",
        "pause": "Pausar",
        "mic_h": "Tu voz en la mezcla de OBS",
        "mic_p": (
            "Elige el micrófono del iPhone o el de tus audífonos. El audio aparece junto a tus otras fuentes "
            "en el mezclador de OBS, listo para grabar o transmitir."
        ),
        "mic_chips": ["Inferior", "Frontal", "AirPods"],
        "microphone": "Micrófono",
        "lat_h": "Sigue el ritmo de la escena",
        "lat_p": (
            "El iPhone codifica el video por hardware. Si el Wi-Fi se congestiona, LanCam descarta cuadros "
            "atrasados y reduce la tasa de video para que la imagen se mantenga al día."
        ),
        "stats": [
            ("H.264", "Codificación por hardware"),
            ("16:9", "Video horizontal"),
            ("48 kHz", "Audio PCM mono"),
        ],
        "apps_h": "Lleva tu escena de OBS a la llamada",
        "apps_p": (
            "Pulsa Iniciar cámara virtual en OBS y elige OBS Virtual Camera en tu aplicación de llamadas. "
            "La cámara virtual solo envía video. Puedes usar el micrófono del PC o enviar el audio del iPhone por separado."
        ),
        "mic_link": "Usar el micrófono del iPhone en llamadas",
        "setup_h": "Configura LanCam en OBS Studio",
        "steps": [
            (
                "Instala el plugin",
                (
                    f"Cierra OBS Studio 32 o superior en Windows x64. El instalador de LanCam {PLUGIN_VERSION} viene "
                    "sin firma. Verifica su SHA-256 en GitHub y ejecútalo. Si usas el ZIP, descomprímelo y ejecuta install.ps1."
                ),
            ),
            (
                "Prepara tu iPhone",
                (
                    f"En iOS 17 o superior, instala LanCam {APP_VERSION} con una invitación de TestFlight o compila "
                    "la app. Permite el acceso a la cámara, al micrófono y a la red local. "
                    "La app abre en inglés. Toca el estado de conexión para cambiar a español."
                ),
            ),
            (
                "Agrega la fuente",
                (
                    "Usa la misma red de confianza en ambos equipos. La transmisión va sin cifrar. Deja LanCam abierta. Abre OBS y elige Fuentes → + → iPhone (LanCam). "
                    "Selecciona tu iPhone y revisa la vista previa y el medidor de audio."
                ),
            ),
        ],
        "faq_h": "Problemas de conexión y audio",
        "faq": [
            (
                "discovery",
                "OBS no encuentra mi iPhone",
                (
                    "Pulsa Buscar iPhones en las propiedades de la fuente. Si falla la detección por Bonjour, "
                    "toca el estado en LanCam y escribe la dirección en IP del iPhone en OBS. Usa el puerto TCP 8547. "
                    "Una red de invitados puede bloquear la conexión entre dispositivos incluso si escribes la IP."
                ),
            ),
            (
                "audio",
                "Veo video en OBS pero no escucho el audio",
                (
                    "Activa Usar el micrófono del iPhone en las propiedades de la fuente. Revisa el permiso del "
                    "micrófono en el iPhone y activa el sonido de la fuente en el mezclador de OBS. "
                    "Habla y revisa el medidor antes de grabar."
                ),
            ),
            (
                "calls",
                "Necesito el micrófono del iPhone en la llamada",
                (
                    "Con VB-CABLE instalado, abre Ajustes → Audio en OBS y elige CABLE Input como dispositivo de "
                    "monitorización de audio. En Propiedades de audio avanzadas, elige Monitorización activada "
                    "para LanCam. En versiones anteriores, usa la opción que combina monitorización y salida. "
                    "En Zoom, Google Meet, Teams o Discord, selecciona CABLE Output como micrófono."
                ),
            ),
            (
                "quality",
                "El video se corta o no aparecen los 60 fps",
                (
                    "Prueba 1080p a 30 fps para llamadas o 720p a 30 fps para consumir menos datos. "
                    "Los 1080p a 60 fps dependen de la lente. Para mejorar la conexión, conecta el PC por cable "
                    "Ethernet y usa Wi-Fi de 5 GHz en el iPhone."
                ),
            ),
            (
                "install",
                "La fuente no aparece después de instalar el plugin",
                (
                    "Cierra OBS por completo, revisa que tengas OBS Studio 32 o superior para Windows x64 y vuelve "
                    "a instalar el plugin. Antes de instalarlo, abre PowerShell en la carpeta de descargas, ejecuta "
                    "Get-FileHash .\\lancam-obs-windows-x64.exe y compara el resultado con el SHA-256 de GitHub."
                ),
            ),
        ],
        "footer_made": "Gratis y de código abierto con licencia MIT.",
        "footer_protocol": "Protocolo",
        "footer_nav": "Recursos",
    },
}

CSS_VERSION = hashlib.sha256((OUT / "site.css").read_bytes()).hexdigest()[:10]

STEPS = ("plugin", "ios", "connect")
APPS = ["Zoom", "Google Meet", "Microsoft Teams", "Discord", "OBS Studio", "Slack"]


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def json_ld(c: dict) -> str:
    url = BASE + c["path"]
    software = {
        "@type": "SoftwareApplication",
        "applicationCategory": "MultimediaApplication",
        "license": LICENSE,
        "isAccessibleForFree": True,
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
    }
    graph = [
        {
            "@type": "WebPage",
            "@id": url,
            "name": c["title"],
            "url": url,
            "description": c["description"],
            "inLanguage": c["lang"],
            "image": BASE + "og.png",
            "about": [{"@id": BASE + "#ios"}, {"@id": BASE + "#plugin"}],
            "hasPart": {"@id": url + "#setup"},
        },
        {
            **software,
            "@id": BASE + "#ios",
            "name": "LanCam",
            "operatingSystem": "iOS 17+",
            "softwareVersion": APP_VERSION,
            "inLanguage": ["en", "es"],
            "image": BASE + "icon-512.png",
            "url": BASE + "#ios",
        },
        {
            **software,
            "@id": BASE + "#plugin",
            "name": "LanCam for OBS Studio",
            "operatingSystem": "Windows x64",
            "softwareRequirements": "OBS Studio 32+",
            "softwareVersion": PLUGIN_VERSION,
            "downloadUrl": [INSTALLER, ZIP],
            "releaseNotes": RELEASE,
            "url": RELEASE,
        },
        {
            "@type": "SoftwareSourceCode",
            "name": "LanCam",
            "codeRepository": REPO,
            "programmingLanguage": ["Swift", "TypeScript", "C", "Python"],
            "license": LICENSE,
            "targetProduct": [{"@id": BASE + "#ios"}, {"@id": BASE + "#plugin"}],
        },
        {
            "@type": "HowTo",
            "@id": url + "#setup",
            "name": c["setup_h"],
            "inLanguage": c["lang"],
            "step": [
                {
                    "@type": "HowToStep",
                    "name": title,
                    "text": body,
                    "url": url + "#" + anchor,
                }
                for anchor, (title, body) in zip(STEPS, c["steps"], strict=True)
            ],
        },
    ]
    return json.dumps(
        {"@context": "https://schema.org", "@graph": graph},
        ensure_ascii=False,
        indent=1,
    )


def page(c: dict) -> str:
    url = BASE + c["path"]
    up = "../" if c["path"] else ""
    other = COPY["es" if c["lang"] == "en" else "en"]
    alternate = up + other["path"]
    suffix = ".es" if c["lang"] == "es" else ""
    readme = f"{REPO}/blob/main/README{suffix}.md"
    guide = readme + c["build_anchor"]

    def chips(items: list[str]) -> str:
        return "".join(f'<span class="chip">{esc(x)}</span>' for x in items)

    stats = "".join(
        f'<div class="stat"><strong>{esc(a)}</strong><span>{esc(b)}</span></div>'
        for a, b in c["stats"]
    )
    nodes = "".join(
        f'<div class="node"><b>{i + 1}</b>{n}</div>'
        for i, n in enumerate(["iPhone", "H.264", "Wi-Fi", "OBS", "PC"])
    )
    links = {
        "plugin": f'<a href="{INSTALLER}">EXE</a> · <a href="{ZIP}">ZIP</a> · <a href="{RELEASE}">SHA-256</a>',
        "ios": f'<a href="{guide}">{esc(c["guide"])}</a>',
        "connect": f'<a href="#discovery">{esc(c["faq"][0][1])}</a>',
    }
    steps = "".join(
        f'<li class="step" id="{anchor}"><h3>{esc(t)}</h3><p>{esc(d)}</p><div>{links[anchor]}</div></li>'
        for anchor, (t, d) in zip(STEPS, c["steps"], strict=True)
    )
    faq = "".join(
        f'<details><summary>{esc(q)}</summary><p id="{anchor}">{esc(a)}</p></details>'
        for anchor, q, a in c["faq"]
    )
    apps = "".join(f"<span>{esc(a)}</span>" for a in APPS)
    scene = (
        '<div class="plant"></div><div class="lamp"></div><div class="person"></div>'
    )

    return f"""<!doctype html>
<html lang="{c["lang"]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(c["title"])}</title>
<meta name="description" content="{esc(c["description"])}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="{BASE}">
<link rel="alternate" hreflang="es" href="{BASE}es/">
<link rel="alternate" hreflang="x-default" href="{BASE}">
<meta name="theme-color" content="#0b0b0c">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="LanCam">
<meta property="og:title" content="{esc(c["title"])}">
<meta property="og:description" content="{esc(c["description"])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}og.png">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta property="og:image:alt" content="{esc(c["image_alt"])}">
<meta property="og:locale" content="{c["og_locale"]}">
<meta property="og:locale:alternate" content="{other["og_locale"]}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(c["title"])}">
<meta name="twitter:description" content="{esc(c["description"])}">
<meta name="twitter:image" content="{BASE}og.png">
<meta name="twitter:image:alt" content="{esc(c["image_alt"])}">
<link rel="help" href="{readme}">
<link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
<link rel="icon" href="{up}favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="{up}apple-touch-icon.png">
<link rel="stylesheet" href="{up}site.css?v={CSS_VERSION}">
<script type="application/ld+json">
{json_ld(c)}
</script>
</head>
<body id="top">
<a href="#content" class="skip">{esc(c["skip"])}</a>
<header class="nav">
  <div class="wrap">
    <a class="brand" href="#top"><img src="{up}favicon.svg" alt="" width="28" height="28">LanCam</a>
    <nav class="nav-links">
      <a class="hide-sm" href="#how">{esc(c["nav_how"])}</a>
      <a class="hide-sm" href="#setup">{esc(c["nav_setup"])}</a>
      <a class="hide-sm" href="#faq">{esc(c["nav_faq"])}</a>
      <a href="{alternate}" hreflang="{other["lang"]}" lang="{other["lang"]}">{esc(c["nav_lang"])}</a>
      <a class="gh" href="{REPO}" aria-label="GitHub">GitHub</a>
    </nav>
  </div>
</header>

<main id="content">
  <section class="hero">
    <div class="wrap">
      <h1>{esc(c["h1"])}</h1>
      <p class="lede">{esc(c["lede"])}</p>
      <div class="actions">
        <a class="btn btn-primary" href="{INSTALLER}" aria-describedby="download-info">{DOWNLOAD_ICON}{esc(c["cta_primary"])}</a>
        <a class="btn btn-secondary" href="#setup">{esc(c["cta_secondary"])}</a>
      </div>
      <p class="download" id="download-info">{esc(c["download_note"])}<br>
        <a href="{RELEASE}">v{PLUGIN_VERSION} · {esc(c["release"])}</a> · <a href="{ZIP}">ZIP</a>
      </p>
      <div class="stage" aria-hidden="true">
        <div class="phone landscape"><div class="screen scene"><span class="pill"><i></i>{esc(c["live"])}</span>{scene}</div></div>
        <div class="link" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div class="monitor">
          <div class="panel"><div class="screen scene">{scene}<span class="call-name">{esc(c["you"])}</span><span class="call-self"></span></div></div>
          <div class="neck"></div><div class="base"></div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter" id="how">
    <div class="wrap">
      <div class="copy"><h2>{esc(c["lens_h"])}</h2><p>{esc(c["lens_p"])}</p></div>
      <div class="figure">
        <div class="phone portrait" aria-hidden="true">
          <div class="app-preview scene"><div class="zoom">{scene}</div><span class="pill"><i></i>{esc(c["live"])}</span></div>
          <div class="ui-label">{esc(c["connected"])}</div>
          <div class="ui-address">192.168.1.20</div>
          <div class="ui-label">{esc(c["camera"])}</div>
          <div class="chips cycle">{chips(c["lens_chips"])}</div>
          <div class="ui-button">{esc(c["pause"])}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter flip">
    <div class="wrap">
      <div class="copy"><h2>{esc(c["mic_h"])}</h2><p>{esc(c["mic_p"])}</p></div>
      <div class="figure">
        <div class="pipeline" aria-hidden="true">
          <div class="ui-label">{esc(c["microphone"])}</div>
          <div class="chips cycle" style="margin-top:10px">{chips(c["mic_chips"])}</div>
          <div class="meter">{"<span></span>" * 24}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter">
    <div class="wrap">
      <div class="copy"><h2>{esc(c["lat_h"])}</h2><p>{esc(c["lat_p"])}</p></div>
      <div class="figure">
        <div class="pipeline">
          <div class="track" aria-hidden="true">{nodes}<span class="frame-dot"></span></div>
          <div class="stats">{stats}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter flip" id="virtual-camera">
    <div class="wrap">
      <div class="copy">
        <h2>{esc(c["apps_h"])}</h2>
        <p>{esc(c["apps_p"])}</p>
        <a href="#calls">{esc(c["mic_link"])}</a>
      </div>
      <div class="figure"><div class="apps">{apps}</div></div>
    </div>
  </section>

  <section class="section" id="setup">
    <div class="wrap">
      <h2>{esc(c["setup_h"])}</h2>
      <ol class="steps">{steps}</ol>
    </div>
  </section>

  <section class="section" id="faq">
    <div class="wrap">
      <h2>{esc(c["faq_h"])}</h2>
      <div class="faq">{faq}</div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <span>LanCam · {esc(c["footer_made"])}</span>
    <nav aria-label="{esc(c["footer_nav"])}">
      <a href="{readme}">GitHub</a>
      <a href="{REPO}/blob/main/docs/protocol{suffix}.md">{esc(c["footer_protocol"])}</a>
      <a href="{up}llms.txt">llms.txt</a>
      <a href="{alternate}" hreflang="{other["lang"]}" lang="{other["lang"]}">{esc(c["nav_lang"])}</a>
    </nav>
  </div>
</footer>
</body>
</html>
"""


def guide_text(c: dict) -> str:
    """Give each answer a stable link back to the same visible text on the site."""
    url = BASE + c["path"]
    sections = [(c["setup_h"], "setup", c["lede"])]
    sections.extend(
        (title, anchor, body)
        for anchor, (title, body) in zip(STEPS, c["steps"], strict=True)
    )
    sections.append((c["apps_h"], "virtual-camera", c["apps_p"]))
    sections.extend((title, anchor, body) for anchor, title, body in c["faq"])
    return "\n\n".join(
        f"## [{title}]({url}#{anchor})\n\n{body}" for title, anchor, body in sections
    )


def protocol_text(c: dict) -> str:
    """Resolve the protocol's relative Markdown links for readers of llms-full.txt."""
    filename = "protocol.es.md" if c["lang"] == "es" else "protocol.md"
    source = f"{REPO}/blob/main/docs/{filename}"
    body = (OUT / filename).read_text(encoding="utf-8").rstrip()
    return re.sub(r"\]\(([^)\s]+)\)", lambda m: f"]({urljoin(source, m[1])})", body)


def main() -> None:
    for c in COPY.values():
        target = OUT / c["path"] / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(page(c), encoding="utf-8", newline="\n")
        print(target.relative_to(ROOT))

    urls = "".join(
        f"""  <url>
    <loc>{BASE}{c["path"]}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="{BASE}"/>
    <xhtml:link rel="alternate" hreflang="es" href="{BASE}es/"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="{BASE}"/>
  </url>
"""
        for c in COPY.values()
    )
    (OUT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        f"{urls}</urlset>\n",
        encoding="utf-8",
        newline="\n",
    )
    (OUT / "llms-full.txt").write_text(
        (OUT / "llms.txt").read_text(encoding="utf-8")
        + "\n"
        + "\n\n---\n\n".join(
            guide_text(c) + "\n\n" + protocol_text(c) for c in COPY.values()
        )
        + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print("docs/sitemap.xml, docs/llms-full.txt")


if __name__ == "__main__":
    main()
