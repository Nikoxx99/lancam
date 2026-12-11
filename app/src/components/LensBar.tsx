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
      <ScrollView
        horizontal
        style={styles.scroller}
        showsHorizontalScrollIndicator={false}
        bounces={false}
        contentInsetAdjustmentBehavior="never"
      >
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
                <Text numberOfLines={1} maxFontSizeMultiplier={2} style={[type.label, selected && styles.active]}>
                  {short}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const border = 1;
const styles = StyleSheet.create({
  bar: {
    // A horizontal ScrollView grows by default. Keep a single row even while iOS remeasures on rotation.
    height: size.control + 2 * border,
    flexShrink: 0,
    maxWidth: '100%',
    alignSelf: 'center',
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: color.glass,
    borderWidth: border,
    borderColor: color.glassLine,
  },
  scroller: { flexGrow: 0, height: size.control },
  lens: { minWidth: size.control, height: size.control, justifyContent: 'center', padding: space.xs },
  face: {
    paddingHorizontal: space.sm,
    height: size.control - 2 * space.xs,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.pill,
  },
  selected: { backgroundColor: color.accent },
  active: { color: color.onAccent },
});
