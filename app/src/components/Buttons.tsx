import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, radius, size, space, type } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Round icon button with a short label underneath. `glass` is for controls drawn over the
 * camera image; the default sits on the black background.
 */
export function RoundButton({
  icon,
  label,
  onPress,
  glass,
  showLabel = true,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  glass?: boolean;
  showLabel?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={styles.roundWrap}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.round, glass && styles.glass, pressed && styles.roundPressed]}>
            <Ionicons name={icon} size={20} color={color.text} />
          </View>
          {showLabel ? <Text style={[type.micro, styles.roundLabel]}>{label}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * Pause / resume, shaped like a record button: a red dot means "start sending", a red square
 * means "stop sending".
 */
export function ShutterButton({ active, onPress }: { active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? 'Pausar la transmisión' : 'Transmitir'}
      onPress={onPress}
      hitSlop={6}
    >
      {({ pressed }) => (
        <View style={[styles.shutter, pressed && styles.shutterPressed]}>
          <View style={active ? styles.stop : styles.record} />
        </View>
      )}
    </Pressable>
  );
}

/** Compact value selector: icon, current value and a chevron. Opens a sheet with the options. */
export function SettingPill({
  icon,
  value,
  label,
  onPress,
  glass,
}: {
  icon: IconName;
  value: string;
  label: string;
  onPress: () => void;
  glass?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} hitSlop={4}>
      {({ pressed }) => (
        <View style={[styles.setting, glass && styles.glass, pressed && styles.roundPressed]}>
          <Ionicons name={icon} size={15} color={color.textSecondary} />
          <Text style={[type.label, styles.settingValue]} numberOfLines={1}>
            {value}
          </Text>
          <Ionicons name="chevron-down" size={13} color={color.textTertiary} />
        </View>
      )}
    </Pressable>
  );
}

/** Full-width filled button, for the few screens that need one clear action. */
export function PrimaryButton({ icon, label, onPress }: { icon?: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {({ pressed }) => (
        <View style={[styles.primary, pressed && { opacity: 0.8 }]}>
          {icon ? <Ionicons name={icon} size={18} color={color.onAccent} /> : null}
          <Text style={[type.headline, { color: color.onAccent }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  roundWrap: { alignItems: 'center', gap: space.xs + 2, minWidth: 56 },
  round: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.control,
  },
  glass: {
    backgroundColor: color.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.glassLine,
  },
  roundPressed: { backgroundColor: color.controlPressed },
  roundLabel: { color: color.textSecondary },
  shutter: {
    width: size.shutter,
    height: size.shutter,
    borderRadius: size.shutter / 2,
    borderWidth: 4,
    borderColor: color.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  record: { width: size.shutter - 16, height: size.shutter - 16, borderRadius: radius.pill, backgroundColor: color.live },
  stop: { width: 28, height: 28, borderRadius: 7, backgroundColor: color.live },
  setting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    height: size.pill,
    maxWidth: 220,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.control,
  },
  settingValue: { flexShrink: 1 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    height: 50,
    paddingHorizontal: space.xxl,
    borderRadius: radius.md,
    backgroundColor: color.accent,
  },
});
