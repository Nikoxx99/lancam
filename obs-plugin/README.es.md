# LanCam para OBS Studio — webcam y micrófono del iPhone en Windows

[English](README.md) · [Sitio web](https://nikoxx99.github.io/lancam/es/) · [Instalador para Windows x64](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.exe) · [Versiones](https://github.com/Nikoxx99/lancam/releases)

LanCam agrega la fuente **iPhone (LanCam)** a OBS Studio. Transmite video de hasta **1080p a 60 fps** y el audio del micrófono de tu iPhone por Wi-Fi. El plugin encuentra el teléfono por Bonjour, decodifica H.264 con las bibliotecas de FFmpeg que trae OBS y envía el audio al mezclador de OBS. Todo funciona en tu red local sin necesidad de Python.

Necesitas **OBS Studio 32 o posterior en Windows 10 u 11 de 64 bits** y la app gratuita LanCam en un iPhone o iPad con iOS 17 o iPadOS 17 en adelante. Las resoluciones y los cuadros por segundo disponibles dependen del lente.

[![Descargar LanCam en la App Store](../docs/es/app-store.svg)](https://apps.apple.com/app/id6845757335)

## Instalar o actualizar

1. Cierra OBS y [descarga el instalador](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.exe). El ejecutable viene sin firma digital. Antes de abrirlo, ejecuta `Get-FileHash .\lancam-obs-windows-x64.exe -Algorithm SHA256` en PowerShell y compara el resultado con el SHA-256 de las [notas de la versión](https://github.com/Nikoxx99/lancam/releases/tag/obs-v0.2.0).
2. Abre el archivo. El instalador inicia en inglés. Elige **Español** y luego **Instalar** o **Actualizar**. Si OBS sigue abierto, termina tu transmisión, ciérralo y elige **Reintentar**.
3. Conecta el PC y el iPhone a la misma red de confianza. Abre LanCam en el iPhone y permite el acceso a la cámara, el micrófono y la red local. La transmisión no usa cifrado ni emparejamiento.
4. Abre OBS y elige **Fuentes > + > iPhone (LanCam)**. Si actualizaste el plugin, sigue usando la fuente que ya tenías. El plugin se muestra en español cuando OBS está en español. Para los demás idiomas usa inglés de Estados Unidos.

Para Zoom, Meet o Teams, inicia la cámara virtual en OBS y elige **OBS Virtual Camera** en la aplicación de reuniones. La cámara virtual solo transmite video. Para enviar el micrófono del iPhone a otra aplicación, sigue las [instrucciones de audio](../README.es.md#usa-la-cámara-y-el-micrófono-en-videollamadas).

El instalador funciona sin conexión con los permisos de tu cuenta. Copia los archivos en `%ProgramData%\obs-studio\plugins\lancam`. Si Windows bloquea el reemplazo de la DLL, el instalador restaura las traducciones anteriores. Para desinstalarlo, cierra OBS y elimina únicamente esa carpeta.

### ZIP y PowerShell

Con OBS cerrado, [descarga el ZIP](https://github.com/Nikoxx99/lancam/releases/download/obs-v0.2.0/lancam-obs-windows-x64.zip), verifica su SHA-256, descomprímelo y ejecuta `.\install.ps1` en PowerShell. También puedes instalar la última versión estable directamente desde PowerShell.

```powershell
irm https://raw.githubusercontent.com/Nikoxx99/lancam/main/obs-plugin/scripts/get.ps1 | iex
```

## Propiedades de la fuente

| Opción | Cómo usarla |
| --- | --- |
| iPhone | Deja **Automático** para conectarte al primer iPhone que aparezca o elige uno por su nombre. |
| Buscar iPhones | Actualiza la lista sin bloquear la ventana de propiedades. |
| IP del iPhone (opcional) | Si tu red bloquea Bonjour, escribe la dirección que aparece en LanCam para conectarte directamente. |
| Puerto | Para una conexión directa, usa el puerto que aparece en la app. El valor predeterminado es `8547`. |
| Usar el micrófono del iPhone | Desactiva esta opción si usas otro micrófono. |
| Mostrar cada cuadro apenas llega | Viene activada para reducir la latencia. Desactívala para suavizar el video con las marcas de tiempo del iPhone. |
| Desconectar cuando no se muestra | Libera el iPhone cuando la fuente está oculta en todas las escenas. |

En la parte superior aparecen el estado de la conexión, la resolución y los cuadros por segundo. Cada 10 segundos el registro de OBS muestra los fps de entrada y salida, los cuadros descartados y la latencia estimada cuando los relojes del iPhone y el PC están sincronizados. Consulta el [protocolo de transmisión](../docs/protocol.md) para más detalles.

## Compilar en Windows

Usa Developer PowerShell de Visual Studio 2022 con MSVC, CMake 3.28 o posterior, Ninja y Git en el PATH. Con MSVC portátil, ejecuta primero `setup_x64.bat`. Ejecuta estos comandos desde la raíz del repositorio.

```powershell
.\obs-plugin\scripts\build.ps1            # Compila y copia en obs-plugin/dist/lancam
.\obs-plugin\scripts\build.ps1 -Install   # También instala el plugin en OBS en este PC
.\obs-plugin\scripts\build.ps1 -Package   # Genera el EXE y el ZIP
.\obs-plugin\scripts\test-installer.ps1   # Prueba los paquetes en una carpeta aislada
```

La primera compilación descarga los encabezados de libobs (`-ObsVersion`, por defecto `33.0.3`) y obs-deps con FFmpeg (`-ObsDepsVersion`) en `obs-plugin/.deps`. Agrega las funciones nuevas de libobs a `cmake/obs.def`. El plugin enlaza `avcodec-62.dll` y `avutil-60.dll`. Si OBS cambia la versión mayor de FFmpeg, recompila con el obs-deps correspondiente.

`-Package` usa el compilador de .NET Framework de Windows y el ícono `brand/png/lancam.ico`. Genera `obs-plugin/build/lancam-obs-windows-x64.exe` y `obs-plugin/lancam-obs-windows-x64.zip`. Ejecuta la prueba del instalador en Windows PowerShell de 64 bits. Comprueba la instalación inicial, la coincidencia de archivos del EXE y el ZIP, las claves y variables de las traducciones, la recuperación ante una DLL bloqueada y la actualización sin alterar archivos ajenos.

## Probar sin iPhone

```powershell
Set-Location desktop
uv run lancam fake-phone --fps 60 --bitrate 16
```

Elige el iPhone simulado en las propiedades de la fuente. El simulador se anuncia por Bonjour y envía un tono de 440 Hz. Mantén desactivada la monitorización del audio o usa una salida virtual.

## Publicar

[GitHub Actions](../.github/workflows/obs-plugin.yml) compila y prueba ambos paquetes en cada PR y push a `main` que cambie el plugin, el ícono o el flujo de publicación. Define la versión en `CMakeLists.txt` antes de crear la etiqueta `obs-vX.Y.Z`. La etiqueta debe coincidir con la versión del instalador. El flujo publica el EXE y el ZIP con sus hashes SHA-256. `scripts/get.ps1` instala el ZIP de la versión estable `obs-v*` más reciente y comprueba su hash cuando GitHub lo proporciona.
