import { Platform, useColorScheme } from 'react-native';

const palette = {
  light: {
    bg: '#FFFFFF',
    bgElevated: '#FFFFFF',
    bgSecondary: '#F5F5F7',
    bgTertiary: '#EDEDF0',
    text: '#0B0B0C',
    textSecondary: '#6E6E73',
    textTertiary: '#A1A1A6',
    separator: 'rgba(60,60,67,0.12)',
    accent: '#1D4ED8',
    accentSoft: 'rgba(29,78,216,0.08)',
    onAccent: '#FFFFFF',
    success: '#1E8E5A',
    warning: '#B7791F',
    danger: '#D93025',
    overlay: 'rgba(0,0,0,0.4)',
    skeleton: '#EFEFF2',
  },
  dark: {
    bg: '#000000',
    bgElevated: '#121214',
    bgSecondary: '#151517',
    bgTertiary: '#232326',
    text: '#F5F5F7',
    textSecondary: '#98989F',
    textTertiary: '#5C5C61',
    separator: 'rgba(84,84,88,0.45)',
    accent: '#6EA0FF',
    accentSoft: 'rgba(110,160,255,0.14)',
    onAccent: '#00102E',
    success: '#30D158',
    warning: '#FFD60A',
    danger: '#FF453A',
    overlay: 'rgba(0,0,0,0.6)',
    skeleton: '#1A1A1C',
  },
};

export type Colors = typeof palette.light;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

const family = Platform.select({ ios: undefined, android: 'sans-serif', default: undefined });
const familyMedium = Platform.select({ ios: undefined, android: 'sans-serif-medium', default: undefined });

export const type = {
  largeTitle: { fontFamily: family, fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontFamily: family, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
  headline: { fontFamily: familyMedium, fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontFamily: family, fontSize: 15, lineHeight: 21, fontWeight: '400', letterSpacing: -0.1 },
  bodyStrong: { fontFamily: familyMedium, fontSize: 15, lineHeight: 21, fontWeight: '600', letterSpacing: -0.1 },
  callout: { fontFamily: family, fontSize: 14, lineHeight: 19, fontWeight: '400' },
  footnote: { fontFamily: family, fontSize: 13, lineHeight: 17, fontWeight: '400' },
  caption: { fontFamily: familyMedium, fontSize: 11, lineHeight: 13, fontWeight: '600', letterSpacing: 0.3 },
} as const;

export type TypeVariant = keyof typeof type;

export function useTheme() {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  return { colors: dark ? palette.dark : palette.light, dark };
}

/**
 * Motion: short ease-out timings, no spring overshoot. Keep every animation subtle
 * (small scale changes, ≤ 250 ms) so the app feels calm rather than bouncy.
 */
export const motion = {
  fast: 110,
  base: 180,
  slow: 250,
} as const;
