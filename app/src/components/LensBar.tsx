import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { LensOption } from '../lenses';
import { color, radius, size, space, type } from '../theme';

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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} bounces={false}>
        {options.map(({ camera, caption, short }) => {
          const selected = camera.id === value;
          return (
            <Pressable
              key={camera.id}
              accessibilityRole="radio"
              accessibilityLabel={caption}
              accessibilityState={{ selected }}
              onPress={() => onChange(camera.id)}
              style={styles.lens}
            >
              <View style={[styles.face, selected && styles.selected]}>
                <Text style={[type.label, selected && styles.active]}>{short}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    maxWidth: '100%',
    alignSelf: 'center',
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: color.glass,
    borderWidth: 1,
    borderColor: color.glassLine,
  },
  lens: { minWidth: size.control, minHeight: size.control, justifyContent: 'center', padding: space.xs },
  face: {
    paddingHorizontal: space.sm,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.pill,
  },
  selected: { backgroundColor: color.accent },
  active: { color: color.onAccent },
});
