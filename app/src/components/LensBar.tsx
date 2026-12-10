import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LensOption } from '../lenses';
import { color, radius, space, type } from '../theme';

/** Lens switcher in a translucent capsule, like the zoom buttons of the iOS camera. */
export function LensBar({
  options,
  value,
  onChange,
}: {
  options: LensOption[];
  value: string | null;
  onChange: (cameraId: string) => void;
}) {
  if (options.length < 2) return null;
  return (
    <View style={styles.bar} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.camera.id === value;
        return (
          <Pressable
            key={option.camera.id}
            accessibilityRole="radio"
            accessibilityLabel={option.caption}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.camera.id)}
            hitSlop={4}
            style={[styles.lens, selected && styles.selected]}
          >
            {option.kind === 'front' ? (
              <Ionicons name="camera-reverse-outline" size={18} color={selected ? color.highlight : color.text} />
            ) : (
              <Text style={[type.micro, styles.short, selected && styles.shortSelected]}>{option.short}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: color.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.glassLine,
  },
  lens: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: { backgroundColor: 'rgba(255,255,255,0.12)' },
  short: { fontSize: 12 },
  shortSelected: { color: color.highlight, fontSize: 13 },
});
