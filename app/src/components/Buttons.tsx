import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '../language';
import { color, radius, size, space, type } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
type Action = { icon: IconName; label: string; onPress: () => void };

export function RoundButton({
  icon,
  label,
  onPress,
  selected,
  small,
}: Action & { selected?: boolean; small?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.round, small && styles.small, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={small ? 21 : 25} color={selected ? color.accent : color.text} />
    </Pressable>
  );
}

export function ShutterButton({ paused, onPress }: { paused: boolean; onPress: () => void }) {
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={paused ? t.resume : t.pause}
      onPress={onPress}
      style={({ pressed }) => [styles.ring, pressed && styles.pressed]}
    >
      <View style={[styles.shutter, paused && styles.resume]}>
        <Ionicons name={paused ? 'play' : 'pause'} size={32} color={color.onAccent} />
      </View>
    </Pressable>
  );
}

export function SettingButton({ icon, value, label, onPress }: Action & { value: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.setting, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={18} color={color.accent} />
      <Text style={[type.label, styles.value]} numberOfLines={1}>
        {value}
      </Text>
      <Ionicons name="chevron-down" size={13} color={color.textSecondary} />
    </Pressable>
  );
}

export function PrimaryButton({ icon, label, onPress }: Action) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={18} color={color.onAccent} />
      <Text style={[type.headline, { color: color.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.glass,
    borderWidth: 1,
    borderColor: color.glassLine,
  },
  small: { width: size.control, height: size.control },
  pressed: { opacity: 0.68, transform: [{ scale: 0.96 }] },
  ring: {
    width: size.shutter,
    height: size.shutter,
    padding: space.xs,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: color.text,
    backgroundColor: color.glass,
  },
  shutter: {
    flex: 1,
    borderRadius: radius.pill,
    backgroundColor: color.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resume: { backgroundColor: color.accent },
  setting: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: size.control,
    paddingHorizontal: space.sm,
  },
  value: { flexShrink: 1, fontVariant: ['tabular-nums'] },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: size.controlLarge,
    paddingHorizontal: space.xl,
    borderRadius: radius.md,
    backgroundColor: color.accent,
  },
});
