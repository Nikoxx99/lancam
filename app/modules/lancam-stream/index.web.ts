/**
 * Browser stand-in for the native module, only to iterate on the UI without a Mac or an iPhone
 * (`pnpm web`). It fakes devices and a PC connecting after a few seconds. Never shipped to iOS.
 */
import { createElement, type ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

import type { Camera, Microphone, StreamOptions, StreamStatus } from './index';

// Browser-only fixtures for repeatable operator checks.
const params = new URLSearchParams(globalThis.location?.search);
const MOCK_IP = params.has('offline') ? undefined : '192.168.1.34';
let failed = false;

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
  const connected = !!MOCK_IP && !params.has('waiting') && (params.has('live') || tick >= 3);
  return {
    state: current ? (connected ? 'streaming' : 'waiting') : 'stopped',
    client: connected ? '192.168.1.20' : undefined,
    ip: MOCK_IP,
    port: current?.port ?? 8547,
    fps: connected ? (current?.fps ?? 30) : 0,
    kbps: connected ? Math.round(((current?.bitrate ?? 0) / 1000) * 0.92) : 0,
    targetKbps: (current?.bitrate ?? 0) / (params.has('slow') ? 2000 : 1000),
    dropped: params.has('slow') ? 4 : 0,
    thermal: params.has('hot') ? 'serious' : 'nominal',
    battery: Number(params.get('battery') ?? 80),
    charging: params.has('charging'),
  };
}

const cameras: Camera[] = [
  {
    id: 'front',
    name: 'Frontal',
    lens: 'front',
    position: 'front',
    supports1080p30: true,
    supports1080p60: true,
    supports4k30: true,
  },
  {
    id: 'wide',
    name: 'Principal',
    lens: 'wide',
    position: 'back',
    supports1080p30: true,
    supports1080p60: true,
    supports4k30: true,
  },
  {
    id: 'ultra',
    name: 'Ultra gran angular',
    lens: 'ultraWide',
    position: 'back',
    supports1080p30: true,
    supports1080p60: true,
    supports4k30: true,
  },
  {
    id: 'tele',
    name: 'Teleobjetivo',
    lens: 'telephoto',
    position: 'back',
    supports1080p30: true,
    supports1080p60: false,
    supports4k30: true,
  },
  {
    id: 'triple',
    name: 'Triple (cambia sola)',
    lens: 'triple',
    position: 'back',
    supports1080p30: true,
    supports1080p60: true,
    supports4k30: true,
  },
  {
    id: 'dual',
    name: 'Doble (cambia sola)',
    lens: 'dual',
    position: 'back',
    supports1080p30: true,
    supports1080p60: true,
    supports4k30: true,
  },
];

const microphones: Microphone[] = [
  { id: 'mic|1', name: 'bottom', kind: 'builtIn' },
  { id: 'mic|2', name: 'front', kind: 'builtIn' },
  { id: 'mic|3', name: 'back', kind: 'builtIn' },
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
    return !params.has('denied');
  },
  async getCameras() {
    if (params.has('empty')) return [];
    if (params.has('hd')) return cameras.map((c) => ({ ...c, supports1080p30: false, supports1080p60: false }));
    return cameras;
  },
  async getMicrophones() {
    return params.has('long')
      ? [
          ...microphones,
          { id: 'long', kind: 'usb', name: 'Micrófono de estudio con receptor inalámbrico y entrada USB' },
        ]
      : microphones;
  },
  async start(options: StreamOptions) {
    if (params.has('fail') && !failed) {
      failed = true;
      throw new Error('LC_CAMERA');
    }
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
    if (!current) throw new Error('LC_CAPTURE');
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
    style: [
      props.style,
      { backgroundColor: '#3a4a5c', backgroundImage: 'linear-gradient(135deg,#55687d,#1d252e)' } as any,
    ],
  });
