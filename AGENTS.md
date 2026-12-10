# LanCam

Convierte el iPhone en webcam y micrófono del PC con Windows por la red local, en 1080p y con latencia mínima. Para uso personal del dueño del repo.

## Estructura

- `app/`: app de iPhone. Expo SDK 58, una sola pantalla (`src/StreamScreen.tsx`). Todo lo de captura, codificación y red vive en el módulo nativo local `app/modules/lancam-stream/ios/*.swift`.
- `desktop/`: receptor de Windows en Python 3.12 con `uv`. Entrada: `lancam` (`src/lancam_receiver/__init__.py`).
- `docs/protocol.md`: protocolo. Si cambias el formato de un mensaje, actualiza a la vez `StreamServer.swift`, `protocol.py`, `fake_phone.py` y este documento.
- `docs/`: además es el sitio público en GitHub Pages (`https://nikoxx99.github.io/lancam/`). `index.html`, `es/index.html`, `sitemap.xml` y `llms-full.txt` se generan con `py site/build.py`: edita el copy en `site/build.py` (inglés en la raíz, español en `/es/`), nunca el HTML. `llms.txt`, `robots.txt` y `site.css` se editan a mano; vuelve a correr el build tras tocar `site.css` para renovar el `?v=`.
- `brand/`: logo, ícono y tarjeta social en SVG. `py brand/render.py` (con `resvg-py` y `Pillow`) regenera los PNG de `brand/png/`, `app/assets/` y `docs/`.
- `README.md` (inglés) y `README.es.md` deben decir lo mismo.

## Comandos

- App (Node 24, ver `app/.nvmrc`; Expo 58 no corre en Node 20): `pnpm install`, `pnpm exec tsc --noEmit`, `pnpm dlx expo-doctor`, `pnpm web` (simulador del módulo nativo en `modules/lancam-stream/index.web.ts`).
- Instala dependencias de la app con `pnpm exec expo install <paquete>`, nunca con versiones a mano.
- iOS se compila en EAS (`pnpm dlx eas-cli build --profile simulator --platform ios` valida el Swift sin credenciales). En Windows no hay forma de compilar Swift.
- Receptor: `uv sync`, `uv run ruff check src`, `uv run ruff format src`, `uv run lancam fake-phone` + `uv run lancam --host 127.0.0.1` para probar de punta a punta.
- Captura un cuadro de la cámara virtual: `ffmpeg -f dshow -i video="OBS Virtual Camera" -frames:v 1 out.png`.

## Reglas

- Latencia antes que fluidez: ante atraso se descarta y se pide keyframe, nunca se acumula.
- Nada de B-frames ni buffers que no estén medidos y justificados en `docs/protocol.md`.
- La salida al PC es siempre horizontal 16:9.
- Copy de la app en español colombiano tuteado, corto. Tokens visuales en `app/src/theme.ts`.
- En pruebas con audio usa `--no-audio` o una salida virtual: el simulador emite un tono de 440 Hz por la salida predeterminada.
