# LanCam para OBS

Fuente «iPhone (LanCam)» para OBS Studio 32 o más nuevo en Windows de 64 bits. Recibe el video y el micrófono de la app LanCam sin Python: busca el iPhone por Bonjour, decodifica el H.264 con el FFmpeg que ya trae OBS y entrega cada cuadro apenas llega. Protocolo: [`docs/protocol.md`](../docs/protocol.md).

## Instalar o actualizar en Windows

1. Cierra OBS y descarga [LanCam para Windows x64](https://github.com/Nikoxx99/lancam/releases/latest/download/lancam-obs-windows-x64.exe).
2. Haz doble clic en `lancam-obs-windows-x64.exe` y confirma la instalación. Si tienes OBS abierto, termina tu transmisión, ciérralo y pulsa **Reintentar**.
3. Abre OBS y elige **Fuentes > + > iPhone (LanCam)**. Si ya tenías la fuente, puedes seguir usándola.

El instalador funciona sin conexión y usa los permisos de tu cuenta. Copia el plugin en `%ProgramData%\obs-studio\plugins\lancam`. Si Windows bloquea el reemplazo de la DLL, el instalador restaura las traducciones anteriores. Para desinstalarlo, cierra OBS y elimina únicamente esa carpeta.

El ejecutable se distribuye sin firma digital. Puedes comparar el resultado de `Get-FileHash .\lancam-obs-windows-x64.exe` con el SHA-256 que aparece en la [publicación de GitHub](https://github.com/Nikoxx99/lancam/releases).

También puedes descargar `lancam-obs-windows-x64.zip` de la misma publicación, descomprimirlo y ejecutar `install.ps1`, o instalar la última versión desde PowerShell.

```powershell
irm https://raw.githubusercontent.com/Nikoxx99/lancam/main/obs-plugin/scripts/get.ps1 | iex
```

## Propiedades de la fuente

| Propiedad | Qué hace |
| --- | --- |
| iPhone | «Automático» se conecta al primero que encuentre; o elige uno de la lista por su nombre. |
| Buscar iPhones | Vuelve a buscar en la red. |
| IP del iPhone | Opcional. Ignora Bonjour y se conecta a esa IP (redes que bloquean mDNS). |
| Usar el micrófono del iPhone | Agrega el audio a la fuente. |
| Mostrar cada cuadro apenas llega | Encendido por defecto (sin colchón). Apagado, OBS suaviza con las marcas de tiempo del iPhone. |
| Desconectar cuando no se muestra | Libera el iPhone mientras la fuente no se ve en ninguna escena. |

Arriba de las propiedades sale el estado (buscando, conectado, recibiendo 1920x1080 a 60 fps). El log de OBS registra cada 10 s los fps de entrada y salida, los cuadros descartados y la latencia (si los relojes del iPhone y el PC están sincronizados).

## Compilar

Requisitos: MSVC (Visual Studio 2022 o las Build Tools) con CMake y Ninja en el PATH, y `git`.

```powershell
# Desde una "Developer PowerShell for VS 2022"
.\obs-plugin\scripts\build.ps1            # compila en obs-plugin/build y deja el plugin en obs-plugin/dist/lancam
.\obs-plugin\scripts\build.ps1 -Install   # además lo copia a C:\ProgramData\obs-studio\plugins\lancam
.\obs-plugin\scripts\build.ps1 -Package   # además genera el EXE y el ZIP
.\obs-plugin\scripts\test-installer.ps1   # prueba ambos paquetes en una carpeta aislada
```

`-Package` usa el compilador de .NET Framework de Windows y el ícono `brand/png/lancam.ico`. Genera `obs-plugin/build/lancam-obs-windows-x64.exe` y `obs-plugin/lancam-obs-windows-x64.zip`. Ejecuta la prueba en Windows PowerShell de 64 bits. Comprueba la instalación inicial, la coincidencia de archivos con el ZIP, la recuperación ante una DLL bloqueada y la actualización sin alterar archivos ajenos.

La primera vez descarga en `obs-plugin/.deps` los encabezados de libobs (`-ObsVersion`, por defecto 33.0.3) y obs-deps con FFmpeg (`-ObsDepsVersion`). La librería de importación de `obs.dll` sale de `cmake/obs.def`: si usas una función nueva de libobs, agrégala ahí.

Sin Visual Studio instalado sirve un MSVC portátil (por ejemplo el script `portable-msvc.py` de mmozeiko): ejecuta su `setup_x64.bat` y luego `build.ps1`.

## Probar sin iPhone

```powershell
cd desktop
uv run lancam fake-phone --fps 60 --bitrate 16
```

El simulado se anuncia por Bonjour como «LanCam simulado (<PC>)» y aparece en la lista de la fuente.

## Publicar

`.github/workflows/obs-plugin.yml` compila y prueba ambos paquetes en cada PR y push a `main` que toque el plugin, su ícono o el workflow. Un tag `obs-vX.Y.Z` publica el EXE y el ZIP con sus hashes SHA-256. `scripts/get.ps1` instala el ZIP de la publicación estable `obs-v*` más reciente y comprueba su hash cuando GitHub lo proporciona. Sube la versión en `CMakeLists.txt` y en `src/lancam.h` antes del tag.

## Compatibilidad

El plugin enlaza `avcodec-62.dll` y `avutil-60.dll` de OBS. Si una versión futura de OBS cambia de versión mayor de FFmpeg, recompila con el obs-deps de esa versión.
