# Protocolo LanCam v1

TCP en el puerto **8547**. El iPhone escucha y el PC se conecta. Solo hay un PC a la vez: si se conecta otro, reemplaza al anterior.

El iPhone se anuncia por Bonjour como `_lancam._tcp`; el nombre del servicio es el nombre del iPhone.

## Mensajes

Cada mensaje es una cabecera de 16 bytes en big-endian seguida de `length` bytes de contenido.

| Campo    | Tipo | Valor                                                    |
| -------- | ---- | -------------------------------------------------------- |
| `magic`  | u16  | `0x4C43` («LC»)                                          |
| `type`   | u8   | ver tabla                                                |
| `flags`  | u8   | bit 0 = keyframe                                         |
| `pts_us` | u64  | instante de captura en µs desde epoch Unix (reloj del iPhone) |
| `length` | u32  | bytes de contenido                                       |

| Tipo   | Sentido        | Contenido                                                                 |
| ------ | -------------- | ------------------------------------------------------------------------- |
| `0x01` | iPhone → PC    | HELLO: JSON con el formato. Se envía al conectar y cada vez que cambia.    |
| `0x02` | iPhone → PC    | VIDEO: una unidad de acceso H.264 en Annex-B. Los keyframes llevan SPS/PPS. |
| `0x03` | iPhone → PC    | AUDIO: PCM s16le entrelazado, ~20 ms por mensaje.                         |
| `0x10` | PC → iPhone    | Pedir keyframe (sin contenido).                                           |

Ejemplo de HELLO:

```json
{
  "v": 1,
  "device": "iPhone",
  "clock": "unix",
  "video": { "codec": "h264", "width": 1920, "height": 1080, "fps": 30 },
  "audio": { "codec": "pcm_s16le", "rate": 48000, "channels": 1 }
}
```

## Reglas para baja latencia

- **Sin B-frames.** Cada cuadro se puede mostrar apenas se decodifica.
- **El iPhone nunca acumula atraso.** Si su cola de envío pasa de ~120 ms de video, descarta los cuadros pendientes, espera un keyframe nuevo y baja el bitrate un 25 %. Lo recupera un 10 % cada 5 s sin congestión.
- **El PC tampoco.** Si el decodificador acumula 6 cuadros, los descarta y pide un keyframe (`0x10`).
- **Audio con colchón corto.** El PC reproduce con 40 ms de colchón. Si llega a 160 ms, recorta hasta volver a 40 ms.
- Después de un HELLO, el PC reinicia el decodificador y descarta todo hasta el siguiente keyframe.
