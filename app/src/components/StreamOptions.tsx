import { StyleSheet, Text, View } from 'react-native';

import { LanCam, type Camera, type Microphone, type StreamStatus } from '../../modules/lancam-stream';
import { cameraSupports, QUALITIES } from '../quality';
import type { Settings } from '../settings';
import { color, space, type } from '../theme';
import { PORT } from '../useStream';
import type { IconName } from './Buttons';
import { OptionRow, Sheet } from './Sheet';

export type Panel = 'quality' | 'mic';

const mics: Record<Microphone['kind'], [IconName, string]> = {
  bluetooth: ['bluetooth', 'Bluetooth'],
  builtIn: ['mic-outline', 'Micrófono del iPhone'],
  wired: ['headset-outline', 'De cable'],
  usb: ['radio-outline', 'USB o receptor inalámbrico'],
  other: ['mic-outline', 'Externo'],
};
const heat = { nominal: 'Normal', fair: 'Moderada', serious: 'Alta', critical: 'Crítica' };

export function StreamOptions({
  panel,
  close,
  camera,
  microphones,
  settings,
  change,
}: {
  panel: Panel;
  close: () => void;
  camera?: Camera;
  microphones: Microphone[];
  settings: Settings;
  change: (patch: Partial<Settings>) => void;
}) {
  function choose(patch: Partial<Settings>) {
    change(patch);
    close();
  }
  return (
    <Sheet visible title={panel === 'quality' ? 'Calidad de video' : 'Micrófono'} onClose={close}>
      {panel === 'quality' ? (
        QUALITIES.map((q) => {
          const supported = cameraSupports(camera, q);
          return (
            <OptionRow
              key={q.id}
              icon={q.fps > 30 ? 'flash-outline' : q.height === 720 ? 'leaf-outline' : 'videocam-outline'}
              title={`${q.label} fps`}
              detail={supported ? q.detail : 'No disponible con este lente.'}
              selected={q.id === settings.quality}
              disabled={!supported}
              onPress={() => choose({ quality: q.id })}
            />
          );
        })
      ) : (
        <>
          <OptionRow
            icon="swap-horizontal-outline"
            title="Automático"
            detail="Usa la entrada que elija el iPhone."
            selected={!settings.microphoneId}
            onPress={() => choose({ microphoneId: null })}
          />
          {microphones.map((m) => (
            <OptionRow
              key={m.id}
              icon={mics[m.kind][0]}
              title={m.name}
              detail={mics[m.kind][1]}
              selected={m.id === settings.microphoneId}
              onPress={() => choose({ microphoneId: m.id })}
            />
          ))}
        </>
      )}
    </Sheet>
  );
}

export function metrics(status: StreamStatus) {
  return `${status.fps} fps   ·   ${(status.kbps / 1000).toFixed(1).replace('.', ',')} Mbps`;
}

export function ConnectionDetails({
  close,
  paused,
  status,
}: {
  close: () => void;
  paused: boolean;
  status: StreamStatus | null;
}) {
  const live = !paused && status?.state === 'streaming';
  const ip = status ? status.ip : LanCam.getLocalAddress();
  return (
    <Sheet visible title={live ? 'Transmisión' : 'Conectar con OBS'} onClose={close}>
      {live ? (
        <>
          <Detail label="PC conectado" value={status.client ?? '—'} />
          <Detail label="Video" value={metrics(status)} />
          <Detail label="Descartes del último segundo" value={String(status.dropped)} />
          <Detail label="Temperatura" value={heat[status.thermal]} />
        </>
      ) : (
        <View style={styles.steps}>
          {paused && <Text style={type.headline}>Reanuda la transmisión para conectar el PC.</Text>}
          <Text style={type.body}>Conecta el iPhone a la misma red que el PC.</Text>
          <Text style={type.body}>En OBS, ve a Fuentes, pulsa + y elige iPhone (LanCam).</Text>
          <Text style={type.body}>Para usarla en videollamadas, pulsa Iniciar cámara virtual en OBS.</Text>
          {ip && (
            <Text style={type.callout}>
              Si el iPhone no aparece, ingresa estos datos en las propiedades de la fuente.
            </Text>
          )}
        </View>
      )}
      {ip && (
        <>
          <Detail label="IP del iPhone" value={ip} />
          <Detail label="Puerto" value={String(status?.port ?? PORT)} />
        </>
      )}
    </Sheet>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={type.callout}>{label}</Text>
      <Text selectable style={type.mono}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { gap: space.md, paddingVertical: space.md },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: color.glassLine,
  },
});
