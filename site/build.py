"""Builds the LanCam website (GitHub Pages serves docs/) in English and Spanish from one template.

    py site/build.py

Edit the copy here, never the generated HTML.
"""

from __future__ import annotations

import hashlib
import html
import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs"
BASE = "https://nikoxx99.github.io/lancam/"
REPO = "https://github.com/Nikoxx99/lancam"

INSTALLER = f"{REPO}/releases/latest/download/lancam-obs-windows-x64.exe"

GITHUB_ICON = (
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 '
    "2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13"
    "-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64"
    "-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 "
    "1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 "
    '1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>'
)

COPY = {
    "en": {
        "lang": "en",
        "path": "",
        "title": "LanCam: use your iPhone as a 1080p60 webcam for Windows over Wi-Fi",
        "description": (
            "Turn your iPhone into a low-latency 1080p 60 fps webcam and microphone for your Windows PC over "
            "local Wi-Fi. Pick any lens and any mic. Free and open source."
        ),
        "og_locale": "en_US",
        "nav_how": "How it works",
        "nav_setup": "Set up",
        "nav_faq": "FAQ",
        "nav_lang": "Español",
        "h1": "Your iPhone is the best webcam you already own.",
        "lede": (
            "LanCam streams its camera and microphone to your Windows PC over Wi-Fi in 1080p at 60 fps, "
            "with almost no delay. Free and open source."
        ),
        "cta_primary": "Get it on GitHub",
        "cta_secondary": "How it works",
        "live": "Live",
        "you": "You",
        "lens_h": "Every lens, one tap.",
        "lens_p": (
            "Ultra wide to show the whole room, telephoto for a tight shot, the front camera to see yourself "
            "while you talk. Switch in the middle of a call without dropping it."
        ),
        "lens_chips": ["Main", "Ultra wide", "Telephoto"],
        "camera": "Camera",
        "connected": "Connected to your PC",
        "stream_caption": "60 fps · 15.8 Mbps",
        "pause": "Pause",
        "mic_h": "The right mic for the moment.",
        "mic_p": (
            "The iPhone's bottom, front or back mic, your AirPods or a wired headset. Your voice reaches the PC "
            "uncompressed, so it sounds like you, not like a call."
        ),
        "mic_chips": ["Bottom", "Front", "AirPods"],
        "microphone": "Microphone",
        "lat_h": "Obsessed with latency.",
        "lat_p": (
            "Frames go from the sensor to the hardware encoder without a single copy. When the Wi-Fi chokes, "
            "LanCam drops frames instead of falling behind, so the call always shows the present."
        ),
        "nodes": ["Sensor", "Encoder", "Wi-Fi", "Decoder", "Webcam"],
        "stats": [
            ("1080p60", "H.264 hardware encoding"),
            ("~5 ms", "on the PC, packet to webcam"),
            ("0 ms", "audio codec delay: raw 48 kHz PCM"),
        ],
        "apps_h": "Works wherever a webcam does.",
        "apps_p": (
            "LanCam is a source in OBS, and OBS's virtual camera takes it to Zoom, Google Meet, Teams and Discord "
            "like any other webcam."
        ),
        "setup_h": "Set up in three steps",
        "steps": [
            (
                "Prepare the PC",
                "Close OBS Studio 32 or later, open the installer and confirm. Open OBS again to add your iPhone.",
                None,
            ),
            (
                "Install the iPhone app",
                "Built in the cloud with Expo EAS, so you don't need a Mac. Requires iOS 17 or later.",
                "cd app\npnpm install\npnpm dlx eas-cli build -p ios --profile preview",
            ),
            (
                "Connect",
                "Open LanCam on the iPhone and add the iPhone (LanCam) source in OBS. It finds the phone on your Wi-Fi by itself.",
                "OBS > Sources > + > iPhone (LanCam)\nOBS > Start Virtual Camera",
            ),
        ],
        "faq_h": "Questions",
        "faq": [
            (
                "What is LanCam?",
                "LanCam is a free, open-source app that turns an iPhone into a wireless webcam and microphone for "
                "Windows. The iPhone app captures and encodes the video in hardware and sends it over your local "
                "Wi-Fi; a plugin for OBS Studio receives it, and OBS's virtual camera makes it a webcam that any app "
                "can use.",
            ),
            (
                "Is LanCam free?",
                "Yes. It is open source under the MIT license, with no ads, watermarks or resolution limits.",
            ),
            (
                "Do I need a Mac to install it?",
                "No. The iPhone app is built in the cloud with Expo EAS from Windows. Installing it on your own "
                "iPhone requires an Apple Developer account.",
            ),
            (
                "Is it on the App Store?",
                "Not yet. LanCam is in early development; for now you build and install the app yourself.",
            ),
            (
                "Which resolutions and frame rates does it support?",
                "720p at 30 fps, 1080p at 30 fps and 1080p at 60 fps, depending on the camera you pick.",
            ),
            (
                "How is it different from DroidCam, EpocCam or Camo?",
                "LanCam is open source, built only for the local network and tuned for latency: hardware H.264 "
                "without B-frames, uncompressed audio, and a sender that drops frames instead of building up delay. "
                "You can also pick any of the iPhone's lenses and microphones.",
            ),
            (
                "Is this like Apple's Continuity Camera?",
                "Similar idea, different platform. Continuity Camera works with Macs; LanCam brings the iPhone-as-webcam "
                "experience to Windows PCs.",
            ),
            (
                "Does it work over USB?",
                "Not yet. Today it works over Wi-Fi, with the iPhone and the PC on the same network. A wired PC and "
                "5 GHz or 6 GHz Wi-Fi give the best results.",
            ),
            (
                "Which apps can use it?",
                "Any Windows app that lets you choose a webcam: Zoom, Google Meet, Microsoft Teams, Discord, OBS "
                "Studio, Slack and browsers.",
            ),
        ],
        "footer_made": "Open source under the MIT license.",
        "footer_protocol": "Protocol",
        "footer_llms": "llms.txt",
    },
    "es": {
        "lang": "es",
        "path": "es/",
        "title": "LanCam: usa tu iPhone como webcam 1080p60 para Windows por Wi-Fi",
        "description": (
            "Convierte tu iPhone en una webcam y un micrófono de baja latencia para tu PC con Windows, en 1080p "
            "a 60 fps por tu Wi-Fi. Elige cualquier lente y cualquier micrófono. Gratis y de código abierto."
        ),
        "og_locale": "es_CO",
        "nav_how": "Cómo funciona",
        "nav_setup": "Instalación",
        "nav_faq": "Preguntas",
        "nav_lang": "English",
        "h1": "Tu iPhone es la mejor webcam que ya tienes.",
        "lede": (
            "LanCam transmite su cámara y su micrófono a tu PC con Windows por Wi-Fi, en 1080p a 60 fps y casi "
            "sin retraso. Gratis y de código abierto."
        ),
        "cta_primary": "Descárgalo en GitHub",
        "cta_secondary": "Cómo funciona",
        "live": "En vivo",
        "you": "Tú",
        "lens_h": "Todas las lentes, a un toque.",
        "lens_p": (
            "Ultra gran angular para mostrar todo el cuarto, teleobjetivo para un plano cerrado y la frontal para "
            "verte mientras hablas. Cambia en plena llamada sin cortarla."
        ),
        "lens_chips": ["Principal", "Ultra gran angular", "Teleobjetivo"],
        "camera": "Cámara",
        "connected": "Conectado al PC",
        "stream_caption": "60 fps · 15,8 Mbps",
        "pause": "Pausar",
        "mic_h": "El micrófono justo para cada momento.",
        "mic_p": (
            "El micrófono inferior, frontal o trasero del iPhone, tus AirPods o unos audífonos con cable. Tu voz "
            "llega al PC sin comprimir: suena a ti, no a llamada."
        ),
        "mic_chips": ["Inferior", "Frontal", "AirPods"],
        "microphone": "Micrófono",
        "lat_h": "Obsesionados con la latencia.",
        "lat_p": (
            "Cada cuadro va del sensor al codificador por hardware sin una sola copia. Si el Wi-Fi se congestiona, "
            "LanCam descarta cuadros en vez de atrasarse, así la llamada siempre muestra el presente."
        ),
        "nodes": ["Sensor", "Codificador", "Wi-Fi", "Decodificador", "Webcam"],
        "stats": [
            ("1080p60", "codificación H.264 por hardware"),
            ("~5 ms", "en el PC, del paquete a la webcam"),
            ("0 ms", "de retraso por códec de audio: PCM a 48 kHz"),
        ],
        "apps_h": "Funciona donde funcione una webcam.",
        "apps_p": (
            "LanCam es una fuente de OBS, y la cámara virtual de OBS la lleva a Zoom, Google Meet, Teams y Discord "
            "como cualquier webcam."
        ),
        "setup_h": "Instálalo en tres pasos",
        "steps": [
            (
                "Prepara el PC",
                "Cierra OBS Studio 32 o posterior, abre el instalador y confirma. Vuelve a abrir OBS para agregar el iPhone.",
                None,
            ),
            (
                "Instala la app del iPhone",
                "Se compila en la nube con Expo EAS, así que no necesitas Mac. Requiere iOS 17 o superior.",
                "cd app\npnpm install\npnpm dlx eas-cli build -p ios --profile preview",
            ),
            (
                "Conéctalos",
                "Abre LanCam en el iPhone y agrega la fuente iPhone (LanCam) en OBS. Encuentra el teléfono en tu Wi-Fi por su cuenta.",
                "OBS > Fuentes > + > iPhone (LanCam)\nOBS > Iniciar cámara virtual",
            ),
        ],
        "faq_h": "Preguntas",
        "faq": [
            (
                "¿Qué es LanCam?",
                "LanCam es una app gratis y de código abierto que convierte el iPhone en una webcam y un micrófono "
                "inalámbricos para Windows. La app del iPhone captura y codifica el video por hardware y lo envía por "
                "tu Wi-Fi; un plugin de OBS Studio lo recibe y la cámara virtual de OBS lo vuelve una webcam que "
                "cualquier app puede usar.",
            ),
            (
                "¿LanCam es gratis?",
                "Sí. Es de código abierto con licencia MIT, sin anuncios, marcas de agua ni límites de resolución.",
            ),
            (
                "¿Necesito un Mac para instalarlo?",
                "No. La app del iPhone se compila en la nube con Expo EAS desde Windows. Para instalarla en tu iPhone "
                "necesitas una cuenta de Apple Developer.",
            ),
            (
                "¿Está en la App Store?",
                "Todavía no. LanCam está en desarrollo; por ahora tú mismo compilas e instalas la app.",
            ),
            (
                "¿Qué resoluciones y fps soporta?",
                "720p a 30 fps, 1080p a 30 fps y 1080p a 60 fps, según la cámara que elijas.",
            ),
            (
                "¿En qué se diferencia de DroidCam, EpocCam o Camo?",
                "LanCam es de código abierto, está hecho solo para la red local y está afinado para la latencia: "
                "H.264 por hardware sin B-frames, audio sin comprimir y un emisor que descarta cuadros en vez de "
                "acumular retraso. Además puedes elegir cualquier lente y micrófono del iPhone.",
            ),
            (
                "¿Es como la Cámara de Continuidad de Apple?",
                "Es la misma idea en otra plataforma. La Cámara de Continuidad funciona con Mac; LanCam lleva la "
                "experiencia de usar el iPhone como webcam a los PC con Windows.",
            ),
            (
                "¿Funciona por USB?",
                "Todavía no. Hoy funciona por Wi-Fi, con el iPhone y el PC en la misma red. El PC por cable y el Wi-Fi "
                "de 5 GHz o 6 GHz dan el mejor resultado.",
            ),
            (
                "¿Qué apps lo pueden usar?",
                "Cualquier app de Windows que te deje elegir la webcam: Zoom, Google Meet, Microsoft Teams, Discord, "
                "OBS Studio, Slack y los navegadores.",
            ),
        ],
        "footer_made": "Código abierto con licencia MIT.",
        "footer_protocol": "Protocolo",
        "footer_llms": "llms.txt",
    },
}

