import { TextStyle } from 'react-native';

export type ThemeColors = {
  // Primary
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  primaryFixed: string;
  primaryFixedDim: string;
  onPrimaryFixed: string;
  onPrimaryFixedVariant: string;
  inversePrimary: string;

  // Secondary
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  secondaryFixed: string;
  secondaryFixedDim: string;
  onSecondaryFixed: string;
  onSecondaryFixedVariant: string;

  // Tertiary
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  tertiaryFixed: string;
  tertiaryFixedDim: string;
  onTertiaryFixed: string;
  onTertiaryFixedVariant: string;

  // Surface & Background
  background: string;
  onBackground: string;
  surface: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  surfaceVariant: string;
  onSurface: string;
  onSurfaceVariant: string;
  surfaceTint: string;
  inverseSurface: string;
  inverseOnSurface: string;

  // Outline & Error
  outline: string;
  outlineVariant: string;
  error: string;
  errorText: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;

  // Extended Semantic Design Tokens
  scrim: string;
  shadow: string;
  borderSubtle: string;
  borderFaint: string;
  surfaceTranslucent: string;
  onBrand: string;
  link: string;
  errorMuted: string;
  errorBorder: string;
  transparent: string;
  warning: string;
  warningMuted: string;
  positive: string;
  positiveMuted: string;
  accentCyan: string;
};

export type ThemeColor = keyof ThemeColors;
export type ColorScheme = 'light' | 'dark';

/**
 * Material Design 3 Dark Theme Palette for Milo
 */
export const darkColors: ThemeColors = {
  // Primary
  primary: '#4edea3',
  onPrimary: '#003824',
  primaryContainer: '#10b981',
  onPrimaryContainer: '#00291a',
  primaryFixed: '#6ffbbe',
  primaryFixedDim: '#4edea3',
  onPrimaryFixed: '#002113',
  onPrimaryFixedVariant: '#005236',
  inversePrimary: '#006c49',

  // Secondary
  secondary: '#95d3ba',
  onSecondary: '#003829',
  secondaryContainer: '#0b513d',
  onSecondaryContainer: '#83c2a9',
  secondaryFixed: '#b0f0d6',
  secondaryFixedDim: '#95d3ba',
  onSecondaryFixed: '#002117',
  onSecondaryFixedVariant: '#0b513d',

  // Tertiary
  tertiary: '#45dfa4',
  onTertiary: '#003825',
  tertiaryContainer: '#00b982',
  onTertiaryContainer: '#00422c',
  tertiaryFixed: '#68fcbf',
  tertiaryFixedDim: '#45dfa4',
  onTertiaryFixed: '#002114',
  onTertiaryFixedVariant: '#005137',

  // Surface & Background
  background: '#0d1115',
  onBackground: '#e4e8ec',
  surface: '#0d1115',
  surfaceDim: '#0b0f13',
  surfaceBright: '#363a3e',
  surfaceContainerLowest: '#080b0e',
  surfaceContainerLow: '#14191e',
  surfaceContainer: '#1a2026',
  surfaceContainerHigh: '#222930',
  surfaceContainerHighest: '#2d353e',
  surfaceVariant: '#2d353e',
  onSurface: '#e4e8ec',
  onSurfaceVariant: '#a8b6ad',
  surfaceTint: '#4edea3',
  inverseSurface: '#e4e8ec',
  inverseOnSurface: '#2d3135',

  // Outline & Error
  outline: '#7f8d84',
  outlineVariant: '#34413a',
  error: '#ffb4ab',
  errorText: '#ff897d',
  onError: '#690005',
  errorContainer: '#93000a',
  onErrorContainer: '#ffdad6',

  // Extended Semantic Design Tokens
  scrim: 'rgba(0, 0, 0, 0.72)',
  shadow: '#000000',
  borderSubtle: 'rgba(255, 255, 255, 0.08)',
  borderFaint: 'rgba(255, 255, 255, 0.04)',
  surfaceTranslucent: 'rgba(13, 17, 21, 0.90)',
  onBrand: '#ffffff',
  link: '#4edea3',
  errorMuted: 'rgba(255, 137, 125, 0.12)',
  errorBorder: 'rgba(255, 137, 125, 0.28)',
  transparent: 'transparent',
  warning: '#fbbf24',
  warningMuted: 'rgba(251, 191, 36, 0.14)',
  positive: '#4edea3',
  positiveMuted: 'rgba(78, 222, 163, 0.14)',
  accentCyan: '#5eead4',
} as const;

/**
 * Material Design 3 Light Theme Palette for Milo
 */
