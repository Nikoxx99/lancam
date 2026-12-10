<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/png/lancam-logo-dark.png">
    <img src="brand/png/lancam-logo.png" alt="LanCam" width="360">
  </picture>
</p>

<p align="center">
  <strong>Usa tu iPhone como webcam y micrófono de baja latencia para Windows, en 1080p a 60 fps por Wi-Fi.</strong><br>
  Gratis y de código abierto. Elige cualquier lente y cualquier micrófono.
</p>

<p align="center">
  <a href="https://nikoxx99.github.io/lancam/es/">Sitio web</a> ·
  <a href="README.md">English</a> ·
  <a href="docs/protocol.md">Protocolo</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="#preguntas-frecuentes">Preguntas</a>
</p>

---

**LanCam** convierte el iPhone en una webcam y un micrófono inalámbricos para un PC con Windows en la misma red local. La app del iPhone captura y codifica el video por hardware y lo transmite por Wi-Fi; un receptor pequeño en el PC lo publica como una cámara que Zoom, Google Meet, Microsoft Teams, Discord y OBS pueden usar. Es una alternativa de código abierto a DroidCam, EpocCam y Camo para quienes tienen iPhone y Windows, y lleva la idea de la Cámara de Continuidad de Apple a Windows.

```
iPhone (app LanCam)                                PC con Windows (lancam)
cámara ─► ISP ─► VideoToolbox H.264 ─┐            ┌─► decodificador H.264 ─► cámara virtual (OBS Virtual Camera)
micrófono ─► PCM 48 kHz ─────────────┴─ TCP 8547 ─┴─► colchón de 40 ms ─► salida de audio (p. ej. VB-CABLE)
                         Bonjour _lancam._tcp ──────► descubrimiento automático
```

## Qué hace

- **Selector de cámara:** principal, ultra gran angular, teleobjetivo, frontal, las dobles y triples que cambian solas y las externas. Cambia en plena llamada sin cortarla.
- **Selector de micrófono:** inferior, frontal o trasero del iPhone (cardioide), AirPods y otros Bluetooth, de cable o USB.
- **720p30, 1080p30 y 1080p60**, según lo que soporte cada lente.
- **Descubrimiento automático:** el PC encuentra el iPhone en el Wi-Fi con Bonjour, o te conectas por IP.
- **Pantalla atenuada** para ahorrar batería mientras transmite.

## Hecho para la latencia

**En el iPhone**

- Captura nativa 4:2:0 de rango video: el cuadro va del procesador de imagen al codificador por hardware sin copias ni conversiones.
- VideoToolbox con **control de tasa de baja latencia**, perfil Constrained High, **sin B-frames**, en tiempo real y priorizando velocidad.
- Tope de 1,5× el bitrate promedio en cualquier ventana de 1 s, para que los picos no llenen el Wi-Fi.
- Estabilización apagada (acumula cuadros), descarte de cuadros tardíos, fps fijos.
- Solo codifica con un PC conectado: sin calor ni batería en espera.
- Socket TCP propio: `TCP_NODELAY`, buffer de envío de ~80 ms y clase de servicio *video* del Wi-Fi (WMM AC_VI).
- Control de congestión: si hay más de ~120 ms en cola descarta, pide un keyframe y baja el bitrate un 25 %; luego se recupera solo.
- Audio PCM sin comprimir (sin retraso de códec) con buffers de hardware de 5 ms.

**En el PC**

- Decodificación con hilos por *slice* (sin el retraso de los hilos por cuadro), con `LOW_DELAY` y `FAST`: unos 0,4 ms por cuadro 1080p.
- Entrega I420 a la cámara virtual, sin pasar por RGB.
- Descarta y pide keyframe en vez de atrasarse. Decodificación por GPU opcional con `--hwaccel d3d11va`.

Medido con el iPhone simulado: **1080p60 estable, 0 cuadros descartados, unos 5 ms del paquete a la cámara virtual** (sin contar el Wi-Fi).

## Requisitos

- **PC:** Windows 10 u 11, [uv](https://docs.astral.sh/uv/) y [OBS Studio](https://obsproject.com/) (instala *OBS Virtual Camera*). Para usar el micrófono del iPhone en otras apps: [VB-CABLE](https://vb-audio.com/Cable/).
- **iPhone:** iOS 17 o superior con la app LanCam (se compila en la nube con Expo EAS, sin Mac).
- Los dos en la misma red. Mejor con el PC por cable al router y el iPhone en Wi-Fi de 5 GHz o 6 GHz.

## Instalación

```powershell
winget install OBSProject.OBSStudio
winget install astral-sh.uv
git clone https://github.com/Nikoxx99/lancam.git
cd lancam/desktop
uv sync
```

Compila e instala la app del iPhone (necesitas cuenta de Expo y de Apple Developer):

```powershell
cd app
pnpm install
pnpm dlx eas-cli login
pnpm dlx eas-cli build --profile simulator --platform ios   # comprueba que compila, sin credenciales de Apple
pnpm dlx eas-cli build --profile preview --platform ios     # instalable en tu iPhone registrado
```

Para iterar la interfaz sin iPhone: `pnpm web` usa un simulador del módulo nativo en el navegador.

## Uso

```powershell
cd desktop
uv run lancam                                   # busca el iPhone y publica la cámara virtual
uv run lancam --audio-device "CABLE Input"      # el micrófono del iPhone queda como «CABLE Output»
uv run lancam --host 192.168.1.34 --preview     # IP fija y ventana de vista previa
uv run lancam audio-devices                     # salidas de audio disponibles
```

Luego elige **OBS Virtual Camera** como cámara en Zoom, Meet, Teams u OBS.

¿Sin iPhone a mano? Simula uno:

```powershell
uv run lancam fake-phone --fps 60 --bitrate 16   # terminal 1
uv run lancam --host 127.0.0.1                    # terminal 2
```

## Preguntas frecuentes

**¿Es gratis?** Sí. Licencia MIT, sin anuncios, marcas de agua ni límites de resolución.

**¿Necesito Mac?** No. La app del iPhone se compila en la nube con Expo EAS desde Windows. Para instalarla en tu iPhone necesitas una cuenta de Apple Developer.

**¿Está en la App Store?** Todavía no. LanCam está en desarrollo; por ahora tú mismo la compilas e instalas.

**¿En qué se diferencia de DroidCam, EpocCam o Camo?** Es de código abierto, está hecho solo para la red local y afinado para la latencia: H.264 por hardware sin B-frames, audio sin comprimir y un emisor que descarta cuadros en vez de acumular retraso. Además eliges cualquier lente y micrófono del iPhone.

**¿Es la Cámara de Continuidad para Windows?** Es la misma idea: la Cámara de Continuidad funciona con Mac y LanCam lleva el iPhone como webcam a Windows.

**¿Funciona por USB?** Todavía no; por ahora solo por Wi-Fi.

## Pendiente

- Instalador del receptor para Windows (hoy es una herramienta de línea de comandos).
- Cámara virtual propia de Windows 11 (`MFCreateVirtualCamera`) para no depender de OBS.
- HEVC opcional y 4K30 en las cámaras que lo soporten.
- Conexión por USB.

## Licencia

[MIT](LICENSE) © Nicolas Echeverry