CSS_VERSION = hashlib.sha256((OUT / "site.css").read_bytes()).hexdigest()[:10]

APPS = ["Zoom", "Google Meet", "Microsoft Teams", "Discord", "OBS Studio", "Slack"]


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def json_ld(c: dict) -> str:
    url = BASE + c["path"]
    graph = [
        {
            "@type": "SoftwareApplication",
            "name": "LanCam",
            "url": url,
            "description": c["description"],
            "applicationCategory": "MultimediaApplication",
            "applicationSubCategory": "Webcam",
            "operatingSystem": "iOS 17+, Windows 10, Windows 11",
            "inLanguage": c["lang"],
            "image": BASE + "og.png",
            "license": "https://opensource.org/licenses/MIT",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
            "featureList": [
                "1080p 60 fps video",
                "Hardware H.264 encoding with low-latency rate control",
                "Camera lens selector",
                "Microphone selector",
                "Uncompressed 48 kHz audio",
                "Automatic discovery with Bonjour",
                "Windows virtual camera",
            ],
            "author": {"@type": "Person", "name": "Nicolas Echeverry", "url": "https://github.com/Nikoxx99"},
        },
        {
            "@type": "SoftwareSourceCode",
            "name": "LanCam",
            "codeRepository": REPO,
            "programmingLanguage": ["Swift", "TypeScript", "C", "Python"],
            "license": "https://opensource.org/licenses/MIT",
        },
        {
            "@type": "FAQPage",
            "mainEntity": [
                {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                for q, a in c["faq"]
            ],
        },
    ]
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, indent=1)


