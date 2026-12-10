/**
 * LanCam design system. Every screen and component uses these tokens; no ad-hoc colors,
 * sizes or spacing. Dark only: the app is a viewfinder and must not light up the room.
 */
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const color = {
  bg: '#000000',
  /** Panels and sheets. */
  surface: '#111113',
  /** Controls resting on a surface: pills, round buttons, rows when pressed. */
  control: '#1E1E21',
  controlPressed: '#2A2A2E',
  line: 'rgba(255,255,255,0.08)',
  /** Translucent fill for controls drawn over the camera image. */
  glass: 'rgba(18,18,20,0.62)',
  glassLine: 'rgba(255,255,255,0.12)',
  scrim: 'rgba(0,0,0,0.6)',

  text: '#F5F5F7',
  textSecondary: '#A1A1A6',
  textTertiary: '#636366',

  accent: '#0A84FF',
  onAccent: '#FFFFFF',
  /** Lens bar selection, like the iOS camera. */
  highlight: '#FFD60A',
  live: '#FF3B30',
  ok: '#30D158',
  warn: '#FFD60A',
} as const;

/** 4-point scale. */
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Touch targets. */
export const size = { control: 40, controlLarge: 48, shutter: 76, pill: 34, row: 56 } as const;

const tabular = ['tabular-nums' as const];

export const type = {
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, color: color.text, letterSpacing: -0.3 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const, color: color.text },
  body: { fontSize: 15, lineHeight: 20, fontWeight: '400' as const, color: color.text },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '400' as const, color: color.textSecondary },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const, color: color.textSecondary },
  label: { fontSize: 13, lineHeight: 16, fontWeight: '600' as const, color: color.text },
  micro: { fontSize: 11, lineHeight: 13, fontWeight: '700' as const, color: color.text, letterSpacing: 0.4 },
  mono: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const, color: color.text, fontVariant: tabular },
  metric: { fontSize: 13, lineHeight: 16, fontWeight: '600' as const, color: color.text, fontVariant: tabular },
} as const;

export type Layout = {
  landscape: boolean;
  width: number;
  height: number;
  /** Safe-area insets, so overlays never sit under the notch, the Dynamic Island or the home bar. */
  insets: { top: number; right: number; bottom: number; left: number };
};

/** Single source for orientation decisions: portrait stacks, landscape overlays the viewfinder. */
export function useLayout(): Layout {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return { landscape: width > height, width, height, insets };
}
