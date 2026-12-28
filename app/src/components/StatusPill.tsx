import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent } from 'expo';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LanCam, type StreamStatus } from '../../modules/lancam-stream';
import { streamError, useLanguage } from '../language';
import { color, radius, size, space, type } from '../theme';
import { Battery } from './Battery';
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
  const { t, language } = useLanguage();
  const [details, setDetails] = useState(false);
  const status = useEvent(LanCam, 'onStatus') as StreamStatus | null;
  const live = !paused && status?.state === 'streaming';
  const offline = !paused && !!status && !live && !status.ip;
  const hot = !paused && (status?.thermal === 'serious' || status?.thermal === 'critical');
  const throttled = live && status.targetKbps < bitrate / 1000;
  const label = error && !live ? t.error : paused ? t.paused : live ? t.live : offline ? t.offline : t.waiting;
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
        accessibilityLabel={`${label}. ${t.connection}`}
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
      {!paused && status && (
        <View style={styles.metrics}>
          <Battery status={status} />
          {live && !error && !hot && !throttled && (
            <Text numberOfLines={1} style={type.metric}>
              {metrics(status, language)}
            </Text>
          )}
        </View>
      )}
      {error ? (
        <Pressable accessibilityRole="button" disabled={locked} onPress={retry}>
          <Notice glass icon="refresh" tone={color.live} text={`${streamError(error, t)} ${t.tapRetry}`} />
        </Pressable>
      ) : hot ? (
        <Notice glass icon="thermometer-outline" tone={color.warn} text={t.hot} />
      ) : throttled ? (
        <Notice glass icon="speedometer-outline" tone={color.warn} text={t.slow} />
      ) : offline ? (
        <Notice glass icon="wifi-outline" tone={color.warn} text={t.network} />
      ) : !paused && !live && !locked ? (
        <Text style={[type.footnote, styles.hint]}>{t.hint}</Text>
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
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.lg,
    rowGap: space.xs,
    paddingLeft: space.md,
  },
  hint: { paddingHorizontal: space.sm, color: color.text },
});
