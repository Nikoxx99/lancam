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

**LanCam** convierte el iPhone en una webcam y un micrófono inalámbricos para un PC con Windows en la misma red local. La app del iPhone captura y codifica el video por hardware y lo transmite por Wi-Fi; un plugin de OBS Studio lo recibe en el PC y la cámara virtual de OBS lo lleva a Zoom, Google Meet, Microsoft Teams y Discord. Es una alternativa de código abierto a DroidCam, EpocCam y Camo para quienes tienen iPhone y Windows, y lleva la idea de la Cámara de Continuidad de Apple a Windows.

```
iPhone (app LanCam)                                PC con Windows (OBS + plugin LanCam)
cámara ─► ISP ─► VideoToolbox H.264 ─┐            ┌─► decodificador H.264 ─► fuente «iPhone (LanCam)» ─► OBS Virtual Camera
micrófono ─► PCM 48 kHz ─────────────┴─ TCP 8547 ─┴─► audio de la fuente ─► mezclador de OBS (monitor a VB-CABLE para otras apps)
                         Bonjour _lancam._tcp ──────► descubrimiento automático
```

## Qué hace

- **Selector de cámara:** principal, ultra gran angular, teleobjetivo, frontal, las dobles y triples que cambian solas y las externas. Cambia en plena llamada sin cortarla.
- **Selector de micrófono:** inferior, frontal o trasero del iPhone (cardioide), AirPods y otros Bluetooth, de cable o USB.
- **720p30, 1080p30 y 1080p60**, según lo que soporte cada lente.
- **Descubrimiento automático:** el PC encuentra el iPhone en el Wi-Fi con Bonjour, o te conectas por IP.
- **Control de emisión.** Toca el estado para ver el PC conectado, los fps, la tasa de video, los descartes y la temperatura. El candado bloquea los controles. Mantenlo pulsado para desbloquearlos.
- **Pantalla atenuada.** La luna apaga la vista previa sin cortar el envío. Si no hay PC conectado, también se detiene la captura hasta que vuelva a hacer falta.

## Hecho para la latencia

**En el iPhone**

- Captura nativa 4:2:0 de rango video: el cuadro va del procesador de imagen al codificador por hardware sin copias ni conversiones.
- VideoToolbox con **control de tasa de baja latencia**, perfil Constrained High, **sin B-frames**, en tiempo real y priorizando velocidad.
- Tope de 1,5× el bitrate promedio en cualquier ventana de 1 s, para que los picos no llenen el Wi-Fi.
- Estabilización apagada (acumula cuadros), descarte de cuadros tardíos, fps fijos.
- Solo codifica con un PC conectado. El video H.264 habitual pasa al paquete final en una copia. El audio mono compatible evita el remuestreo.
- Socket TCP propio: `TCP_NODELAY`, buffer de envío de ~80 ms y clase de servicio *video* del Wi-Fi (WMM AC_VI).
- Control de congestión: si hay más de ~120 ms en cola descarta, pide un keyframe y baja el bitrate un 25 %; luego se recupera solo.
- Audio PCM sin comprimir (sin retraso de códec) con buffers de hardware de 5 ms.

**En el PC**

- El plugin comparte el video recibido con FFmpeg y conserva el decodificador entre cambios de formato. Detecta conexiones sin datos tras 1,5 s y reintenta a los 250 ms después de una desconexión.
- Entrega I420 a la cámara virtual, sin pasar por RGB.
- Descarta y pide keyframe en vez de atrasarse. El receptor Python ofrece decodificación por GPU opcional con `--hwaccel d3d11va`.

Medición anterior del receptor Python con el iPhone simulado: **1080p60 estable, 0 cuadros descartados, unos 5 ms del paquete a la cámara virtual** (sin contar el Wi-Fi).

## Requisitos

