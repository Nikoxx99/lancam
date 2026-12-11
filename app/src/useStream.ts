import { useEventListener } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { LanCam, type Camera, type Microphone } from '../modules/lancam-stream';
import { defaultCamera } from './lenses';
import { qualityById, supportedQuality } from './quality';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './settings';

export const PORT = 8547;

function available(settings: Settings, cameras: Camera[], microphones: Microphone[]): Settings {
  const camera = cameras.find((c) => c.id === settings.cameraId) ?? defaultCamera(cameras);
  return {
    cameraId: camera?.id ?? null,
    microphoneId: microphones.some((m) => m.id === settings.microphoneId) ? settings.microphoneId : null,
    quality: supportedQuality(camera, settings.quality),
  };
}

export function useStream() {
  const [phase, setPhase] = useState<'loading' | 'denied' | 'ready'>('loading');
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [microphones, setMicrophones] = useState<Microphone[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [paused, setPaused] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(false);
  const pendingSave = useRef<Settings | null>(null);
  const devicesRequest = useRef(0);
  const commands = useRef(Promise.resolve());

  const refresh = useCallback(async (initial: boolean) => {
    const request = ++devicesRequest.current;
    try {
      if (initial && !(await LanCam.requestPermissions())) {
        if (request === devicesRequest.current) setPhase('denied');
        return;
      }
      const [cams, mics, saved] = await Promise.all([
        LanCam.getCameras(),
        LanCam.getMicrophones(),
        initial ? loadSettings() : null,
      ]);
      if (request !== devicesRequest.current) return;
      if (!cams.length) throw new Error('LC_NO_CAMERA');
      setCameras(cams);
      setMicrophones(mics);
      setSettings((current) => available(saved ?? current, cams, mics));
      setPhase('ready');
    } catch (e) {
      if (request === devicesRequest.current) setError((e as Error).message);
    }
  }, []);

  useEventListener(LanCam, 'onDevicesChanged', () => {
    if (phase === 'ready' && !paused) void refresh(false);
  });

  useEffect(() => {
    if (phase === 'loading') void refresh(true);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setDimmed(false);
      else if (phase === 'denied') setPhase('loading');
    });
    return () => {
      sub.remove();
      devicesRequest.current++;
    };
  }, [phase, refresh, attempt]);

  useEffect(() => {
    if (dimmed) {
      LanCam.setDimmed(true);
      return () => LanCam.setDimmed(false);
    }
  }, [dimmed]);

  const { cameraId, microphoneId } = settings;
  const quality = qualityById(settings.quality);
  useEffect(() => {
    if (phase !== 'ready') return;
    let current = true;
    // Serialize native transitions. Superseded edits can be skipped, but a pause must always stop capture.
    commands.current = commands.current
      .then(async () => {
        if (paused) {
          await LanCam.stop();
          started.current = false;
        } else if (current) {
          const { width, height, fps, bitrate } = quality;
          const options = { cameraId, microphoneId, width, height, fps, bitrate, port: PORT };
          if (started.current) await LanCam.update(options);
          else await LanCam.start(options);
          started.current = true;
          const pending = pendingSave.current;
          if (
            current &&
            pending &&
            pending.cameraId === cameraId &&
            pending.microphoneId === microphoneId &&
            pending.quality === quality.id
          ) {
            saveSettings(pending);
            pendingSave.current = null;
          }
        }
        if (current) setError(null);
      })
      .catch((e: Error) => {
        if (current) {
          setError(e.message);
          setDimmed(false);
          if (paused) setPaused(false);
        }
      });
    return () => {
      current = false;
    };
  }, [phase, paused, cameraId, microphoneId, quality, attempt]);

  useEffect(
    () => () => {
      commands.current = commands.current
        .then(async () => {
          await LanCam.stop();
          started.current = false;
        })
        .catch(() => {});
    },
    [],
  );

  function change(patch: Partial<Settings>) {
    const next = available({ ...settings, ...patch }, cameras, microphones);
    pendingSave.current = next;
    setSettings(next);
  }

  function retry() {
    setError(null);
    setAttempt((n) => n + 1);
  }

  return {
    phase,
    cameras,
    microphones,
    settings,
    quality,
    paused,
    dimmed,
    error,
    change,
    retry,
    setDimmed,
    togglePause: () => {
      if (paused) void refresh(false);
      setPaused(!paused);
    },
  };
}
