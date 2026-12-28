<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/png/lancam-logo-dark.png">
    <img src="brand/png/lancam-logo.png" alt="LanCam" width="260">
  </picture>
</p>

# LanCam convierte tu iPhone en una webcam para Windows

[English](README.md) · [Sitio web](https://nikoxx99.github.io/lancam/es/) · [Plugin de OBS](obs-plugin/README.es.md) · [Soporte](https://nikoxx99.github.io/lancam/es/support/) · [Privacidad](https://nikoxx99.github.io/lancam/es/privacy/) · [Protocolo](docs/protocol.es.md) · [Pruebas](docs/validation.es.md)

Usa la cámara y el micrófono de tu iPhone en **OBS Studio** con baja latencia por la red Wi-Fi local. LanCam envía video horizontal de hasta **1080p a 60 fps** y audio sin comprimir directamente a tu PC. Graba o transmite en OBS, o usa **OBS Virtual Camera** en Zoom, Google Meet, Microsoft Teams y Discord.

Instala LanCam en tu iPhone o iPad y el plugin de OBS en tu PC con Windows. Ambos son gratis y de código abierto bajo la [licencia MIT](LICENSE).

[![Descargar LanCam en la App Store](docs/es/app-store.svg)](https://apps.apple.com/app/id6845757335)

**[Descargar el plugin de OBS para Windows x64](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.exe)** · [Descargar ZIP](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.zip) · [Novedades del plugin 0.2.0 y SHA-256](https://github.com/Nikoxx99/lancam/releases/tag/obs-v0.2.0)

## Conecta tu iPhone a OBS

- **PC con Windows** — Windows 10 u 11 x64 con [OBS Studio](https://obsproject.com/) 32 o posterior. El plugin usa las bibliotecas de FFmpeg que trae OBS. No necesitas instalar Python.
- **iPhone o iPad** — iOS 17 o iPadOS 17 en adelante. Abre LanCam y permite el acceso a la cámara, el micrófono y la red local. La app abre en inglés por defecto. Cambia a español desde la pantalla de permisos o al tocar el estado de la conexión. LanCam recuerda tu elección.
- **Red** — Conecta ambos equipos a la misma red local de confianza. El PC puede usar Ethernet. LanCam transmite directamente por TCP sin cifrado ni emparejamiento. Cualquier equipo que tenga acceso al puerto del iPhone puede tomar el control de la conexión.

1. Cierra OBS. El instalador viene sin firma digital. Compara el resultado de `Get-FileHash .\lancam-obs-windows-x64.exe -Algorithm SHA256` con el hash publicado. Ejecuta el EXE, que abre en inglés, elige **Español** y pulsa **Instalar** o **Actualizar**. Si prefieres el ZIP, verifica su hash, descomprímelo y ejecuta `.\install.ps1` en PowerShell desde la carpeta extraída.
2. Mantén LanCam abierto en el iPhone. Abre OBS y elige **Fuentes → + → iPhone (LanCam)**. **Automático** se conecta al primer iPhone que encuentre por Bonjour. Si aparecen varios, elige el tuyo por nombre.
3. Comprueba que la imagen se mueva en la vista previa y que el medidor de la fuente en el **Mezclador de audio** responda cuando hables. Ya puedes grabar o transmitir en OBS.

## Usa la cámara y el micrófono en videollamadas

Pulsa **Iniciar cámara virtual** en OBS y elige **OBS Virtual Camera** como cámara en la app de videollamadas. La cámara virtual solo envía video. Puedes seguir usando el micrófono del PC.

Para usar el micrófono del iPhone en la llamada, instala [VB-CABLE](https://vb-audio.com/Cable/) y configura el audio por separado.

1. En OBS, ve a **Ajustes → Audio → Dispositivo de monitorización de audio** y elige **CABLE Input**.
2. En **Propiedades de audio avanzadas**, elige **Monitorización activada** para **iPhone (LanCam)**. En versiones anteriores, usa la opción que combina monitorización y salida. Deja desactivado el monitoreo del audio de la llamada para evitar el eco.
3. En la app de videollamadas, elige **CABLE Output** como micrófono. Habla y revisa el medidor de entrada antes de unirte.

## Ajusta la toma

- Elige un lente trasero o cambia a la cámara frontal. Selecciona un micrófono integrado, Bluetooth, de cable o USB entre las entradas que detecte iOS. El PC siempre recibe video horizontal 16:9.
- Empieza con **1080p a 30 fps** para llamadas. Usa **1080p a 60 fps** para escenas con movimiento si el lente lo permite, o **720p a 30 fps** para reducir el consumo de red y batería.
- Toca el estado de la conexión para ver la dirección del PC, los fps, la tasa de video, los cuadros descartados y el estado térmico. El nivel de batería se mantiene visible debajo, también con la pantalla atenuada. La luna atenúa la pantalla mientras transmites. Toca la pantalla para recuperar el brillo.
- Toca el candado para evitar cambios accidentales. Mantenlo pulsado para desbloquear. **Pausar** detiene el audio y el video. Por defecto, ocultar la fuente en OBS mantiene la conexión.

## Solución de problemas

| Síntoma | Qué revisar |
| --- | --- |
| La fuente no aparece en OBS | Cierra OBS, reinstala el plugin x64 y vuelve a abrir OBS. Revisa las [notas de compatibilidad](obs-plugin/README.es.md) y busca `lancam.dll` en el registro actual de OBS. |
| OBS no encuentra el iPhone | Revisa el permiso de red local en iOS y evita las redes de invitados que aíslan los equipos. Toca el estado de la conexión en LanCam. Copia la IP y el puerto que aparecen allí (por defecto `8547`) en las propiedades de la fuente. Borra la IP para volver a usar Bonjour. |
| La imagen se desconecta a cada rato | Solo puede haber un receptor a la vez. Cierra los demás y reutiliza la fuente de OBS en las otras escenas. |
| El video se entrecorta o el iPhone se calienta | Prueba 1080p o 720p a 30 fps, atenúa la pantalla y conecta el PC por Ethernet. En **Ayuda → Archivos de registro → Ver registro actual**, busca `[lancam]` para revisar los cuadros recibidos, entregados y descartados. |
| No te escuchan en la llamada | Activa **Usar el micrófono del iPhone** en las propiedades de la fuente y comprueba que tenga sonido. Si el medidor se mueve, revisa el dispositivo de monitoreo y el micrófono elegido en la app de videollamadas. |

## Compila la app para iPhone

El [flujo de TestFlight](.github/workflows/ios-testflight.yml) usa las credenciales de firma del responsable del proyecto. Para [compilar tu versión de distribución interna con Expo](https://docs.expo.dev/build/internal-distribution/), necesitas Node.js 24, pnpm, una cuenta de Expo y una membresía de pago de Apple Developer. En tu copia del proyecto, cambia `expo.ios.bundleIdentifier` en [app.json](app/app.json) por un identificador único de tu equipo.

```powershell
cd app
pnpm install --frozen-lockfile
pnpm dlx eas-cli login
pnpm dlx eas-cli init
pnpm dlx eas-cli device:create
pnpm dlx eas-cli build --platform ios --profile preview
```

Registra el iPhone antes de compilar. Luego abre el enlace de instalación en ese dispositivo. El [módulo de transmisión en Swift](app/modules/lancam-stream/ios/) requiere una compilación nativa. Con `pnpm web` puedes simular los controles en el navegador.

## Prueba sin iPhone

El [receptor en Python y el simulador del iPhone](desktop/) son opcionales. Con [uv](https://docs.astral.sh/uv/) y Python 3.12, ejecuta estos comandos en dos terminales desde la raíz del repositorio. Mantén OBS cerrado. El segundo comando decodifica video sin abrir una cámara virtual ni reproducir el tono de 440 Hz del simulador.

```powershell
# Terminal 1
uv run --project desktop lancam fake-phone --no-advertise --fps 60 --bitrate 16
# Terminal 2
uv run --project desktop lancam --host 127.0.0.1 --no-vcam --no-audio
```

Para usar el controlador de cámara virtual de OBS, quita `--no-vcam`. Con un iPhone real, quita `--host 127.0.0.1` para buscarlo automáticamente. Usa `uv run --project desktop lancam audio-devices` para ver las salidas de audio.

El iPhone usa VideoToolbox para codificar H.264 sin cuadros B. Cuando la red se congestiona, LanCam descarta cuadros atrasados y pide un nuevo cuadro clave. Consulta el [protocolo de red](docs/protocol.es.md) para ver los formatos y límites de la cola, y la [guía de validación](docs/validation.es.md) para medir la latencia con OBS y un iPhone real.
