import { NativeModule, requireNativeModule, requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type CameraPosition = 'front' | 'back' | 'external';

export type CameraLens = 'ultraWide' | 'wide' | 'telephoto' | 'dual' | 'dualWide' | 'triple' | 'front' | 'external';

export type Camera = {
  id: string;
  name: string;
  /** Older builds of the native module don't send it; the UI falls back to the position. */
  lens?: CameraLens;
  position: CameraPosition;
  supports1080p30: boolean;
  supports1080p60: boolean;
  supports4k30: boolean;
};

export type MicrophoneKind = 'builtIn' | 'bluetooth' | 'wired' | 'usb' | 'other';

export type Microphone = {
  /** `portUID` or `portUID|dataSourceID` for the individual built-in microphones. */
  id: string;
  name: string;
  kind: MicrophoneKind;
};

export type StreamOptions = {
  cameraId?: string | null;
  microphoneId?: string | null;
  width: number;
  height: number;
  fps: number;
  /** Target bitrate in bits per second. Lowered automatically when the Wi-Fi can't keep up. */
  bitrate: number;
  port: number;
};

export type StreamState = 'stopped' | 'waiting' | 'streaming';
export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical';

export type StreamStatus = {
  state: StreamState;
  client?: string;
  ip?: string;
  port: number;
  fps: number;
  kbps: number;
  targetKbps: number;
  dropped: number;
  thermal: ThermalState;
  /** Charge from 0 to 100. Missing when iOS doesn't report it. */
  battery?: number;
  charging?: boolean;
};

type Events = {
  onStatus: (status: StreamStatus) => void;
  onDevicesChanged: () => void;
};

declare class LanCamStreamModule extends NativeModule<Events> {
  requestPermissions(): Promise<boolean>;
  getCameras(): Promise<Camera[]>;
  getMicrophones(): Promise<Microphone[]>;
  start(options: StreamOptions): Promise<void>;
  update(options: StreamOptions): Promise<void>;
  stop(): Promise<void>;
  setDimmed(dimmed: boolean): void;
  getLocalAddress(): string | null;
}

export const LanCam = requireNativeModule<LanCamStreamModule>('LanCamStream');

export const CameraPreview: ComponentType<ViewProps> = requireNativeView('LanCamStream');
