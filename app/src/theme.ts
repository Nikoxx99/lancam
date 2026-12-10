/** LanCam design tokens. Every screen uses these; no ad-hoc colors or spacing. */
export const color = {
  bg: '#0B0B0C',
  surface: '#161618',
  surfaceHigh: '#222225',
  border: '#2C2C30',
  text: '#F5F5F7',
  textMuted: '#A1A1A6',
  textFaint: '#6E6E73',
  accent: '#0A84FF',
  accentText: '#FFFFFF',
  live: '#FF453A',
  ok: '#30D158',
  warn: '#FFD60A',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const font = {
  title: { fontSize: 22, fontWeight: '700' as const, color: color.text },
  section: { fontSize: 13, fontWeight: '600' as const, color: color.textMuted },
  body: { fontSize: 15, fontWeight: '400' as const, color: color.text },
  caption: { fontSize: 13, fontWeight: '400' as const, color: color.textMuted },
  mono: { fontSize: 20, fontWeight: '600' as const, color: color.text, fontVariant: ['tabular-nums' as const] },
};
