import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent } from 'expo';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LanCam, type StreamStatus } from '../../modules/lancam-stream';
import { color, radius, size, space, type } from '../theme';
import { ConnectionDetails, metrics } from './StreamOptions';
import { Notice } from './Notice';

function duration(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function Timer() {
  const [start] = useState(Date.now);
  // The native status event already refreshes this subtree once a second.
  return (
    <Text style={type.mono} maxFontSizeMultiplier={1.15}>
      {duration(Math.max(0, Math.floor((Date.now() - start) / 1000)))}
    </Text>
  );
}

/** Keep the native status heartbeat out of the camera, controls and settings tree. */
export function Connection({
  paused,
  bitrate,
  error,
  locked,
  retry,
}: {
  paused: boolean;
  bitrate: number;
  error: string | null;
  locked: boolean;
  retry: () => void;
}) {
  const [details, setDetails] = useState(false);
  const status = useEvent(LanCam, 'onStatus') as StreamStatus | null;
  const live = !paused && status?.state === 'streaming';
  const offline = !paused && !!status && !live && !status.ip;
  const hot = !paused && (status?.thermal === 'serious' || status?.thermal === 'critical');
  const throttled = live && status.targetKbps < bitrate / 1000;
  const label =
    error && !live ? 'Error' : paused ? 'En pausa' : live ? 'En vivo' : offline ? 'Sin Wi-Fi' : 'Esperando al PC';
  const tone = error
    ? color.live
    : paused
      ? color.textSecondary
      : live
        ? color.live
        : offline
          ? color.warn
          : color.accent;
  return (
    <View style={styles.column}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}. Ver conexión`}
        disabled={locked}
        onPress={() => setDetails(true)}
        style={styles.badge}
      >
        <View style={[styles.dot, { backgroundColor: tone }]} />
        <Text style={type.label} maxFontSizeMultiplier={1.15}>
          {label}
        </Text>
        {live && <Timer key={status.client} />}
        <Ionicons name={locked ? 'lock-closed' : 'chevron-forward'} size={14} color={color.textSecondary} />
      </Pressable>
      {details && <ConnectionDetails close={() => setDetails(false)} paused={paused} status={status} />}
      {live && !error && !hot && !throttled && (
        <Text numberOfLines={1} style={[type.metric, styles.metrics]}>
          {metrics(status)}
        </Text>
      )}
      {error ? (
        <Pressable accessibilityRole="button" disabled={locked} onPress={retry}>
          <Notice glass icon="refresh" tone={color.live} text={`${error} Toca para reintentar.`} />
        </Pressable>
      ) : hot ? (
        <Notice
          glass
          icon="thermometer-outline"
          tone={color.warn}
          text="Temperatura alta. Atenúa la pantalla o baja la calidad."
        />
      ) : throttled ? (
        <Notice glass icon="speedometer-outline" tone={color.warn} text="Red lenta. LanCam redujo la tasa de video." />
      ) : offline ? (
        <Notice glass icon="wifi-outline" tone={color.warn} text="Conecta el iPhone a la red del PC." />
      ) : !paused && !live && !locked ? (
        <Text style={[type.footnote, styles.hint]}>En OBS, agrega la fuente iPhone (LanCam).</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, gap: space.sm, alignItems: 'flex-start' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: size.control,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.glass,
    borderWidth: 1,
    borderColor: color.glassLine,
  },
  dot: { width: space.sm, height: space.sm, borderRadius: radius.pill },
  metrics: { paddingLeft: space.md },
  hint: { paddingHorizontal: space.sm, color: color.text },
});
