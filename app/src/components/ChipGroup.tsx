import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, radius, space } from '../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type ChipOption = {
  value: string;
  label: string;
  icon?: IconName;
  disabled?: boolean;
};

type Props = {
  title: string;
  options: ChipOption[];
  value: string;
  onChange: (value: string) => void;
};

/** Single-choice wrapping chips: every option stays visible. Meant for short lists (up to ~7 options). */
export function ChipGroup({ title, options, value, onChange }: Props) {
  return (
    <View style={styles.group}>
      <Text style={font.section}>{title}</Text>
      <View style={styles.row}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: option.disabled }}
              disabled={option.disabled}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                option.disabled && styles.chipDisabled,
                pressed && !selected && styles.chipPressed,
              ]}
            >
              {option.icon ? (
                <Ionicons
                  name={option.icon}
                  size={16}
                  color={selected ? color.accentText : color.textMuted}
                />
              ) : null}
              <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    height: 38,
    maxWidth: '100%',
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    backgroundColor: color.surfaceHigh,
  },
  chipSelected: { backgroundColor: color.accent },
  chipDisabled: { opacity: 0.35 },
  chipPressed: { backgroundColor: color.border },
  label: { fontSize: 15, color: color.text, flexShrink: 1 },
  labelSelected: { color: color.accentText, fontWeight: '600' },
});
