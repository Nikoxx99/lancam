# Validación de una emisión de LanCam

## Visor y transporte

En `app/`, ejecuta `pnpm install --frozen-lockfile`, `pnpm exec tsc --noEmit`, `pnpm exec expo export --platform web`, `pnpm exec playwright install chromium --only-shell` y `node tests/viewfinder.cjs`. Las capturas se guardan en `screenshots/`. La simulación permite comprobar controles, errores y estados sin pedir permisos al equipo. La cámara, VideoToolbox y la temperatura se validan en el dispositivo.

El flujo **LanCam app checks** comprueba el motor con el SDK de iOS y ejecuta dos pruebas nativas en macOS. Las instrucciones para correrlas por separado están al principio de cada prueba Swift. La prueba de paquetes contrasta los bytes del protocolo y mide solo el empaquetado de video. La prueba TCP reemplaza al receptor cien veces e intenta enviar datos de la conexión anterior.

## OBS en Windows

Usa OBS portátil con una escena aislada, una fuente visible `iPhone (LanCam)` en `127.0.0.1`, puerto `18547` y latencia baja. Desde la raíz del repo, arranca el simulador antes de abrir OBS. No reproduce audio.

```powershell
uv run --project desktop python obs-plugin/tests/loopback.py
uv run --project desktop python obs-plugin/tests/loopback.py --faults
uv run --no-project python obs-plugin/tests/refresh.py C:\OBS-portable obs-plugin/dist/lancam
```

Corre cada prueba por separado. Revisa en el log de OBS las líneas de LanCam y compara las mismas ventanas de diez segundos. La reconexión termina cuando el simulador acepta el nuevo socket. El primer cuadro visible puede llegar después. La latencia local va desde el envío del video ya codificado hasta la entrega en la fuente de OBS. Excluye el sensor, el Wi-Fi y la cámara virtual.

## iPhone real

Compara las dos versiones en el mismo iPhone con el mismo lente, encuadre, iluminación, brillo, cargador, red y escena de OBS. Deja que vuelva al estado térmico normal entre pasadas. Registra el modelo, iOS y el número de build. Repite en 1080p30 y 1080p60, con el visor visible y con la pantalla atenuada.

1. Transmite durante al menos 30 minutos por combinación. Anota batería inicial y final, tiempo en cada estado térmico, fps, descartes y cualquier interrupción. Revisa la sincronía con una palmada al principio y al final.
2. Para medir latencia de extremo a extremo, encuadra un cronómetro en el PC y compara su lectura directa y la de la cámara virtual en una misma captura. Toma varias muestras y compara mediana y percentil 95. Evita medir con dos relojes sin sincronizar.
3. Cambia de lente, calidad y micrófono, desconecta el micrófono externo y alterna entre primer y segundo plano. Verifica que OBS recupere imagen y audio, se mantenga el formato horizontal y se restaure el brillo. Corta y recupera el Wi-Fi y mide el tiempo hasta el primer cuadro nuevo.
4. Comprueba que el candado impida una pausa accidental y que al pausar se detengan audio y video. Con la pantalla atenuada y OBS desconectado, comprueba que la captura se suspenda y vuelva al reconectar.
