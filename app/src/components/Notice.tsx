import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { color, radius, space, type } from '../theme';
import type { IconName } from './Buttons';

/** One-line problem with what to do about it. `glass` when drawn over the camera image. */
export function Notice({ icon, tone, text, glass }: { icon: IconName; tone: string; text: string; glass?: boolean }) {
  return (
    <View style={[styles.notice, glass && styles.glass]}>
      <Ionicons name={icon} size={16} color={tone} />
      <Text style={[type.footnote, styles.text]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  glass: { backgroundColor: color.glass, borderWidth: StyleSheet.hairlineWidth, borderColor: color.glassLine },
  text: { flex: 1, color: color.text },
});