def page(c: dict) -> str:
    url = BASE + c["path"]
    up = "../" if c["path"] else ""
    other = COPY["es" if c["lang"] == "en" else "en"]
    chips = lambda items: "".join(f'<span class="chip">{esc(x)}</span>' for x in items)  # noqa: E731
    stats = "".join(f"<div class=\"stat\"><strong>{esc(a)}</strong><span>{esc(b)}</span></div>" for a, b in c["stats"])
    nodes = "".join(f'<div class="node"><b>{i + 1}</b>{esc(n)}</div>' for i, n in enumerate(c["nodes"]))
    download = "Descargar para Windows x64" if c["lang"] == "es" else "Download for Windows x64"
    installer = f'<a class="btn btn-primary" href="{INSTALLER}">{download}</a>'
    steps = "".join(
        f'<div class="step"><h3>{esc(t)}</h3><p>{esc(d)}</p>'
        + (f"<pre><code>{esc(code)}</code></pre>" if code else installer)
        + "</div>"
        for t, d, code in c["steps"]
    )
    faq = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in c["faq"])
    apps = "".join(f'<span{" class=\"on\"" if i == 0 else ""}>{esc(a)}</span>' for i, a in enumerate(APPS))
    scene = '<div class="plant"></div><div class="lamp"></div><div class="person"></div>'

    return f"""<!doctype html>
<html lang="{c['lang']}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(c['title'])}</title>
<meta name="description" content="{esc(c['description'])}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="{BASE}">
<link rel="alternate" hreflang="es" href="{BASE}es/">
<link rel="alternate" hreflang="x-default" href="{BASE}">
<meta name="theme-color" content="#0b0b0c">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="LanCam">
<meta property="og:title" content="{esc(c['title'])}">
<meta property="og:description" content="{esc(c['description'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}og.png">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta property="og:image:alt" content="LanCam logo: {esc(c['h1'])}">
<meta property="og:locale" content="{c['og_locale']}">
<meta property="og:locale:alternate" content="{other['og_locale']}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(c['title'])}">
<meta name="twitter:description" content="{esc(c['description'])}">
<meta name="twitter:image" content="{BASE}og.png">
<link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
<link rel="icon" href="{up}favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="{up}apple-touch-icon.png">
<link rel="stylesheet" href="{up}site.css?v={CSS_VERSION}">
<script type="application/ld+json">
{json_ld(c)}
</script>
</head>
<body>
<header class="nav">
  <div class="wrap">
    <a class="brand" href="{url}"><img src="{up}favicon.svg" alt="" width="28" height="28">LanCam</a>
    <nav class="nav-links">
      <a class="hide-sm" href="#how">{esc(c['nav_how'])}</a>
      <a class="hide-sm" href="#setup">{esc(c['nav_setup'])}</a>
      <a class="hide-sm" href="#faq">{esc(c['nav_faq'])}</a>
      <a href="{BASE}{other['path']}" hreflang="{other['lang']}" lang="{other['lang']}">{esc(c['nav_lang'])}</a>
      <a class="gh" href="{REPO}" aria-label="GitHub">GitHub</a>
    </nav>
  </div>
</header>

<main>
  <section class="hero">
    <div class="wrap">
      <h1>{esc(c['h1'])}</h1>
      <p class="lede">{esc(c['lede'])}</p>
      <div class="actions">
        <a class="btn btn-primary" href="{REPO}">{GITHUB_ICON}{esc(c['cta_primary'])}</a>
        <a class="btn btn-secondary" href="#how">{esc(c['cta_secondary'])}</a>
      </div>
      <div class="stage" role="img" aria-label="{esc(c['lede'])}">
        <div class="phone landscape"><div class="screen scene"><span class="pill"><i></i>{esc(c['live'])}</span>{scene}</div></div>
        <div class="link" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div class="monitor">
          <div class="panel"><div class="screen scene">{scene}<span class="call-name">{esc(c['you'])}</span><span class="call-self"></span></div></div>
          <div class="neck"></div><div class="base"></div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter" id="how">
    <div class="wrap">
      <div class="copy"><h2>{esc(c['lens_h'])}</h2><p>{esc(c['lens_p'])}</p></div>
      <div class="figure">
        <div class="phone portrait" aria-hidden="true">
          <div class="app-preview scene"><div class="zoom">{scene}</div><span class="pill"><i></i>{esc(c['live'])}</span></div>
          <div class="ui-label">{esc(c['connected'])}</div>
          <div class="ui-address">192.168.1.20</div>
          <div class="ui-caption">{esc(c['stream_caption'])}</div>
          <div class="ui-label">{esc(c['camera'])}</div>
          <div class="chips cycle">{chips(c['lens_chips'])}</div>
          <div class="ui-button">{esc(c['pause'])}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter flip">
    <div class="wrap">
      <div class="copy"><h2>{esc(c['mic_h'])}</h2><p>{esc(c['mic_p'])}</p></div>
      <div class="figure">
        <div class="pipeline" aria-hidden="true">
          <div class="ui-label">{esc(c['microphone'])}</div>
          <div class="chips cycle" style="margin-top:10px">{chips(c['mic_chips'])}</div>
          <div class="meter">{'<span></span>' * 24}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter">
    <div class="wrap">
      <div class="copy"><h2>{esc(c['lat_h'])}</h2><p>{esc(c['lat_p'])}</p></div>
      <div class="figure">
        <div class="pipeline">
          <div class="track" aria-hidden="true">{nodes}<span class="frame-dot"></span></div>
          <div class="stats">{stats}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="chapter flip">
    <div class="wrap">
      <div class="copy"><h2>{esc(c['apps_h'])}</h2><p>{esc(c['apps_p'])}</p></div>
      <div class="figure"><div class="apps">{apps}</div></div>
    </div>
  </section>

  <section class="section" id="setup">
    <div class="wrap">
      <h2>{esc(c['setup_h'])}</h2>
      <div class="steps">{steps}</div>
    </div>
  </section>

  <section class="section" id="faq">
    <div class="wrap">
      <h2>{esc(c['faq_h'])}</h2>
      <div class="faq">{faq}</div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <span>LanCam · {esc(c['footer_made'])}</span>
    <nav>
      <a href="{REPO}">GitHub</a>
      <a href="{REPO}/blob/main/docs/protocol.md">{esc(c['footer_protocol'])}</a>
      <a href="{BASE}llms.txt">{esc(c['footer_llms'])}</a>
      <a href="{BASE}{other['path']}" hreflang="{other['lang']}">{esc(c['nav_lang'])}</a>
    </nav>
  </div>
</footer>
</body>
</html>
"""


def main() -> None:
    for c in COPY.values():
        target = OUT / c["path"] / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(page(c), encoding="utf-8")
        print(target.relative_to(ROOT))

    today = date.today().isoformat()
    urls = "".join(
        f"""  <url>
    <loc>{BASE}{c['path']}</loc>
    <lastmod>{today}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="{BASE}"/>
    <xhtml:link rel="alternate" hreflang="es" href="{BASE}es/"/>
  </url>
"""
        for c in COPY.values()
    )
    (OUT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        f"{urls}</urlset>\n",
        encoding="utf-8",
    )
    (OUT / "llms-full.txt").write_text(
        (OUT / "llms.txt").read_text(encoding="utf-8")
        + "\n\n---\n\n# README\n\n"
        + (ROOT / "README.md").read_text(encoding="utf-8")
        + "\n\n---\n\n"
        + (OUT / "protocol.md").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    print("docs/sitemap.xml, docs/llms-full.txt")


if __name__ == "__main__":
    main()
