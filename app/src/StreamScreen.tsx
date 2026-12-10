import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent, useEventListener } from 'expo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CameraPreview,
  LanCam,
  type Camera,
  type Microphone,
  type StreamOptions,
  type StreamStatus,
} from '../modules/lancam-stream';
import { ChipGroup, type ChipOption } from './components/ChipGroup';
import { cameraSupports, QUALITIES, qualityById } from './quality';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './settings';
import { color, font, radius, space } from './theme';

const PORT = 8547;
const AUTO_MIC = 'auto';

type Phase = 'loading' | 'denied' | 'ready';

export function StreamScreen() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;

  const [phase, setPhase] = useState<Phase>('loading');
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [microphones, setMicrophones] = useState<Microphone[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [paused, setPaused] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const status = useEvent(LanCam, 'onStatus') as StreamStatus | null;

  const reloadMicrophones = useCallback(() => {
    LanCam.getMicrophones().then(setMicrophones).catch((e: Error) => setError(e.message));
  }, []);
  useEventListener(LanCam, 'onDevicesChanged', reloadMicrophones);

  // Permissions, device lists and saved choices.
  useEffect(() => {
    (async () => {
      const granted = await LanCam.requestPermissions();
      if (!granted) {
        setPhase('denied');
        return;
      }
      const [cams, mics, saved] = await Promise.all([
        LanCam.getCameras(),
        LanCam.getMicrophones(),
        loadSettings(),
      ]);
      const sorted = sortCameras(cams);
      setCameras(sorted);
      setMicrophones(mics);
      setSettings({
        ...saved,
        cameraId: sorted.some((c) => c.id === saved.cameraId) ? saved.cameraId : (sorted[0]?.id ?? null),
        microphoneId: mics.some((m) => m.id === saved.microphoneId) ? saved.microphoneId : null,
      });
      setPhase('ready');
    })().catch((e: Error) => setError(e.message));
  }, []);

  const camera = cameras.find((c) => c.id === settings.cameraId);
  const quality = qualityById(settings.quality);

  const options: StreamOptions = useMemo(
    () => ({
      cameraId: settings.cameraId,
      microphoneId: settings.microphoneId,
      width: quality.width,
      height: quality.height,
      fps: quality.fps,
      bitrate: quality.bitrate,
      port: PORT,
    }),
    [settings.cameraId, settings.microphoneId, quality],
  );

  // Start once ready, then push every change to the running stream without dropping the PC.
  useEffect(() => {
    if (phase !== 'ready' || paused) return;
    const call = started.current ? LanCam.update(options) : LanCam.start(options);
    started.current = true;
    call.then(() => setError(null)).catch((e: Error) => setError(e.message));
  }, [phase, paused, options]);

  const change = (patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      // Fall back to a quality the new camera can actually record.
      const nextCamera = cameras.find((c) => c.id === next.cameraId);
      if (!cameraSupports(nextCamera, qualityById(next.quality))) next.quality = '1080p30';
      saveSettings(next);
      return next;
    });
  };

  const togglePause = () => {
    if (paused) {
      started.current = false;
      setPaused(false);
    } else {
      setPaused(true);
      LanCam.stop().catch(() => {});
    }
  };

  const toggleDim = (value: boolean) => {
    setDimmed(value);
    LanCam.setDimmed(value);
  };

  if (phase === 'denied') {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Ionicons name="videocam-off-outline" size={40} color={color.textMuted} />
        <Text style={[font.title, styles.centerText]}>LanCam necesita la cámara y el micrófono</Text>
        <Text style={[font.caption, styles.centerText]}>
          Actívalos en Ajustes para transmitir al PC.
        </Text>
        <Pressable style={styles.primary} onPress={() => Linking.openSettings()}>
          <Text style={styles.primaryLabel}>Abrir Ajustes</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (phase === 'loading') {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        {error ? <Text style={[font.body, styles.centerText]}>{error}</Text> : <ActivityIndicator color={color.text} />}
      </SafeAreaView>
    );
  }

  const cameraOptions: ChipOption[] = cameras.map((c) => ({
    value: c.id,
    label: c.name,
    icon: c.position === 'front' ? 'person-outline' : c.position === 'back' ? 'camera-outline' : 'videocam-outline',
  }));
  const micOptions: ChipOption[] = [
    { value: AUTO_MIC, label: 'Automático', icon: 'sparkles-outline' },
    ...microphones.map((m) => ({ value: m.id, label: m.name, icon: micIcon(m) })),
  ];
  const qualityOptions: ChipOption[] = QUALITIES.map((q) => ({
    value: q.id,
    label: q.label,
    disabled: !cameraSupports(camera, q),
  }));

  const controls = (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.controls, landscape && styles.controlsLandscape]}
      showsVerticalScrollIndicator={false}
    >
      <Address status={status} paused={paused} configuredKbps={quality.bitrate / 1000} />
      {error ? <Notice icon="alert-circle" tone={color.live} text={error} /> : null}
      {status?.thermal === 'serious' || status?.thermal === 'critical' ? (
        <Notice
          icon="thermometer-outline"
          tone={color.warn}
          text="El iPhone está caliente. Baja a 1080p · 30 o quítale la funda para evitar cortes."
        />
      ) : null}
      <ChipGroup
        title="Cámara"
        options={cameraOptions}
        value={settings.cameraId ?? ''}
        onChange={(cameraId) => change({ cameraId })}
      />
      <ChipGroup
        title="Calidad"
        options={qualityOptions}
        value={settings.quality}
        onChange={(id) => change({ quality: id as Settings['quality'] })}
      />
      <ChipGroup
        title="Micrófono"
        options={micOptions}
        value={settings.microphoneId ?? AUTO_MIC}
        onChange={(id) => change({ microphoneId: id === AUTO_MIC ? null : id })}
      />
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.flex, landscape && styles.row]}>
        <View style={landscape ? styles.previewLandscape : undefined}>
          <View style={styles.preview}>
            {paused ? (
              <View style={[styles.flex, styles.center]}>
                <Ionicons name="pause" size={32} color={color.textMuted} />
              </View>
            ) : (
              <CameraPreview style={StyleSheet.absoluteFill} />
            )}
            <StatusPill status={status} paused={paused} />
          </View>
          {!landscape ? (
            <Text style={[font.caption, styles.hint]}>
              Pon el iPhone en horizontal: el PC recibe la imagen en 16:9.
            </Text>
          ) : null}
        </View>
        <View style={styles.flex}>
          {controls}
          <View style={[styles.actions, landscape && styles.actionsLandscape]}>
            <Pressable
              style={({ pressed }) => [styles.primary, styles.flex, pressed && styles.pressed]}
              onPress={togglePause}
            >
              <Ionicons name={paused ? 'play' : 'pause'} size={18} color={color.accentText} />
              <Text style={styles.primaryLabel}>{paused ? 'Transmitir' : 'Pausar'}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Atenuar pantalla"
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              onPress={() => toggleDim(true)}
            >
              <Ionicons name="moon-outline" size={18} color={color.text} />
              <Text style={styles.secondaryLabel}>Atenuar</Text>
            </Pressable>
          </View>
        </View>
      </View>
      {dimmed ? (
        <Pressable style={styles.dim} onPress={() => toggleDim(false)}>
          <Text style={[font.caption, { color: color.textFaint }]}>Toca para encender la pantalla</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

function Address({
  status,
  paused,
  configuredKbps,
}: {
  status: StreamStatus | null;
  paused: boolean;
  configuredKbps: number;
}) {
  const ip = status?.ip ?? LanCam.getLocalAddress();
  if (!ip) {
    return <Notice icon="wifi-outline" tone={color.warn} text="Conecta el iPhone al mismo Wi-Fi del PC." />;
  }
  const streaming = status?.state === 'streaming' && !paused;
  return (
    <View style={styles.address}>
      <Text style={font.section}>{streaming ? 'Conectado al PC' : 'Dirección para el PC'}</Text>
      <Text style={font.mono} selectable>
        {streaming ? status?.client : `${ip}:${status?.port ?? PORT}`}
      </Text>
      <Text style={font.caption}>
        {streaming
          ? `${status?.fps ?? 0} fps · ${formatMbps(status?.kbps ?? 0)}${
              status && status.targetKbps < configuredKbps ? ' · Wi-Fi lento, bajé la calidad' : ''
            }`
          : 'En el mismo Wi-Fi, el PC encuentra este iPhone solo.'}
      </Text>
    </View>
  );
}

function StatusPill({ status, paused }: { status: StreamStatus | null; paused: boolean }) {
  const streaming = status?.state === 'streaming' && !paused;
  const label = paused ? 'En pausa' : streaming ? 'En vivo' : 'Esperando al PC';
  const dot = paused ? color.textFaint : streaming ? color.live : color.ok;
  return (
    <View style={styles.pill}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

function Notice({ icon, tone, text }: { icon: 'alert-circle' | 'thermometer-outline' | 'wifi-outline'; tone: string; text: string }) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={18} color={tone} />
      <Text style={[font.caption, styles.flex, { color: color.text }]}>{text}</Text>
    </View>
  );
}

function sortCameras(cameras: Camera[]): Camera[] {
  const rank = { back: 0, front: 1, external: 2 } as const;
  return [...cameras].sort((a, b) => rank[a.position] - rank[b.position]);
}

function micIcon(m: Microphone): ChipOption['icon'] {
  switch (m.kind) {
    case 'bluetooth':
      return 'bluetooth';
    case 'wired':
      return 'headset-outline';
    case 'usb':
      return 'hardware-chip-outline';
    default:
      return 'mic-outline';
  }
}

function formatMbps(kbps: number): string {
  return `${(kbps / 1000).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mbps`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: space.lg, paddingHorizontal: space.lg },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  centerText: { textAlign: 'center' },
  previewLandscape: { flex: 1.4, justifyContent: 'center' },
  preview: {
    aspectRatio: 16 / 9,
    width: '100%',
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  hint: { paddingHorizontal: space.lg, paddingTop: space.sm },
  controls: { padding: space.lg, gap: space.xl },
  controlsLandscape: { paddingHorizontal: 0 },
  address: { gap: space.xs },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  actionsLandscape: { paddingHorizontal: 0 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    height: 50,
    paddingHorizontal: space.xl,
    borderRadius: radius.md,
    backgroundColor: color.accent,
  },
  primaryLabel: { color: color.accentText, fontSize: 17, fontWeight: '600' },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: color.surfaceHigh,
  },
  secondaryLabel: { color: color.text, fontSize: 17, fontWeight: '500' },
  pressed: { opacity: 0.7 },
  pill: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillLabel: { color: '#fff', fontSize: 13, fontWeight: '600' },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: space.xxl * 2,
  },
});
