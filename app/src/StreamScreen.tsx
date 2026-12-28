import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CameraPreview } from '../modules/lancam-stream';
import { LiveBattery } from './components/Battery';
import { PrimaryButton, RoundButton, SettingButton, ShutterButton } from './components/Buttons';
import { LensBar } from './components/LensBar';
import { Connection } from './components/StatusPill';
import { StreamOptions, type Panel } from './components/StreamOptions';
import { LanguageAndPrivacy, micName, streamError, useLanguage } from './language';
import { defaultCamera, lensOptions } from './lenses';
import { color, radius, size, space, type, useLayout } from './theme';
import { useStream } from './useStream';

export function StreamScreen() {
  const { t, language } = useLanguage();
  const { landscape, width, height, insets } = useLayout();
  const {
    cameras,
    microphones,
    settings,
    quality,
    phase,
    dimmed,
    paused,
    error,
    change,
    retry,
    setDimmed,
    togglePause,
  } = useStream();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [locked, setLocked] = useState(false);
  const [grid, setGrid] = useState(false);
  const lastRear = useRef<string | null>(null);

  if (phase !== 'ready') {
    const denied = phase === 'denied';
    return (
      <ScrollView
        accessibilityLanguage={language}
        style={styles.screen}
        contentContainerStyle={[
          styles.center,
          landscape && styles.short,
          { marginLeft: insets.left, marginRight: insets.right },
        ]}
      >
        <Image source={require('../assets/splash-icon.png')} style={styles.mark} />
        {denied || error ? (
          <>
            <Text style={[type.title, styles.centered]}>{denied ? t.permissions : t.startup}</Text>
            <Text style={[type.callout, styles.centered]}>
              {denied ? t.permissionsDetail : streamError(error ?? '', t)}
            </Text>
            {denied ? (
              <PrimaryButton
                icon="settings-outline"
                label={t.settings}
                onPress={() => Linking.openSettings()}
              />
            ) : (
              <PrimaryButton icon="refresh" label={t.retry} onPress={retry} />
            )}
            <LanguageAndPrivacy />
          </>
        ) : (
          <ActivityIndicator color={color.accent} />
        )}
      </ScrollView>
    );
  }

  const camera = cameras.find((c) => c.id === settings.cameraId);
  const mic = microphones.find((m) => m.id === settings.microphoneId);
  const lenses = lensOptions(cameras, settings.cameraId, t, language);
  const front = lenses.find((l) => l.kind === 'front')?.camera;
  const rear = lenses.filter((l) => l.kind !== 'front');
  const selfie = camera?.position === 'front';
  const opposite = selfie
    ? (rear.find((l) => l.camera.id === lastRear.current)?.camera ?? defaultCamera(rear.map((l) => l.camera)))
    : front;
  function flip() {
    if (!selfie) lastRear.current = settings.cameraId;
    if (opposite) change({ cameraId: opposite.id });
  }

  const rail = size.shutter + space.xl;
  const available = width - insets.left - insets.right - rail;
  const frame = Math.min(available, ((height - insets.top - insets.bottom) * 16) / 9);
  const compact = landscape ? frame < 580 : height < 690;
  const controls = locked ? (
    landscape ? (
      <View style={{ width: rail }} />
    ) : null
  ) : (
    <View style={[styles.actions, landscape ? styles.rail : styles.row, landscape && { width: rail }]}>
      <RoundButton icon="moon-outline" label={t.dim} onPress={() => setDimmed(true)} />
      <ShutterButton paused={paused} onPress={togglePause} />
      {opposite ? (
        <RoundButton icon="camera-reverse-outline" label={selfie ? t.rear : t.front} onPress={flip} />
      ) : (
        <View style={styles.spacer} />
      )}
    </View>
  );

  return (
    <View
      accessibilityLanguage={language}
      style={[
        styles.screen,
        landscape && {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
          paddingTop: insets.top,
        },
      ]}
    >
      <View style={[styles.stage, landscape ? { width: frame, aspectRatio: 16 / 9 } : styles.fill]}>
        {!paused && !dimmed && <CameraPreview style={StyleSheet.absoluteFill} />}
        {grid && !paused && !dimmed && <Grid />}
        {paused && (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Ionicons name="videocam-off-outline" color={color.textSecondary} size={34} />
            <Text style={type.callout}>{t.pausedDetail}</Text>
          </View>
        )}

        <LinearGradient
          colors={[color.fade, color.clear]}
          pointerEvents="none"
          style={[styles.topFade, { height: 170 + insets.top }]}
        />
        <View style={[styles.top, { paddingTop: landscape ? space.md : insets.top + space.lg }]}>
          <Connection paused={paused} bitrate={quality.bitrate} error={error} locked={locked} retry={retry} />
          {!locked && (
            <RoundButton
              small
              icon="grid-outline"
              label={t.grid}
              selected={grid}
              onPress={() => setGrid(!grid)}
            />
          )}
          {(locked || (!paused && !error)) && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locked ? t.unlock : t.lock}
              accessibilityHint={locked ? t.unlockHint : undefined}
              onPress={locked ? undefined : () => setLocked(true)}
              onLongPress={locked ? () => setLocked(false) : undefined}
              onAccessibilityTap={() => setLocked(!locked)}
              style={styles.lock}
            >
              <Ionicons
                name={locked ? 'lock-closed' : 'lock-open-outline'}
                size={21}
                color={locked ? color.accent : color.text}
              />
            </Pressable>
          )}
        </View>

        {locked ? (
          <Text style={[type.footnote, styles.lockHint, { bottom: insets.bottom + space.lg }]}>
            {t.unlockDetail}
          </Text>
        ) : (
          <View
            style={[
              styles.dock,
              {
                paddingBottom: landscape ? space.md : insets.bottom + space.lg,
                gap: compact ? space.sm : space.lg,
              },
            ]}
          >
            <LinearGradient
              colors={[color.clear, color.fade]}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
            <View style={[styles.tools, landscape && !compact && styles.wide]}>
              {!selfie && (
                <LensBar
                  options={rear}
                  value={settings.cameraId}
                  onChange={(cameraId) => change({ cameraId })}
                />
              )}
              <View style={styles.settings}>
                <SettingButton
                  icon="videocam-outline"
                  label={t.quality}
                  value={quality.label}
                  onPress={() => setPanel('quality')}
                />
                <View style={styles.separator} />
                <SettingButton
                  icon="mic-outline"
                  label={t.mic}
                  value={micName(mic, t)}
                  onPress={() => setPanel('mic')}
                />
              </View>
            </View>
            {!landscape && controls}
          </View>
        )}
      </View>
      {landscape && controls}
      {panel && (
        <StreamOptions
          panel={panel}
          close={() => setPanel(null)}
          camera={camera}
          microphones={microphones}
          settings={settings}
          change={change}
        />
      )}
      {dimmed && (
        <Pressable
          style={[StyleSheet.absoluteFill, styles.dim]}
          onPress={() => setDimmed(false)}
          accessibilityRole="button"
          accessibilityViewIsModal
          accessibilityLabel={t.bright}
        >
          <Text style={type.footnote}>{t.back}</Text>
          <LiveBattery />
        </Pressable>
      )}
    </View>
  );
}

