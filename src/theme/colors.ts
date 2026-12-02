/**
 * Premium tactile studio palette.
 * Primary coral #FF3366, warm paper #FAF9F6, cards #FFFFFF.
 * Headings Plus Jakarta Sans. Body Inter.
 */
export const colors = {
  canvas: '#FAF9F6',
  card: '#FFFFFF',
  white: '#FFFFFF',
  stroke: '#EAE6DF',
  brand: '#FF3366',
  accent: '#FF3366',
  ink: '#141414',
  muted: '#6E6A63',
  hud: 'rgba(20, 20, 20, 0.72)',
  neon: '#00E5FF',
  paywall: '#1C1C1E',
} as const;

export const layout = {
  cardRadius: 24,
  pillHeight: 56,
  pillRadius: 24,
} as const;

/** Every white card and container. */
export const shadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 16,
  elevation: 10,
} as const;

/** Magenta actions lift off the page. */
export const buttonShadow = {
  shadowColor: '#FF3366',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.32,
  shadowRadius: 16,
  elevation: 10,
} as const;

export const fonts = {
  heading: 'PlusJakartaSans_800ExtraBold',
  headingBold: 'PlusJakartaSans_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
} as const;
