# LanCam

Convierte el iPhone o iPad en webcam y micrófono del PC con Windows por la red local, en 1080p y con latencia mínima. App gratuita para usuarios de OBS Studio, disponible en la [App Store](https://apps.apple.com/app/id6845757335). TestFlight se usa para pruebas.

## Estructura

- `app/`: app de iPhone. Expo SDK 58, una sola pantalla (`src/StreamScreen.tsx`). Todo lo de captura, codificación y red vive en el módulo nativo local `app/modules/lancam-stream/ios/*.swift`.
- `obs-plugin/`: plugin de OBS Studio en C (fuente «iPhone (LanCam)»), el camino principal en el PC: no necesita Python. Descubre por Bonjour (`src/discovery.c`, API DNS-SD de Windows), decodifica con el FFmpeg de OBS y entrega audio y video a OBS (`src/lancam-source.c`). Detalle en `obs-plugin/README.md`.
- `desktop/`: receptor de Windows en Python 3.12 con `uv`. Entrada: `lancam` (`src/lancam_receiver/__init__.py`). Sigue siendo el simulador del iPhone para pruebas (`fake-phone`).
- `docs/protocol.md`: protocolo. Si cambias el formato de un mensaje, actualiza a la vez `StreamServer.swift`, `protocol.py`, `fake_phone.py`, `obs-plugin/src/lancam-source.c` y este documento.
- `docs/`: además es el sitio público en GitHub Pages (`https://nikoxx99.github.io/lancam/`). `index.html`, `es/index.html`, `sitemap.xml` y `llms-full.txt` se generan con `py site/build.py`: edita el copy en `site/build.py` (inglés en la raíz, español en `/es/`), nunca el HTML. `llms.txt`, `robots.txt` y `site.css` se editan a mano; vuelve a correr el build tras tocar `site.css` para renovar el `?v=`.
- `brand/`: edita solo los dos originales SVG, `lancam-icon.svg` y `wordmark.svg`. El render genera las variantes, la tarjeta social y el ICO de Windows. `py brand/render.py` (con `resvg-py` y `Pillow`) regenera los PNG de `brand/png/`, `app/assets/` y `docs/`.
- `README.md` siempre íntegramente en inglés y `README.es.md` equivalente en español. Aplica lo mismo al plugin y a la documentación pública. En la web la raíz es en inglés y `/es/` en español.
- La ficha de la App Store usa inglés de EE. UU. y español de México. Mantén las rutas públicas `/privacy/` y `/support/` y las equivalentes bajo `/es/` en el generador. Ejecuta `uv run --no-project python site/check.py` después del build del sitio. Si cambia el manejo de datos, actualiza la política y las respuestas de privacidad en App Store Connect.

## Comandos

- App (Node 24, ver `app/.nvmrc`; Expo 58 no corre en Node 20): `pnpm install`, `pnpm exec tsc --noEmit`, `pnpm dlx expo-doctor`, `pnpm web` (simulador del módulo nativo en `modules/lancam-stream/index.web.ts`).
- Instala dependencias de la app con `pnpm exec expo install <paquete>`, nunca con versiones a mano.
- iOS se compila con el Xcode predeterminado del runner `xcode-27`. El flujo `.github/workflows/ios-testflight.yml` exige el SDK de iOS 27 o superior antes de instalar dependencias y firmar. En EAS, el perfil `production` fija Xcode 27.2 en `app/eas.json`.
- Se sube un build a TestFlight al hacer push a `main` con cambios en `app/` o en el propio flujo, y también en las PR internas que modifican ese flujo. Se puede lanzar a mano con `gh workflow run ios-testflight.yml`. El número de build es el `run_number`. En WSL se pueden probar los paquetes y la cola en Swift con `app/tests/StreamPipelineTests.swift`. AVFoundation y VideoToolbox requieren macOS, y la cuota gratuita de EAS se agotó.
- TestFlight: app «LanCam» en App Store Connect (Apple ID `6845757335`, bundle `com.nikoxx99.lancam`, equipo `LL43559DM8`). La firma es manual: certificado Apple Distribution y perfil «LanCam App Store» en los secretos del repo (`IOS_DIST_P12_BASE64`, `IOS_DIST_P12_PASSWORD`, `IOS_PROFILE_BASE64`) y la llave de API de App Store Connect (`ASC_KEY_P8`, `ASC_KEY_ID`, `ASC_ISSUER_ID`). Los originales viven fuera del repo, en `%USERPROFILE%\.secrets\apple\` del PC `CLINICA-MIA`. El perfil vence con el certificado (diciembre de 2027).
- Plugin de OBS: `obs-plugin/scripts/build.ps1` (con MSVC en el PATH; `-Install` lo copia a `C:\ProgramData\obs-studio\plugins\lancam`, `-Package` arma el instalador EXE y el ZIP). CI en `.github/workflows/obs-plugin.yml`; un tag `obs-vX.Y.Z` publica el release que instala `obs-plugin/scripts/get.ps1`. Para probarlo sin tocar el OBS del usuario, usa una copia portátil de OBS (`portable_mode.txt`, plugins en `<obs>/plugins/lancam`) con `--portable --startvirtualcam` y lee el log de OBS (`[lancam]`).
- Receptor: `uv sync`, `uv run ruff check src`, `uv run ruff format src`, `uv run lancam fake-phone` + `uv run lancam --host 127.0.0.1` para probar de punta a punta.
- Captura un cuadro de la cámara virtual: `ffmpeg -f dshow -i video="OBS Virtual Camera" -frames:v 1 out.png`.

## Reglas

- Latencia antes que fluidez: ante atraso se descarta y se pide keyframe, nunca se acumula.
- Nada de B-frames ni buffers que no estén medidos y justificados en `docs/protocol.md`.
- La salida al PC es siempre horizontal 16:9.
- Inglés por defecto y español colombiano tuteado disponible. El idioma se elige en el panel de conexión o al pedir permisos y se guarda sin reiniciar la transmisión. Traduce también errores, permisos y etiquetas de accesibilidad. Tokens visuales en `app/src/theme.ts`.
- En pruebas con audio usa `--no-audio` o una salida virtual: el simulador emite un tono de 440 Hz por la salida predeterminada.
