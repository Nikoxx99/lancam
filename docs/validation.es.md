# Valida LanCam en iPhone y Windows

[English](validation.md) · [Instalación](../README.es.md) · [Protocolo](protocol.es.md) · [Plugin de OBS](../obs-plugin/README.es.md)

Usa el navegador para los controles, las pruebas locales para el transporte y un iPhone real para la cámara, el micrófono, la temperatura y la latencia de extremo a extremo. En cada prueba anota la versión y compilación de la app, las versiones del plugin, Windows y OBS, el modelo de iPhone y la versión de iOS.

## Visor e idioma

Desde la raíz del repositorio, usa Node.js 24 y pnpm. La versión web simula la cámara y no requiere acceso a la webcam ni al micrófono del equipo.

```powershell
cd app
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo export --platform web
pnpm exec playwright install chromium --only-shell
node tests/viewfinder.cjs
```

Revisa las capturas de `app/screenshots/` en vertical y horizontal. Busca textos recortados, controles superpuestos y desplazamiento horizontal. Comprueba ambos idiomas con nombres largos de micrófonos, permisos denegados, falta de Wi-Fi, red lenta y temperatura alta.

En una instalación nueva, comprueba que la app abra en inglés. Cambia a español desde el estado de la conexión, vuelve a abrir la app y verifica que conserve el idioma. Con los permisos denegados, vuelve a inglés desde la pantalla de permisos. Restablece los permisos y comprueba que el visor abra en inglés.

## Pruebas nativas de transmisión

[LanCam app checks](../.github/workflows/app-checks.yml) comprueba los tipos del motor con el SDK de iOS y ejecuta dos pruebas de Swift en macOS. Al principio de cada prueba encontrarás los comandos para ejecutarla en local.

- [StreamPipelineTests](../app/tests/StreamPipelineTests.swift) comprueba los bytes de los paquetes, los límites de la cola y la recuperación ante congestión. `--benchmark` mide únicamente el empaquetado de video.
- [StreamServerTests](../app/tests/StreamServerTests.swift) reemplaza 100 veces al receptor TCP e intenta enviar muestras anteriores. Comprueba que cada receptor nuevo empiece con HELLO y reciba solo el contenido de su conexión.

## OBS en Windows

Usa una copia portátil de OBS Studio 32 o posterior en Windows x64. Con OBS cerrado, coloca `portable_mode.txt` en su raíz y copia la carpeta compilada `obs-plugin/dist/lancam` en `<obs>/plugins/lancam`. Inicia OBS con `--portable` y crea una escena aislada con una fuente **iPhone (LanCam)** visible. Configura la IP `127.0.0.1`, el puerto `18547` y activa **Mostrar cada cuadro apenas llega**. Guarda y cierra OBS.

Ejecuta cada comando por separado desde la raíz del repositorio con [uv](https://docs.astral.sh/uv/). En cada prueba de conexión local, abre OBS portátil cuando la terminal muestre `Waiting for OBS`. Ciérralo entre pruebas. Estos scripts no producen audio.

```powershell
uv run --project desktop python obs-plugin/tests/loopback.py
uv run --project desktop python obs-plugin/tests/loopback.py --faults
uv run --no-project python obs-plugin/tests/refresh.py C:\OBS-portable obs-plugin/dist/lancam
```

| Prueba | Qué comprobar |
| --- | --- |
| [Conexión local](../obs-plugin/tests/loopback.py) | Tres reconexiones, recuperación de una conexión sin datos, video continuo y mensajes HELLO repetidos. Compara ventanas equivalentes de 10 segundos en el registro de OBS. |
| `--faults` | Comprueba que se repita la petición de cuadro clave, que el video se recupere tras datos corruptos y vacíos, y que cambie de 1080p a 720p y de vuelta. Revisa si hubo descartes en los últimos 10 segundos aunque el script pase. |
| [Búsqueda](../obs-plugin/tests/refresh.py) | Reemplaza `C:\OBS-portable` por la raíz de OBS. La prueba usa un proceso aparte de libobs. Revisa la respuesta del botón de Bonjour, la actualización de la lista y el cierre con una búsqueda pendiente. |

En **Ayuda → Archivos de registro → Ver registro actual**, busca `[lancam]`. Compara los fps de entrada (`in`) y salida (`out`), los descartes (`dropped`) y la latencia (`latency`). La medición local empieza justo antes de enviar un cuadro ya codificado y termina cuando el plugin lo entrega a OBS. Excluye el sensor, la codificación, el Wi-Fi y la cámara virtual. El tiempo de reconexión termina cuando el servidor acepta la conexión TCP. El primer cuadro visible puede llegar después.

## iPhone real y cámara virtual

Borra la IP de la prueba local, vuelve al puerto `8547` y elige la búsqueda automática. Compara las versiones con el mismo iPhone, lente, encuadre, iluminación, brillo, cargador, red y escena de OBS. Deja que el iPhone vuelva a su estado térmico normal entre pruebas.

1. **Transmisión sostenida.** Prueba 1080p30 y, si el lente lo permite, 1080p60. Transmite al menos 30 minutos por modo con el visor visible y repite con la pantalla atenuada. Anota batería inicial y final, tiempo en cada estado térmico, fps, descartes e interrupciones. Da una palmada al principio y al final para revisar la sincronía en una grabación de OBS.
2. **Latencia de extremo a extremo.** Encuadra un cronómetro del PC. Captura en la misma pantalla el cronómetro original y su imagen en la vista previa de la cámara virtual. Resta las lecturas en varias muestras y reporta la cantidad de muestras, la mediana y el percentil 95. El desfase entre relojes puede alterar la estimación del registro de OBS.
3. **Cámara y audio.** Cambia de lente, calidad y micrófono. Desconecta un micrófono externo. Verifica que la imagen se mueva en horizontal 16:9 y que el medidor de la fuente responda. Elige OBS Virtual Camera en la vista previa de una llamada y comprueba la [salida independiente del micrófono](../README.es.md#usa-la-cámara-y-el-micrófono-en-videollamadas).
4. **Recuperación.** Envía LanCam al segundo plano y vuelve a abrirlo. Desconecta y recupera el Wi-Fi. Revisa el brillo, la imagen y el sonido después de cada interrupción. Mide desde que vuelve la red hasta el primer cuadro nuevo visible.
5. **Controles.** Bloquea los controles e intenta pausar. Desbloquea y pausa para confirmar que se detengan el audio y el video. Reanuda, atenúa la pantalla y desconecta OBS. Verifica que la captura se suspenda y vuelva cuando OBS se reconecte.