- **PC:** Windows 10 u 11 y [OBS Studio](https://obsproject.com/) 32 o más nuevo. Para usar el micrófono del iPhone en otras apps: [VB-CABLE](https://vb-audio.com/Cable/).
- **iPhone:** iOS 17 o superior con la app LanCam.
- Los dos en la misma red. Mejor con el PC por cable al router y el iPhone en Wi-Fi de 5 GHz o 6 GHz.

## Instalación

**Plugin de OBS.** Cierra OBS, [descarga LanCam para Windows x64](https://github.com/Nikoxx99/lancam/releases/latest/download/lancam-obs-windows-x64.exe) y abre el instalador. Confirma la instalación o actualización y vuelve a abrir OBS. El ejecutable aún no tiene firma digital. Puedes verificar su SHA-256 en [Releases](https://github.com/Nikoxx99/lancam/releases).

También puedes instalarlo desde PowerShell.

```powershell
irm https://raw.githubusercontent.com/Nikoxx99/lancam/main/obs-plugin/scripts/get.ps1 | iex
```

El plugin queda en `C:\ProgramData\obs-studio\plugins\lancam`. También puedes bajar `lancam-obs-windows-x64.zip` de [Releases](https://github.com/Nikoxx99/lancam/releases), descomprimirlo y ejecutar `install.ps1`. Para compilarlo tú mismo, mira [`obs-plugin/`](obs-plugin/README.md).

**App del iPhone.** Cada push a `main` que toca `app/` compila la app en un runner macOS de GitHub y la sube a TestFlight (`.github/workflows/ios-testflight.yml`). Para compilarla con Expo EAS (necesitas cuenta de Expo y de Apple Developer):

```powershell
cd app
pnpm install
pnpm dlx eas-cli login
pnpm dlx eas-cli build --profile simulator --platform ios   # comprueba que compila, sin credenciales de Apple
pnpm dlx eas-cli build --profile preview --platform ios     # instalable en tu iPhone registrado
```

Para iterar la interfaz sin iPhone: `pnpm web` usa un simulador del módulo nativo en el navegador.

## Uso

1. Abre LanCam en el iPhone.
2. En OBS: **Fuentes > + > iPhone (LanCam)**. Encuentra el iPhone en tu Wi-Fi por su cuenta; si no aparece, escribe su IP en las propiedades de la fuente.
3. Para Zoom, Meet o Teams, pulsa **Iniciar cámara virtual** en OBS y elige **OBS Virtual Camera** allá.

El micrófono del iPhone llega como audio de la fuente. Para que otras apps lo escuchen, en OBS pon **Ajustes > Audio > Dispositivo de monitoreo** en *CABLE Input*, deja la fuente en *Monitorear y emitir* en **Propiedades avanzadas de audio** y elige *CABLE Output* como micrófono en la otra app.

### Receptor de línea de comandos (Python)

El receptor `lancam` de `desktop/` hace lo mismo sin abrir OBS (igual usa el driver de la cámara virtual de OBS) y trae el iPhone simulado de las pruebas. Necesita [uv](https://docs.astral.sh/uv/):

```powershell
cd desktop
uv sync
uv run lancam                                   # busca el iPhone y publica la cámara virtual
uv run lancam --audio-device "CABLE Input"      # el micrófono del iPhone queda como «CABLE Output»
uv run lancam --host 192.168.1.34 --preview     # IP fija y ventana de vista previa
uv run lancam audio-devices                     # salidas de audio disponibles
```

¿Sin iPhone a mano? Simula uno; el plugin de OBS también lo encuentra:

```powershell
uv run lancam fake-phone --fps 60 --bitrate 16   # terminal 1
uv run lancam --host 127.0.0.1 --no-audio         # terminal 2 (o agrega la fuente en OBS)
```

## Estructura

| Carpeta            | Qué es                                                                          |
| ------------------ | ------------------------------------------------------------------------------- |
| `app/`             | App del iPhone: Expo SDK 58 y el módulo nativo en Swift `modules/lancam-stream`. |
| `obs-plugin/`      | Plugin de fuente para OBS Studio en C: descubrimiento Bonjour, H.264 y audio.   |
| `desktop/`         | Receptor de Windows en Python (uv): cámara virtual, audio y el iPhone simulado. |
| `docs/`            | Protocolo de red y el sitio web (GitHub Pages).                                 |
| `brand/`           | Logo, ícono de la app e imágenes para redes (SVG y el script que los exporta).  |
| `site/`            | Generador del sitio (inglés y español desde una sola plantilla).                |

## Preguntas frecuentes

**¿Es gratis?** Sí. Licencia MIT, sin anuncios, marcas de agua ni límites de resolución.

**¿Necesito Mac?** No. La app del iPhone se compila en la nube con Expo EAS desde Windows. Para instalarla en tu iPhone necesitas una cuenta de Apple Developer.

**¿Está en la App Store?** Todavía no. LanCam está en desarrollo; por ahora tú mismo la compilas e instalas.

**¿En qué se diferencia de DroidCam, EpocCam o Camo?** Es de código abierto, está hecho solo para la red local y afinado para la latencia: H.264 por hardware sin B-frames, audio sin comprimir y un emisor que descarta cuadros en vez de acumular retraso. Además eliges cualquier lente y micrófono del iPhone.

**¿Es la Cámara de Continuidad para Windows?** Es la misma idea: la Cámara de Continuidad funciona con Mac y LanCam lleva el iPhone como webcam a Windows.

**¿Funciona por USB?** Todavía no; por ahora solo por Wi-Fi.

## Pendiente

- Cámara virtual propia de Windows 11 (`MFCreateVirtualCamera`) para no depender de OBS.
- HEVC opcional y 4K30 en las cámaras que lo soporten.
- Conexión por USB.

## Licencia

[MIT](LICENSE) © Nicolas Echeverry
