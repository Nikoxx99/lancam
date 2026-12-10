import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent, useEventListener } from 'expo';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  CameraPreview,
  LanCam,
  type Camera,
  type Microphone,
  type StreamOptions,
  type StreamStatus,
} from '../modules/lancam-stream';
import { PrimaryButton, RoundButton, SettingPill, ShutterButton, type IconName } from './components/Buttons';
import { LensBar } from './components/LensBar';
import { Notice } from './components/Notice';
import { OptionRow, Sheet } from './components/Sheet';
import { GlassTag, StatusPill, type LiveState } from './components/StatusPill';
import { defaultCamera, lensOptions } from './lenses';
import { cameraSupports, QUALITIES, qualityById } from './quality';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './settings';
import { color, radius, space, type, useLayout } from './theme';

const PORT = 8547;

type Phase = 'loading' | 'denied' | 'ready';
type SheetId = 'quality' | 'mic' | 'help' | null;

export function StreamScreen() {
  const layout = useLayout();
  const [phase, setPhase] = useState<Phase>('loading');
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [microphones, setMicrophones] = useState<Microphone[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [paused, setPaused] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  const [sheet, setSheet] = useState<SheetId>(null);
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
      const [cams, mics, saved] = await Promise.all([LanCam.getCameras(), LanCam.getMicrophones(), loadSettings()]);
      setCameras(cams);
      setMicrophones(mics);
      setSettings({
        ...saved,
        cameraId: cams.some((c) => c.id === saved.cameraId) ? saved.cameraId : (defaultCamera(cams)?.id ?? null),
        microphoneId: mics.some((m) => m.id === saved.microphoneId) ? saved.microphoneId : null,
      });
      setPhase('ready');
    })().catch((e: Error) => setError(e.message));
  }, []);

  const camera = cameras.find((c) => c.id === settings.cameraId);
  const quality = qualityById(settings.quality);
  const microphone = microphones.find((m) => m.id === settings.microphoneId);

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
      <View style={[styles.screen, styles.center, { padding: space.xxl }]}>
        <Ionicons name="videocam-off-outline" size={44} color={color.textSecondary} />
        <Text style={[type.title, styles.centerText]}>Activa la cámara y el micrófono</Text>
        <Text style={[type.callout, styles.centerText]}>LanCam los necesita para transmitir al PC.</Text>
        <PrimaryButton icon="settings-outline" label="Abrir Ajustes" onPress={() => Linking.openSettings()} />
      </View>
    );
  }

  if (phase === 'loading') {
    return (
      <View style={[styles.screen, styles.center, { padding: space.xxl }]}>
        {error ? (
          <Notice icon="alert-circle" tone={color.live} text={`No pude abrir la cámara: ${error}`} />
        ) : (
          <ActivityIndicator color={color.text} />
        )}
      </View>
    );
  }

  const ip = status?.ip ?? LanCam.getLocalAddress();
  const address = ip ? `${ip}:${status?.port ?? PORT}` : null;
  const live: LiveState = paused ? 'paused' : status?.state === 'streaming' ? 'live' : ip ? 'waiting' : 'offline';
  const throttled = live === 'live' && !!status && status.targetKbps < quality.bitrate / 1000;
  const metrics = live === 'live' && status ? `${status.fps} fps · ${formatMbps(status.kbps)}` : null;
  const hot = status?.thermal === 'serious' || status?.thermal === 'critical';

  const notices = (
    <>
      {error ? <Notice glass={layout.landscape} icon="alert-circle" tone={color.live} text={error} /> : null}
      {live === 'offline' ? (
        <Notice glass={layout.landscape} icon="wifi-outline" tone={color.warn} text="Conecta el iPhone al mismo Wi-Fi del PC." />
      ) : null}
      {hot ? (
        <Notice
          glass={layout.landscape}
          icon="thermometer-outline"
          tone={color.warn}
          text="El iPhone está caliente. Baja a 1080p · 30 o quítale la funda."
        />
      ) : null}
      {throttled ? (
        <Notice glass={layout.landscape} icon="speedometer-outline" tone={color.warn} text="Wi-Fi lento: bajé la calidad para no atrasarme." />
      ) : null}
    </>
  );

  const lenses = lensOptions(cameras, settings.cameraId);
  const lensCaption = lenses.find((l) => l.camera.id === settings.cameraId)?.caption ?? camera?.name ?? '';
  const lensBar = <LensBar options={lenses} value={settings.cameraId} onChange={(cameraId) => change({ cameraId })} />;
  const qualityPill = (
    <SettingPill
      glass={layout.landscape}
      icon="film-outline"
      label="Calidad"
      value={quality.label}
      onPress={() => setSheet('quality')}
    />
  );
  const micPill = (
    <SettingPill
      glass={layout.landscape}
      icon={microphone ? micIcon(microphone) : 'mic-outline'}
      label="Micrófono"
      value={microphone?.name ?? 'Automático'}
      onPress={() => setSheet('mic')}
    />
  );
  const viewfinder = (
    <View style={styles.viewfinder}>
      {paused ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Ionicons name="pause" size={30} color={color.textTertiary} />
        </View>
      ) : (
        <CameraPreview style={StyleSheet.absoluteFill} />
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      {layout.landscape ? (
        <Landscape
          viewfinder={viewfinder}
          live={live}
          title={connectionTitle(live, status)}
          detail={live === 'live' ? metrics : address}
          notices={notices}
          lensCaption={lensCaption}
          lensBar={lensBar}
          qualityPill={qualityPill}
          micPill={micPill}
          paused={paused}
          onShutter={togglePause}
          onDim={() => toggleDim(true)}
          onHelp={() => setSheet('help')}
        />
      ) : (
        <Portrait
          viewfinder={viewfinder}
          live={live}
          metrics={metrics}
          title={connectionTitle(live, status)}
          detail={connectionDetail(live)}
          address={live === 'waiting' ? address : null}
          notices={notices}
          lensCaption={lensCaption}
          lensBar={lensBar}
          qualityPill={qualityPill}
          micPill={micPill}
          paused={paused}
          onShutter={togglePause}
          onDim={() => toggleDim(true)}
          onHelp={() => setSheet('help')}
        />
      )}

      <Sheet visible={sheet === 'quality'} title="Calidad" onClose={() => setSheet(null)}>
        {QUALITIES.map((q) => {
          const supported = cameraSupports(camera, q);
          return (
            <OptionRow
              key={q.id}
              icon={q.fps > 30 ? 'flash-outline' : 'film-outline'}
              title={`${q.label} fps`}
              detail={supported ? q.detail : 'Esta cámara no la soporta.'}
              selected={q.id === settings.quality}
              disabled={!supported}
              onPress={() => {
                change({ quality: q.id });
                setSheet(null);
              }}
            />
          );
        })}
      </Sheet>

      <Sheet visible={sheet === 'mic'} title="Micrófono" onClose={() => setSheet(null)}>
        <OptionRow
          icon="sparkles-outline"
          title="Automático"
          detail="Usa el micrófono que conectes: AirPods, inalámbricos o de cable."
          selected={!settings.microphoneId}
          onPress={() => {
            change({ microphoneId: null });
            setSheet(null);
          }}
        />
        {microphones.map((m) => (
          <OptionRow
            key={m.id}
            icon={micIcon(m)}
            title={m.name}
            detail={micDetail(m)}
            selected={m.id === settings.microphoneId}
            onPress={() => {
              change({ microphoneId: m.id });
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet visible={sheet === 'help'} title="Conectar con el PC" onClose={() => setSheet(null)}>
        <View style={styles.steps}>
          <Step n={1} text="El iPhone y el PC en el mismo Wi-Fi." />
          <Step n={2} text="En OBS, agrega la fuente iPhone (LanCam). Encuentra este iPhone sola." />
          <Step n={3} text="Para Zoom, Meet o Teams, pulsa Iniciar cámara virtual en OBS." />
        </View>
        {address ? (
          <View style={styles.addressRow}>
            <Text style={type.footnote}>Si OBS no lo encuentra, escribe esta IP</Text>
            <Text style={type.mono} selectable>
              {address}
            </Text>
          </View>
        ) : null}
      </Sheet>

      {dimmed ? (
        <Pressable style={styles.dim} onPress={() => toggleDim(false)} accessibilityLabel="Encender la pantalla">
          <Text style={[type.footnote, { color: color.textTertiary }]}>Toca para encender la pantalla</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type LayoutProps = {
  viewfinder: ReactNode;
  live: LiveState;
  title: string;
  notices: ReactNode;
  lensCaption: string;
  lensBar: ReactNode;
  qualityPill: ReactNode;
  micPill: ReactNode;
  paused: boolean;
  onShutter: () => void;
  onDim: () => void;
  onHelp: () => void;
};

/** Portrait: framed 16:9 viewfinder on top, connection in the middle, camera controls at thumb reach. */
function Portrait(props: LayoutProps & { metrics: string | null; detail: string; address: string | null }) {
  const { insets } = useLayout();
  return (
    <View style={[styles.flex, { paddingTop: insets.top }]}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.stage} showsVerticalScrollIndicator={false}>
      <View style={styles.frame}>
        {props.viewfinder}
        <View style={styles.overlayTop} pointerEvents="none">
          <StatusPill state={props.live} />
          {props.metrics ? <GlassTag>{props.metrics}</GlassTag> : null}
        </View>
        <View style={styles.overlayBottom} pointerEvents="none">
          <Ionicons name="phone-landscape-outline" size={14} color={color.textSecondary} />
          <Text style={[type.micro, { color: color.textSecondary }]}>El PC recibe 16:9</Text>
        </View>
      </View>

      <View style={styles.info}>
        <Text style={[type.title, styles.centerText]}>{props.title}</Text>
        <Text style={[type.callout, styles.centerText]}>{props.detail}</Text>
        {props.address ? (
          <Pressable onPress={props.onHelp} style={styles.addressChip} accessibilityRole="button">
            <Ionicons name="wifi" size={14} color={color.textSecondary} />
            <Text style={type.mono} selectable>
              {props.address}
            </Text>
          </Pressable>
        ) : null}
        {props.notices}
      </View>
      </ScrollView>

      <View style={[styles.dock, { paddingBottom: insets.bottom + space.md }]}>
        <Text style={[type.footnote, styles.centerText]} numberOfLines={1}>
          {props.lensCaption}
        </Text>
        {props.lensBar}
        <View style={styles.pills}>
          {props.qualityPill}
          {props.micPill}
        </View>
        <View style={styles.shutterRow}>
          <RoundButton icon="moon-outline" label="Atenuar" onPress={props.onDim} />
          <ShutterButton active={!props.paused} onPress={props.onShutter} />
          <RoundButton icon="help-circle-outline" label="Conectar" onPress={props.onHelp} />
        </View>
      </View>
    </View>
  );
}

const RAIL_WIDTH = 104;

/**
 * Landscape, like the iOS camera: the 16:9 viewfinder as large as the screen allows, status and
 * settings floating over it, and the shutter rail in the black band on the side.
 */
function Landscape(props: LayoutProps & { detail: string | null }) {
  const { insets, width, height } = useLayout();
  const rightInset = Math.max(insets.right, space.sm);
  const leftInset = Math.max(insets.left, space.md);
  const available = width - leftInset - rightInset - RAIL_WIDTH;
  const frameWidth = Math.min(available, ((height - insets.top - insets.bottom) * 16) / 9);
  const edge = space.md;
  return (
    <View style={[styles.flex, styles.landscapeRow, { paddingLeft: leftInset, paddingRight: rightInset }]}>
      <View style={styles.landscapeStage}>
        <View style={[styles.frameLandscape, { width: frameWidth }]}>
          {props.viewfinder}

          <View style={[styles.cornerTopLeft, { top: edge, left: edge }]}>
            <StatusPill state={props.live} />
            <View style={styles.glassCard}>
              <Text style={type.headline} numberOfLines={1}>
                {props.title}
              </Text>
              {props.detail ? (
                <Text style={[type.metric, { color: color.textSecondary }]} numberOfLines={1} selectable>
                  {props.detail}
                </Text>
              ) : null}
            </View>
            {props.notices}
          </View>

          <View style={[styles.bottomBar, { left: edge, right: edge, bottom: edge }]}>
            <View style={styles.pillsLandscape}>
              {props.qualityPill}
              {props.micPill}
            </View>
            <View style={styles.lensLandscape}>
              <Text style={[type.micro, styles.lensCaption]} numberOfLines={1}>
                {props.lensCaption}
              </Text>
              {props.lensBar}
            </View>
          </View>
        </View>
      </View>

      <View style={[styles.rail, { width: RAIL_WIDTH }]}>
        <RoundButton showLabel={false} icon="help-circle-outline" label="Conectar" onPress={props.onHelp} />
        <ShutterButton active={!props.paused} onPress={props.onShutter} />
        <RoundButton showLabel={false} icon="moon-outline" label="Atenuar" onPress={props.onDim} />
      </View>
    </View>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepNumber}>
        <Text style={type.label}>{n}</Text>
      </View>
      <Text style={[type.body, styles.flex]}>{text}</Text>
    </View>
  );
}

function connectionTitle(live: LiveState, status: StreamStatus | null): string {
  switch (live) {
    case 'live':
      return status?.client ? `Transmitiendo a ${status.client}` : 'Transmitiendo';
    case 'waiting':
      return 'Esperando al PC';
    case 'paused':
      return 'El PC no recibe nada';
    default:
      return 'Conecta el Wi-Fi';
  }
}

function connectionDetail(live: LiveState): string {
  switch (live) {
    case 'live':
      return 'Cambia de lente, calidad o micrófono sin cortar la transmisión.';
    case 'waiting':
      return 'Abre OBS y agrega la fuente iPhone (LanCam). Encuentra este iPhone sola.';
    case 'paused':
      return 'Imagen y sonido detenidos. Toca el botón rojo para seguir.';
    default:
      return 'LanCam transmite por la red local, en la misma red del PC.';
  }
}

function micIcon(m: Microphone): IconName {
  switch (m.kind) {
    case 'bluetooth':
      return 'bluetooth';
    case 'wired':
      return 'headset-outline';
    case 'usb':
      return 'radio-outline';
    default:
      return 'mic-outline';
  }
}

function micDetail(m: Microphone): string {
  switch (m.kind) {
    case 'builtIn':
      return 'Micrófono del iPhone';
    case 'bluetooth':
      return 'Bluetooth';
    case 'wired':
      return 'De cable';
    case 'usb':
      return 'USB o inalámbrico con receptor';
    default:
      return 'Externo';
  }
}

function formatMbps(kbps: number): string {
  return `${(kbps / 1000).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mbps`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.md },
  centerText: { textAlign: 'center' },
  viewfinder: { flex: 1, backgroundColor: '#0A0A0B', overflow: 'hidden' },

  // Portrait
  stage: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.lg,
    gap: space.xl,
  },
  frame: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    aspectRatio: 16 / 9,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: '#0A0A0B',
  },
  overlayTop: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    right: space.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  overlayBottom: {
    position: 'absolute',
    bottom: space.md,
    left: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  info: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
    gap: space.sm,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  addressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  dock: { gap: space.md, paddingTop: space.sm, paddingHorizontal: space.lg },
  pills: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, flexWrap: 'wrap' },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    marginTop: space.xs,
  },

  // Landscape
  landscapeRow: { flexDirection: 'row' },
  landscapeStage: { flex: 1, justifyContent: 'center', alignItems: 'flex-end' },
  frameLandscape: { aspectRatio: 16 / 9, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#0A0A0B' },
  cornerTopLeft: { position: 'absolute', gap: space.sm, maxWidth: 340 },
  glassCard: {
    alignSelf: 'flex-start',
    maxWidth: 340,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: color.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.glassLine,
    gap: space.xxs,
  },
  rail: { justifyContent: 'center', alignItems: 'center', gap: space.xxl },
  bottomBar: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  pillsLandscape: { gap: space.sm, alignItems: 'flex-start' },
  lensLandscape: { alignItems: 'center', gap: space.xs },
  lensCaption: { color: color.text, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },

  // Help sheet
  steps: { gap: space.md, paddingVertical: space.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.control,
  },
  addressRow: {
    gap: space.xs,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: color.control,
  },

  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: space.xxxl * 2,
  },
});
