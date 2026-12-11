/**
 * Browser stand-in for the native module, only to iterate on the UI without a Mac or an iPhone
 * (`pnpm web`). It fakes devices and a PC connecting after a few seconds. Never shipped to iOS.
 */
import { createElement, type ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

import type { Camera, Microphone, StreamOptions, StreamStatus } from './index';

// `?offline` in the URL previews the no-Wi-Fi state.
const MOCK_IP = globalThis.location?.search.includes('offline') ? undefined : '192.168.1.34';

export type * from './index';

type Listener = (payload: any) => void;
const listeners = new Map<string, Set<Listener>>();
let timer: ReturnType<typeof setInterval> | undefined;
let current: StreamOptions | null = null;
let tick = 0;

function emit(event: string, payload: unknown) {
  listeners.get(event)?.forEach((l) => l(payload));
}

function status(): StreamStatus {
  const connected = tick >= 3;
  return {
    state: current ? (connected ? 'streaming' : 'waiting') : 'stopped',
    client: connected ? '192.168.1.20' : undefined,
    ip: MOCK_IP,
    port: current?.port ?? 8547,
    fps: connected ? (current?.fps ?? 30) : 0,
    kbps: connected ? Math.round((current?.bitrate ?? 0) / 1000 * 0.92) : 0,
    targetKbps: (current?.bitrate ?? 0) / 1000,
    dropped: 0,
    thermal: 'nominal',
  };
}

const cameras: Camera[] = [
  { id: 'front', name: 'Frontal', lens: 'front', position: 'front', supports1080p30: true, supports1080p60: true, supports4k30: true },
  { id: 'wide', name: 'Principal', lens: 'wide', position: 'back', supports1080p30: true, supports1080p60: true, supports4k30: true },
  { id: 'ultra', name: 'Ultra gran angular', lens: 'ultraWide', position: 'back', supports1080p30: true, supports1080p60: true, supports4k30: true },
  { id: 'tele', name: 'Teleobjetivo', lens: 'telephoto', position: 'back', supports1080p30: true, supports1080p60: false, supports4k30: true },
  { id: 'triple', name: 'Triple (cambia sola)', lens: 'triple', position: 'back', supports1080p30: true, supports1080p60: true, supports4k30: true },
  { id: 'dual', name: 'Doble (cambia sola)', lens: 'dual', position: 'back', supports1080p30: true, supports1080p60: true, supports4k30: true },
];

const microphones: Microphone[] = [
  { id: 'mic|1', name: 'Inferior', kind: 'builtIn' },
  { id: 'mic|2', name: 'Frontal', kind: 'builtIn' },
  { id: 'mic|3', name: 'Trasero', kind: 'builtIn' },
  { id: 'airpods', name: 'AirPods Pro', kind: 'bluetooth' },
  { id: 'dji', name: 'DJI Mic Mini', kind: 'usb' },
];

export const LanCam = {
  addListener(event: string, listener: Listener) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(listener);
    return { remove: () => listeners.get(event)?.delete(listener) };
  },
  removeAllListeners(event: string) {
    listeners.delete(event);
  },
  async requestPermissions() {
    return true;
  },
  async getCameras() {
    return cameras;
  },
  async getMicrophones() {
    return microphones;
  },
  async start(options: StreamOptions) {
    current = options;
    tick = 0;
    clearInterval(timer);
    timer = setInterval(() => {
      tick += 1;
      emit('onStatus', status());
    }, 1000);
    emit('onStatus', status());
  },
  async update(options: StreamOptions) {
    current = options;
    emit('onStatus', status());
  },
  async stop() {
    current = null;
    clearInterval(timer);
    emit('onStatus', status());
  },
  setDimmed(_dimmed: boolean) {},
  getLocalAddress() {
    return MOCK_IP;
  },
} as any;

export const CameraPreview: ComponentType<ViewProps> = (props) =>
  createElement(View, {
    ...props,
    style: [props.style, { backgroundColor: '#3a4a5c', backgroundImage: 'linear-gradient(135deg,#55687d,#1d252e)' } as any],
  });
