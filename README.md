# LanCam

Usa la cámara y el micrófono de tu iPhone como webcam y micrófono del PC con Windows, por la red local, en 1080p y con la menor latencia posible.

```
iPhone (app LanCam)                                PC con Windows (lancam)
cámara ─► ISP ─► VideoToolbox H.264 ─┐            ┌─► decodificador H.264 ─► Cámara virtual (OBS Virtual Camera)
micrófono ─► PCM 48 kHz ─────────────┴─ TCP 8547 ─┴─► colchón de 40 ms ─► salida de audio (p. ej. VB-CABLE)
                         Bonjour _lancam._tcp ──────► descubrimiento automático
```

| Carpeta              | Qué es                                                                      |
| -------------------- | --------------------------------------------------------------------------- |
| `app/`               | App de iPhone (Expo SDK 58 + módulo nativo en Swift `modules/lancam-stream`). |
| `desktop/`           | Receptor de Windows en Python (`uv`): cámara virtual, audio y simulador.     |
| `docs/protocol.md`   | Protocolo de red.                                                           |

## Qué hace hoy

- Elegir cámara (principal, ultra gran angular, teleobjetivo, frontal y las virtuales que cambian solas) y micrófono (inferior, frontal o trasero del iPhone, AirPods, cableado o USB) desde la app, también en plena transmisión.
- 720p30, 1080p30 y 1080p60 (si la cámara lo soporta).
- El PC encuentra el iPhone solo (Bonjour) o con `--host`.
- Pantalla atenuada para ahorrar batería mientras transmite.

## Optimizaciones de latencia

**iPhone**

- Formato de captura nativo 4:2:0 de rango video: el ISP le entrega el cuadro al codificador por hardware sin copias ni conversiones.
- VideoToolbox con *low-latency rate control*, perfil Constrained High, sin reordenamiento de cuadros (sin B-frames), tiempo real y prioridad de velocidad.
- Tope de bitrate de 1,5× el promedio en cualquier ventana de 1 s, para que los picos no llenen el Wi-Fi.
- Estabilización apagada (agrega cuadros de retraso), `alwaysDiscardsLateVideoFrames`, fps fijos.
- Solo codifica cuando hay un PC conectado: sin calor ni batería en espera.
- Socket TCP propio: `TCP_NODELAY`, `SO_SNDBUF` de ~80 ms y clase de servicio *video* (cola WMM de video en el Wi-Fi).
- Control de congestión: si la cola supera ~120 ms descarta, pide keyframe y baja el bitrate; lo recupera solo.
- Audio PCM sin compresión (0 ms de códec), buffers de hardware de 5 ms.

**PC**

- Decodificación con hilos por *slice* (no por cuadro), `LOW_DELAY` y `FAST`; ~0,4 ms por cuadro 1080p en este PC.
- Entrega a la cámara virtual en I420 sin convertir a RGB.
- Descarta en vez de atrasarse y pide keyframe al iPhone.
- Decodificación por GPU opcional con `--hwaccel d3d11va`.

Medido en este PC con el iPhone simulado: **1080p60 estable, 0 cuadros descartados, ~5 ms** entre captura y cámara virtual (sin contar el Wi-Fi).

## Requisitos

- **PC:** Windows 10/11, [uv](https://docs.astral.sh/uv/), [OBS Studio](https://obsproject.com/) (instala «OBS Virtual Camera»). Para usar el micrófono del iPhone en otras apps: [VB-CABLE](https://vb-audio.com/Cable/).
- **iPhone:** iOS 17 o superior y la app LanCam instalada (se compila en la nube con EAS; no hace falta Mac).
- Los dos en la misma red. Mejor si el PC va por cable al router y el iPhone en Wi-Fi de 5 GHz o 6 GHz.

## Uso

```powershell
cd desktop
uv sync
uv run lancam                                   # busca el iPhone y publica la cámara virtual
uv run lancam --audio-device "CABLE Input"      # el micrófono del iPhone queda como «CABLE Output»
uv run lancam --host 192.168.1.34 --preview     # IP fija y ventana de vista previa
uv run lancam audio-devices                     # salidas de audio disponibles
```

Luego en Zoom, Meet, Teams u OBS elige la cámara «OBS Virtual Camera».

Sin iPhone a mano, simula uno:

```powershell
uv run lancam fake-phone --fps 60 --bitrate 16   # terminal 1
uv run lancam --host 127.0.0.1                    # terminal 2
```

## Compilar la app de iPhone

```powershell
cd app
pnpm install
pnpm dlx eas-cli login
pnpm dlx eas-cli build --profile simulator --platform ios   # comprueba que compila (sin credenciales de Apple)
pnpm dlx eas-cli build --profile preview --platform ios     # instalable en tu iPhone (registra el dispositivo)
```

Para iterar la interfaz sin iPhone: `pnpm web` usa un simulador del módulo nativo en el navegador.

## Pendiente

- Instalador del receptor para Windows (hoy es una herramienta de línea de comandos).
- Cámara virtual propia de Windows 11 (`MFCreateVirtualCamera`) para no depender de OBS.
- HEVC opcional y 4K30 para cámaras que lo soporten.
- Conexión por USB.
