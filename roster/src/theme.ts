// Collavue design tokens, taken from the logo: navy text like the wordmark, cool white
// surfaces, indigo actions (the people in the mark), logo-blue highlights, and the
// blue → indigo → violet gradient of the C and V for brand moments.
export const colors = {
  bg: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F8',
  border: '#E1E4F0',
  borderStrong: '#C9CEE3',
  /** The wordmark's navy. */
  text: '#11142B',
  textMuted: '#585E7D',
  textFaint: '#9298B4',
  /** Main actions, selected tabs and links: the indigo of the people in the mark. */
  primary: '#4F44EC',
  primaryPressed: '#3E33D1',
  primarySoft: '#ECEBFE',
  primaryText: '#3A2FC4',
  bubbleOut: '#E8EAFE',
  /** Highlights: unread badges, counts, attention pills, decorative icons. The logo's blue. */
  accent: '#0866E0',
  accentSoft: '#E2EEFF',
  accentText: '#0753C2',
  /** Done and healthy states: approved, published, connected. */
  success: '#15803D',
  successSoft: '#DCF5E5',
  successText: '#166534',
  /** Studio Pro only. */
  pro: '#B45309',
  proSoft: '#FFF6E5',
  proBorder: '#F1C37A',
  proText: '#9A5A05',
  danger: '#B4232F',
  dangerSoft: '#FDE4E4',
  whatsapp: '#25D366',
  google: '#4285F4',
  white: '#FFFFFF',
  /** The app icon's navy, for dark brand surfaces. */
  navy: '#0B1445',
  overlay: 'rgba(17, 20, 43, 0.5)',
};

/** The logo gradient, deep enough for white text: blue → indigo → violet. */
export const GRADIENT = ['#0866E0', '#4F44EC', '#8A3FFC'] as const;

/** The logo gradient at full brightness, cyan → blue → violet, for accents without text. */
export const GRADIENT_BRIGHT = ['#3CDBFC', '#0A84FF', '#8A3FFC'] as const;

/** The app icon's dark background: navy with a lift of indigo. */
export const GRADIENT_NAVY = ['#2A2F7A', '#0E1748', '#080934'] as const;

export const radius = { sm: 8, md: 14, lg: 18, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

export const type = {
  wordmark: { fontSize: 26, fontWeight: '900' as const, color: colors.text, letterSpacing: -0.8 },
  title: { fontSize: 30, fontWeight: '800' as const, color: colors.text, letterSpacing: -0.6 },
  h2: { fontSize: 21, fontWeight: '800' as const, color: colors.text, letterSpacing: -0.3 },
  h3: { fontSize: 17, fontWeight: '700' as const, color: colors.text },
  body: { fontSize: 16, color: colors.text },
  small: { fontSize: 14, color: colors.textMuted },
  tiny: { fontSize: 12, color: colors.textMuted },
  label: { fontSize: 15, fontWeight: '700' as const, color: colors.text },
};
