import type { Camera, CameraLens } from '../modules/lancam-stream';

import type { Copy } from './language';

type LensKind = 'ultraWide' | 'wide' | 'telephoto' | 'auto' | 'external' | 'front';

export type LensOption = {
  camera: Camera;
  kind: LensKind;
  /** What the lens bar shows: "0,5×", "1×", "Tele", "Auto", "USB"; the front camera uses an icon. */
  short: string;
  /** Full name for VoiceOver. */
  caption: string;
};

const ORDER: LensKind[] = ['ultraWide', 'wide', 'telephoto', 'auto', 'external', 'front'];
const AUTO_PREFERENCE: CameraLens[] = ['triple', 'dualWide', 'dual'];

function lensOf(camera: Camera): CameraLens {
  if (camera.lens) return camera.lens;
  // Builds before the native module sent `lens`.
  if (camera.position === 'front') return 'front';
  if (camera.position === 'external') return 'external';
  if (camera.name.startsWith('Ultra')) return 'ultraWide';
  if (camera.name.startsWith('Tele')) return 'telephoto';
  if (camera.name.startsWith('Triple')) return 'triple';
  if (camera.name.startsWith('Doble gran')) return 'dualWide';
  if (camera.name.startsWith('Doble')) return 'dual';
  return 'wide';
}

function describe(camera: Camera, t: Copy, language: string): LensOption {
  const lens = lensOf(camera);
  switch (lens) {
    case 'ultraWide':
      return { camera, kind: 'ultraWide', short: language === 'es' ? '0,5×' : '0.5×', caption: t.ultraWide };
    case 'wide':
      return { camera, kind: 'wide', short: '1×', caption: t.wide };
    case 'telephoto':
      return { camera, kind: 'telephoto', short: 'Tele', caption: t.telephoto };
    case 'front':
      return { camera, kind: 'front', short: '', caption: t.front };
    case 'external':
      return { camera, kind: 'external', short: 'USB', caption: camera.name };
    default:
      return { camera, kind: 'auto', short: 'Auto', caption: t.autoLens };
  }
}

/**
 * One button per lens, like the iOS camera. Of the virtual multi-lens cameras only the most
 * capable one is shown as "Auto" (they all switch lenses by themselves), unless another one is
 * the saved choice.
 */
export function lensOptions(cameras: Camera[], selectedId: string | null, t: Copy, language: string): LensOption[] {
  const autos = cameras.filter((c) => AUTO_PREFERENCE.includes(lensOf(c)));
  const bestAuto = [...autos].sort(
    (a, b) => AUTO_PREFERENCE.indexOf(lensOf(a)) - AUTO_PREFERENCE.indexOf(lensOf(b)),
  )[0];
  return cameras
    .filter((c) => !AUTO_PREFERENCE.includes(lensOf(c)) || c === bestAuto || c.id === selectedId)
    .map((camera) => describe(camera, t, language))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** Rear main camera first: the default when nothing was saved. */
export function defaultCamera(cameras: Camera[]): Camera | undefined {
  return cameras.find((c) => lensOf(c) === 'wide') ?? cameras.find((c) => c.position === 'back') ?? cameras[0];
}
