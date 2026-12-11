# Protocolo de transmisión de LanCam v1

[English](protocol.md) · [Instalación](../README.es.md) · [Validación](validation.es.md)

El iPhone escucha en el puerto TCP **8547** por IPv4 y anuncia `_lancam._tcp.local.` mediante Bonjour. El PC se conecta a la dirección y el puerto anunciados o usa una dirección manual. Una nueva conexión reemplaza al receptor actual, incluso en el mismo PC.

Usa una red local de confianza. La versión 1 carece de autenticación, emparejamiento y cifrado de transporte. Cualquier equipo con acceso al puerto puede recibir la transmisión y desplazar al receptor actual.

## Estructura de los mensajes

Lee exactamente **16 bytes** de cabecera y luego `length` bytes de contenido. Una lectura TCP puede devolver una parte de un mensaje o abarcar varios. Los campos de la cabecera son enteros sin signo en orden big-endian (`>HBBQI` en Python).

| Posición | Campo | Tipo | Significado |
| --- | --- | --- | --- |
| 0 | `magic` | u16 | `0x4C43` (ASCII `LC`) |
| 2 | `type` | u8 | Tipo de mensaje de la tabla siguiente |
| 3 | `flags` | u8 | El bit 0 indica un cuadro clave de video. Deja en cero los demás bits. |
| 4 | `pts_us` | u64 | Instante de captura en microsegundos desde la época Unix según el reloj del emisor. Usa cero para HELLO y los mensajes de control. |
| 12 | `length` | u32 | Tamaño del contenido en bytes, sin contar la cabecera |

Ambos receptores rechazan una firma incorrecta o un contenido de más de **16 MiB**. El plugin de OBS también cierra la conexión si HELLO o VIDEO llegan vacíos.

| Tipo | Dirección | Contenido |
| --- | --- | --- |
| `0x01` HELLO | iPhone → PC | JSON en UTF-8 con el formato de transmisión al conectar y después de cada cambio de formato |
| `0x02` VIDEO | iPhone → PC | Una unidad de acceso H.264 Annex B. Los cuadros clave incluyen SPS y PPS. |
| `0x03` AUDIO | iPhone → PC | PCM de 16 bits con signo, little-endian y entrelazado. El iPhone envía audio mono a 48 kHz. |
| `0x10` REQUEST_KEYFRAME | PC → iPhone | Vacío. Envía solo los 16 bytes de cabecera. |

### HELLO

```json
{
  "v": 1,
  "device": "iPhone",
  "clock": "unix",
  "video": { "codec": "h264", "width": 1920, "height": 1080, "fps": 30 },
  "audio": { "codec": "pcm_s16le", "rate": 48000, "channels": 1 }
}
```

Después de HELLO, reinicia la decodificación de video, pide un cuadro clave e ignora los cuadros dependientes hasta que llegue. El audio puede empezar de inmediato. Calcula las muestras por canal de cada mensaje AUDIO con `length / (2 × channels)`. La duración del paquete puede variar.

La petición completa de cuadro clave en hexadecimal es `4C 43 10 00 00 00 00 00 00 00 00 00 00 00 00 00`. El iPhone cierra la sesión si la cabecera de control es inválida o si la longitud del contenido de control es distinta de cero.

## Comportamiento del emisor

Estos valores describen la configuración del sistema. La latencia de extremo a extremo depende de la captura, la red, la decodificación y la salida.

- **Codificación.** VideoToolbox codifica H.264 sin cuadros B. La app apunta a 5 Mbps en 720p30, 10 Mbps en 1080p30 y 16 Mbps en 1080p60. Para controlar los picos solicita un límite de 1,5 veces esa tasa en ventanas de un segundo.
- **Socket.** `TCP_NODELAY` evita la espera para agrupar escrituras. El emisor solicita un búfer de envío equivalente a 80 ms de video a la tasa actual, con un mínimo de 64 KiB, para limitar los datos pendientes en el sistema operativo. El tiempo de espera de envío es de 2 s.
- **Cola.** El límite de bytes de video en espera equivale a 120 ms a la tasa actual. Un solo cuadro clave grande puede superarlo. Si hay desborde y llega un cuadro clave, reemplaza el video en cola. En otro caso, el emisor descarta el audio y video pendientes y fuerza un cuadro clave.
- **Bloqueos.** El contenido pendiente vence a los 120 ms según un reloj monotónico. Una escritura bloqueada durante 120 ms suspende la codificación y la conversión de audio. Un paquete parcial debe terminar de enviarse en orden o cerrarse la conexión. Los cambios de conexión y formato invalidan las muestras anteriores que aún estaban en proceso.
- **Recuperación.** La congestión reduce la tasa objetivo un 25 % hasta un mínimo de 2 Mbps. Tras más de 5 s sin congestión, el emisor la aumenta un 10 % a intervalos similares hasta volver a la tasa seleccionada.

## Comportamiento de los receptores

- Cuando llega otro cuadro y ya hay seis en la cola de decodificación, ambos receptores vacían la cola. Reanudan con un cuadro clave. El plugin de OBS también reinicia la decodificación tras un error y deja al menos 300 ms entre peticiones de cuadro clave.
- OBS comparte los paquetes de video con FFmpeg y vacía el decodificador al recibir HELLO. Traduce las marcas de captura al reloj de OBS con la menor diferencia entre llegada y captura observada en ventanas de cuatro segundos. El registro estima la latencia con los relojes de ambos equipos, así que un desfase puede distorsionar el resultado.
- El plugin cierra la sesión tras 1,5 s sin recibir datos, borra el último cuadro al desconectarse y reintenta a los 250 ms. Si falla el intento de conexión, espera 1 s.
- El receptor Python acumula por defecto 40 ms de audio para compensar la variación entre llegadas. Si supera los 160 ms, recorta hasta volver al objetivo. Este búfer es exclusivo del receptor Python.

## Implementaciones de referencia

[Emisor de iOS](../app/modules/lancam-stream/ios/StreamServer.swift) · [Formato de paquetes](../app/modules/lancam-stream/ios/StreamPacket.swift) · [Cola](../app/modules/lancam-stream/ios/StreamQueue.swift) · [Receptor de OBS](../obs-plugin/src/lancam-source.c) · [Protocolo en Python](../desktop/src/lancam_receiver/protocol.py) · [Simulador de iPhone](../desktop/src/lancam_receiver/fake_phone.py)
