import type { Camera } from '../modules/lancam-stream';

export type QualityId = '720p30' | '1080p30' | '1080p60';

export type Quality = {
  id: QualityId;
  label: string;
  /** One line under the option in the quality sheet. */
  detail: string;
  width: number;
  height: number;
  fps: number;
  /** Target bitrate (bps). H.264 low-latency needs ~0.16 bits/pixel/frame for clean motion. */
  bitrate: number;
};

export const QUALITIES: Quality[] = [
  {
    id: '720p30',
    label: '720p · 30',
    detail: 'Menor consumo de batería y de red.',
    width: 1280,
    height: 720,
    fps: 30,
    bitrate: 5_000_000,
  },
  {
    id: '1080p30',
    label: '1080p · 30',
    detail: 'Para llamadas y emisiones largas.',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrate: 10_000_000,
  },
  {
    id: '1080p60',
    label: '1080p · 60',
    detail: 'Para escenas con movimiento. Usa más batería.',
    width: 1920,
    height: 1080,
    fps: 60,
    bitrate: 16_000_000,
  },
];

export const DEFAULT_QUALITY: QualityId = '1080p30';

export function qualityById(id: QualityId): Quality {
  return QUALITIES.find((q) => q.id === id) ?? QUALITIES[1];
}

export function cameraSupports(camera: Camera | undefined, quality: Quality): boolean {
  if (!camera) return true;
  if (quality.height < 1080) return true;
  return quality.fps > 30 ? camera.supports1080p60 : camera.supports1080p30;
}

export function supportedQuality(camera: Camera | undefined, id: QualityId): QualityId {
  const requested = qualityById(id);
  if (cameraSupports(camera, requested)) return requested.id;
  return camera?.supports1080p30 ? '1080p30' : '720p30';
}
