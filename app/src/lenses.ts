import type { Camera, CameraLens } from '../modules/lancam-stream';

type LensKind = 'ultraWide' | 'wide' | 'telephoto' | 'auto' | 'external' | 'front';

export type LensOption = {
  camera: Camera;
  kind: LensKind;
  /** What the lens bar shows: "0,5×", "1×", "Tele", "Auto", "USB"; the front camera uses an icon. */
  short: string;
  /** Full name, shown above the bar for the selected lens. */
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

function describe(camera: Camera): LensOption {
  const lens = lensOf(camera);
  switch (lens) {
    case 'ultraWide':
      return { camera, kind: 'ultraWide', short: '0,5×', caption: 'Ultra gran angular' };
    case 'wide':
      return { camera, kind: 'wide', short: '1×', caption: 'Principal' };
    case 'telephoto':
      return { camera, kind: 'telephoto', short: 'Tele', caption: 'Teleobjetivo' };
    case 'front':
      return { camera, kind: 'front', short: '', caption: 'Frontal' };
    case 'external':
      return { camera, kind: 'external', short: 'USB', caption: camera.name };
    default:
      return { camera, kind: 'auto', short: 'Auto', caption: 'Cambia de lente sola' };
  }
}

/**
 * One button per lens, like the iOS camera. Of the virtual multi-lens cameras only the most
 * capable one is shown as "Auto" (they all switch lenses by themselves), unless another one is
 * the saved choice.
 */
export function lensOptions(cameras: Camera[], selectedId: string | null): LensOption[] {
  const autos = cameras.filter((c) => AUTO_PREFERENCE.includes(lensOf(c)));
  const bestAuto = [...autos].sort(
    (a, b) => AUTO_PREFERENCE.indexOf(lensOf(a)) - AUTO_PREFERENCE.indexOf(lensOf(b)),
  )[0];
  return cameras
    .filter((c) => !AUTO_PREFERENCE.includes(lensOf(c)) || c === bestAuto || c.id === selectedId)
    .map(describe)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** Rear main camera first: the default when nothing was saved. */
export function defaultCamera(cameras: Camera[]): Camera | undefined {
  return cameras.find((c) => lensOf(c) === 'wide') ?? cameras.find((c) => c.position === 'back') ?? cameras[0];
}