export const lightColors: ThemeColors = {
  // Primary
  primary: '#006c49',
  onPrimary: '#ffffff',
  primaryContainer: '#10b981',
  onPrimaryContainer: '#002113',
  primaryFixed: '#6ffbbe',
  primaryFixedDim: '#4edea3',
  onPrimaryFixed: '#002113',
  onPrimaryFixedVariant: '#005236',
  inversePrimary: '#4edea3',

  // Secondary
  secondary: '#4c6358',
  onSecondary: '#ffffff',
  secondaryContainer: '#ceebd9',
  onSecondaryContainer: '#072017',
  secondaryFixed: '#b0f0d6',
  secondaryFixedDim: '#95d3ba',
  onSecondaryFixed: '#002117',
  onSecondaryFixedVariant: '#0b513d',

  // Tertiary
  tertiary: '#0f766e',
  onTertiary: '#ffffff',
  tertiaryContainer: '#ccfbf1',
  onTertiaryContainer: '#042f2e',
  tertiaryFixed: '#68fcbf',
  tertiaryFixedDim: '#45dfa4',
  onTertiaryFixed: '#002114',
  onTertiaryFixedVariant: '#005137',

  // Surface & Background
  background: '#f4f6f4',
  onBackground: '#151917',
  surface: '#f4f6f4',
  surfaceDim: '#dde2dd',
  surfaceBright: '#ffffff',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#ffffff',
  surfaceContainer: '#edf1ed',
  surfaceContainerHigh: '#e4e9e4',
  surfaceContainerHighest: '#dae0da',
  surfaceVariant: '#dae0da',
  onSurface: '#151917',
  onSurfaceVariant: '#4a544d',
  surfaceTint: '#006c49',
  inverseSurface: '#2e312f',
  inverseOnSurface: '#eff1ed',

  // Outline & Error
  outline: '#6a746d',
  outlineVariant: '#c7d0c9',
  error: '#ba1a1a',
  errorText: '#ba1a1a',
  onError: '#ffffff',
  errorContainer: '#ffdad6',
  onErrorContainer: '#410002',

  // Extended Semantic Design Tokens
  scrim: 'rgba(15, 20, 18, 0.48)',
  shadow: '#0f1412',
  borderSubtle: 'rgba(15, 20, 18, 0.08)',
  borderFaint: 'rgba(15, 20, 18, 0.04)',
  surfaceTranslucent: 'rgba(244, 246, 244, 0.92)',
  onBrand: '#ffffff',
  link: '#006c49',
  errorMuted: 'rgba(186, 26, 26, 0.08)',
  errorBorder: 'rgba(186, 26, 26, 0.24)',
  transparent: 'transparent',
  warning: '#b45309',
  warningMuted: 'rgba(180, 83, 9, 0.10)',
  positive: '#006c49',
  positiveMuted: 'rgba(0, 108, 73, 0.10)',
  accentCyan: '#0f766e',
} as const;

/**
 * Backward compatibility: default colors pointer (defaults to dark palette)
 */
export const colors = darkColors;

/**
 * Helper to get theme tokens for a given scheme
 */
export function getTheme(scheme?: 'light' | 'dark' | null): ThemeColors {
  return scheme === 'light' ? lightColors : darkColors;
}

/**
 * Helper to produce rgba color strings from any hex/rgb color token with dynamic opacity.
 * Allows switching base color schemes without breaking opacity tints.
 */
export function withAlpha(color: string, alpha: number): string {
  if (!color) return `rgba(0, 0, 0, ${alpha})`;

  if (color === 'transparent') return 'transparent';

  if (color.startsWith('rgba') || color.startsWith('rgb')) {
    const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (match) {
      return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`;
    }
    return color;
  }

  let hex = color.replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map((char) => char + char).join('');
  }

  if (hex.length === 6) {
    const num = parseInt(hex, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  return color;
}

/**
 * Strict 4pt/8pt spacing grid
 */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  smMd: 12,
  md: 16,
  mdLg: 20,
  lg: 24,
  xl: 32,
  xxl: 64,
  margin: 20,
  marginTop: 48,
  gutter: 16,
  tabBarClearance: 96,
} as const;

export const borderRadius = {
  DEFAULT: 4,
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 24,
  full: 9999,
} as const;

export const fontFamilies = {
  jakarta: 'Plus Jakarta Sans',
  inter: 'Inter',
} as const;

export const tabularNums: TextStyle = {
  fontVariant: ['tabular-nums'],
};

export const typography: Record<string, TextStyle> = {
  headlineXl: {
    fontSize: 40,
    lineHeight: 48,
    letterSpacing: -1.2,
    fontWeight: '700',
  },
  headlineXlMobile: {
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.8,
    fontWeight: '700',
  },
  headlineLg: {
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
    fontWeight: '700',
  },
  headlineLgMobile: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.52,
    fontWeight: '700',
  },
  headlineMd: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.35,
    fontWeight: '600',
  },
  headlineSm: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    fontWeight: '600',
  },
  titleMd: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.15,
    fontWeight: '600',
  },
  titleMediumMobile: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
    fontWeight: '600',
  },
  titleSm: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
  metricDisplay: {
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -1.0,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricDisplayMobile: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.75,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  bodyLg: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.1,
    fontWeight: '400',
  },
  bodyMd: {
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: '400',
  },
  bodySm: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    fontWeight: '400',
  },
  labelLg: {
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    fontWeight: '600',
  },
  labelMd: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    fontWeight: '500',
  },
  labelSm: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    fontWeight: '600',
  },
} as const;

export const theme = {
  colors,
  darkColors,
  lightColors,
  spacing,
  borderRadius,
  fontFamilies,
  typography,
  tabularNums,
  withAlpha,
  getTheme,
} as const;

export type AppTheme = typeof theme;
export default theme;
