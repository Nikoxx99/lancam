import { StyleSheet, Text, View } from 'react-native';

import { LanCam, type Camera, type Microphone, type StreamStatus } from '../../modules/lancam-stream';
import { LanguageAndPrivacy, micName, useLanguage } from '../language';
import { cameraSupports, QUALITIES } from '../quality';
import type { Settings } from '../settings';
import { color, space, type } from '../theme';
import { PORT } from '../useStream';
import type { IconName } from './Buttons';
import { OptionRow, Sheet } from './Sheet';

export type Panel = 'quality' | 'mic';

const icons: Record<Microphone['kind'], IconName> = {
  bluetooth: 'bluetooth',
  builtIn: 'mic-outline',
  wired: 'headset-outline',
  usb: 'radio-outline',
  other: 'mic-outline',
};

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
  const { t } = useLanguage();
  function choose(patch: Partial<Settings>) {
    change(patch);
    close();
  }
  return (
    <Sheet visible title={panel === 'quality' ? t.videoQuality : t.mic} onClose={close}>
      {panel === 'quality' ? (
        QUALITIES.map((q) => {
          const supported = cameraSupports(camera, q);
          return (
            <OptionRow
              key={q.id}
              icon={q.fps > 30 ? 'flash-outline' : q.height === 720 ? 'leaf-outline' : 'videocam-outline'}
              title={`${q.label} fps`}
              detail={supported ? t[q.detail] : t.unsupported}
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
            title={t.auto}
            detail={t.autoMic}
            selected={!settings.microphoneId}
            onPress={() => choose({ microphoneId: null })}
          />
          {microphones.map((m) => (
            <OptionRow
              key={m.id}
              icon={icons[m.kind]}
              title={micName(m, t)}
              detail={m.kind === 'bluetooth' ? 'Bluetooth' : t[m.kind]}
              selected={m.id === settings.microphoneId}
              onPress={() => choose({ microphoneId: m.id })}
            />
          ))}
        </>
      )}
    </Sheet>
  );
}

export function metrics(status: StreamStatus, language: string) {
  return `${status.fps} fps   ·   ${(status.kbps / 1000).toFixed(1).replace('.', language === 'es' ? ',' : '.')} Mbps`;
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
  const { t, language } = useLanguage();
  const live = !paused && status?.state === 'streaming';
  const ip = status ? status.ip : LanCam.getLocalAddress();
  return (
    <Sheet visible title={live ? t.stream : t.connect} onClose={close}>
      <LanguageAndPrivacy />
      <Text style={[type.footnote, styles.network]}>{t.trustedNetwork}</Text>
      {live ? (
        <>
          <Detail label={t.pc} value={status.client ?? '—'} />
          <Detail label={t.video} value={metrics(status, language)} />
          <Detail label={t.drops} value={String(status.dropped)} />
          <Detail label={t.temperature} value={t[status.thermal]} />
        </>
      ) : (
        <View style={styles.steps}>
          {paused && <Text style={type.headline}>{t.resumeHelp}</Text>}
          <Text style={type.body}>{t.wifiHelp}</Text>
          <Text style={type.body}>{t.obsHelp}</Text>
          <Text style={type.body}>{t.virtualHelp}</Text>
          {ip && <Text style={type.callout}>{t.ipHelp}</Text>}
        </View>
      )}
      {ip && (
        <>
          <Detail label={t.ip} value={ip} />
          <Detail label={t.port} value={String(status?.port ?? PORT)} />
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
  network: { paddingBottom: space.sm },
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
