import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent } from 'expo';
import { StyleSheet, Text, View } from 'react-native';

import { LanCam, type StreamStatus } from '../../modules/lancam-stream';
import { useLanguage } from '../language';
import { color, radius, space, type } from '../theme';

const LOW = 20;
const CRITICAL = 10;

/** Charge level drawn like the iOS status bar, which the full-screen viewfinder hides or crowds out. */
export function Battery({ status }: { status: StreamStatus | null }) {
  const { t, language } = useLanguage();
  if (!status || status.state === 'stopped' || status.battery === undefined) return null;
  const { battery, charging } = status;
  const tone = charging
    ? color.accent
    : battery <= CRITICAL
      ? color.live
      : battery <= LOW
        ? color.warn
        : color.text;
  const level = language === 'es' ? `${battery}\u00A0%` : `${battery}%`;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${t.battery}: ${level}${charging ? `, ${t.charging}` : ''}`}
      style={styles.row}
    >
      <View style={styles.cell}>
        <View style={styles.shell}>
          <View style={[styles.charge, { width: `${Math.max(battery, 6)}%`, backgroundColor: tone }]} />
        </View>
        <View style={styles.cap} />
      </View>
      {charging && <Ionicons name="flash" size={12} color={tone} />}
      <Text style={[type.metric, { color: tone }]} maxFontSizeMultiplier={1.15}>
        {level}
      </Text>
    </View>
  );
}

/** For the dimmed screen, which sits outside the connection subtree that already follows the heartbeat. */
export function LiveBattery() {
  const status = useEvent(LanCam, 'onStatus') as StreamStatus | null;
  return (
    <View style={styles.slot}>
      <Battery status={status} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  cell: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  shell: {
    width: 24,
    height: 12,
    padding: 1,
    borderWidth: 1,
    borderRadius: space.xs,
    borderColor: color.textSecondary,
  },
  charge: { height: '100%', borderRadius: space.xxs },
  cap: { width: 2, height: 4, borderRadius: radius.pill, backgroundColor: color.textSecondary },
  // Holds its height until the first heartbeat arrives so the hint above doesn't jump.
  slot: { height: type.metric.lineHeight, marginTop: space.md },
});
