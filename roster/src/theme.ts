// Collavue design tokens: a creator-app look. Clean lilac-white surfaces, violet actions,
// hot-pink highlights and a violet → pink → orange "social" gradient for brand moments.
export const colors = {
  bg: '#F8F6FC',
  surface: '#FFFFFF',
  surfaceAlt: '#F1EDF8',
  border: '#E7E2F0',
  borderStrong: '#D3CBE2',
  text: '#16121F',
  textMuted: '#615A70',
  textFaint: '#9A93A8',
  /** Main actions, selected tabs and links. */
  primary: '#6D28D9',
  primaryPressed: '#5B21B6',
  primarySoft: '#EEE6FD',
  primaryText: '#5B21B6',
  bubbleOut: '#EEE6FD',
  /** Highlights: unread badges, counts, attention pills, decorative icons. */
  accent: '#D61F69',
  accentSoft: '#FDE7F0',
  accentText: '#A3134D',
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
  overlay: 'rgba(22, 18, 31, 0.5)',
};

/** The social gradient: logo mark, sign-in, the Guide and other brand moments. */
export const GRADIENT = ['#6D28D9', '#D61F69', '#F97316'] as const;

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
