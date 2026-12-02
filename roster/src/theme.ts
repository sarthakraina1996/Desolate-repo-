// Roster design tokens: warm ivory surfaces, bottle-green actions, restrained saffron accents.
export const colors = {
  bg: '#FBF7EF',
  surface: '#FFFDF9',
  surfaceAlt: '#F3EDE2',
  border: '#E7DFD0',
  borderStrong: '#D6CBB6',
  text: '#1D1B17',
  textMuted: '#6B655A',
  textFaint: '#9A9284',
  green: '#174A33',
  greenPressed: '#0F3826',
  greenSoft: '#E2EFDF',
  greenText: '#1E6B3E',
  bubbleOut: '#DCF3D0',
  saffron: '#E3870E',
  saffronSoft: '#FBEBD2',
  saffronText: '#9A5A05',
  danger: '#B3261E',
  dangerSoft: '#FBE3E1',
  whatsapp: '#25D366',
  google: '#4285F4',
  white: '#FFFFFF',
  overlay: 'rgba(29, 27, 23, 0.45)',
};

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

export const type = {
  wordmark: { fontSize: 28, fontWeight: '800' as const, color: colors.green, letterSpacing: -0.6 },
  title: { fontSize: 30, fontWeight: '800' as const, color: colors.text, letterSpacing: -0.6 },
  h2: { fontSize: 21, fontWeight: '800' as const, color: colors.text, letterSpacing: -0.3 },
  h3: { fontSize: 17, fontWeight: '700' as const, color: colors.text },
  body: { fontSize: 16, color: colors.text },
  small: { fontSize: 14, color: colors.textMuted },
  tiny: { fontSize: 12, color: colors.textMuted },
  label: { fontSize: 15, fontWeight: '700' as const, color: colors.text },
};
