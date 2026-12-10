import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { color, radius, size, space, type } from '../theme';

export type LiveState = 'live' | 'waiting' | 'paused' | 'offline';

const LABEL: Record<LiveState, string> = {
  live: 'En vivo',
  waiting: 'Listo',
  paused: 'En pausa',
  offline: 'Sin Wi-Fi',
};

const DOT: Record<LiveState, string> = {
  live: color.live,
  waiting: color.ok,
  paused: color.textTertiary,
  offline: color.warn,
};

/** Translucent badge over the viewfinder. The dot breathes while waiting, like a radar. */
export function StatusPill({ state }: { state: LiveState }) {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (state !== 'waiting') {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.25, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [state, pulse]);

  return (
    <View style={[styles.pill, state === 'live' && styles.live]} accessibilityRole="text">
      <Animated.View style={[styles.dot, { backgroundColor: state === 'live' ? '#fff' : DOT[state], opacity: pulse }]} />
      <Text style={type.label}>{LABEL[state]}</Text>
    </View>
  );
}

/** Small translucent capsule for numbers over the viewfinder (fps, bitrate). */
export function GlassTag({ children }: { children: string }) {
  return (
    <View style={styles.pill}>
      <Text style={type.metric} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: size.pill - 4,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.glassLine,
    alignSelf: 'flex-start',
  },
  live: { backgroundColor: color.live, borderColor: color.live },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
