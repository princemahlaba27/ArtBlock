export const colors = {
  background: '#FAF8F5',
  surface: '#FFFFFF',
  surfaceMuted: '#F2EFE9',
  border: '#EAE6DF',
  inkPrimary: '#141413',
  inkSecondary: '#6E6A63',
  accent: '#FF5A36',
  accentSoft: '#FFF0EC',
  hudDark: 'rgba(20, 20, 19, 0.88)',
  proGold: '#F59E0B',
  success: '#16A34A',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 24,
} as const;

export const radius = {
  card: 20,
  button: 14,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 28, fontWeight: '700' },
  title: { fontSize: 24, fontWeight: '700' },
  section: { fontSize: 18, fontWeight: '600' },
  body: { fontSize: 16 },
  caption: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
} as const;

export const theme = {
  colors,
  spacing,
  radius,
  typography,
} as const;