function Grid() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[styles.grid, { left: '33.333%', right: '33.333%', borderLeftWidth: 1, borderRightWidth: 1 }]}
      />
      <View
        style={[styles.grid, { top: '33.333%', bottom: '33.333%', borderTopWidth: 1, borderBottomWidth: 1 }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  stage: { overflow: 'hidden', backgroundColor: color.bg },
  fill: { flex: 1 },
  mark: { width: 64, height: 64 },
  grid: { ...StyleSheet.absoluteFill, borderColor: color.grid },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xxl },
  short: { gap: space.sm, paddingVertical: space.lg },
  centered: { textAlign: 'center' },
  topFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  top: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, alignItems: 'flex-start' },
  dock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: space.xxxl,
    paddingHorizontal: space.lg,
  },
  tools: { gap: space.md, width: '100%', alignItems: 'center' },
  wide: { flexDirection: 'row-reverse', justifyContent: 'space-between' },
  settings: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 338,
    flexShrink: 1,
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.glassLine,
    backgroundColor: color.glass,
  },
  separator: { height: space.xl, width: 1, backgroundColor: color.glassLine },
  actions: { alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', width: '100%', maxWidth: 304, paddingHorizontal: space.md },
  rail: { height: '100%', maxHeight: 320, paddingVertical: space.lg },
  spacer: { width: size.controlLarge, height: size.controlLarge },
  lock: {
    width: size.control,
    height: size.control,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.glass,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.glassLine,
  },
  lockHint: {
    position: 'absolute',
    alignSelf: 'center',
    color: color.text,
    backgroundColor: color.glass,
    padding: space.md,
    borderRadius: radius.md,
    textAlign: 'center',
  },
  dim: { backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' },
});
