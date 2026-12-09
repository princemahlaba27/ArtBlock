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
  transparent: 'transparent',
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
  display: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 28, fontWeight: '700' },
  title: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 24, fontWeight: '700' },
  roulettePrompt: { fontFamily: 'PatrickHand_400Regular', fontSize: 30, lineHeight: 36 },
  section: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, fontWeight: '600' },
  body: { fontFamily: 'Inter_400Regular', fontSize: 16 },
  bodyStrong: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, fontWeight: '700' },
  caption: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
} as const;

export const shadows = {
  studioCard: {
    shadowColor: colors.inkPrimary,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
} as const;

export const theme = {
  colors,
  spacing,
  radius,
  typography,
  shadows,
} as const;
