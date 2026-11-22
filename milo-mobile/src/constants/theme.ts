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
  onPrimaryContainer: '#00422b',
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
  background: '#101418',
  onBackground: '#e0e3e8',
  surface: '#101418',
  surfaceDim: '#101418',
  surfaceBright: '#363a3e',
  surfaceContainerLowest: '#0b0f13',
  surfaceContainerLow: '#181c20',
  surfaceContainer: '#1c2024',
  surfaceContainerHigh: '#262a2f',
  surfaceContainerHighest: '#31353a',
  surfaceVariant: '#31353a',
  onSurface: '#e0e3e8',
  onSurfaceVariant: '#bbcabf',
  surfaceTint: '#4edea3',
  inverseSurface: '#e0e3e8',
  inverseOnSurface: '#2d3135',

  // Outline & Error
  outline: '#86948a',
  outlineVariant: '#3c4a42',
  error: '#ffb4ab',
  errorText: '#BA1A1A',
  onError: '#690005',
  errorContainer: '#93000a',
  onErrorContainer: '#ffdad6',

  // Extended Semantic Design Tokens
  scrim: 'rgba(0, 0, 0, 0.75)',
  shadow: '#000000',
  borderSubtle: 'rgba(255, 255, 255, 0.08)',
  borderFaint: 'rgba(255, 255, 255, 0.04)',
  surfaceTranslucent: 'rgba(16, 20, 24, 0.85)',
  onBrand: '#ffffff',
  link: '#4edea3',
  errorMuted: 'rgba(186, 26, 26, 0.12)',
  errorBorder: 'rgba(239, 68, 68, 0.3)',
  transparent: 'transparent',
} as const;

/**
 * Material Design 3 Light Theme Palette for Milo
 */
export const lightColors: ThemeColors = {
  // Primary
  primary: '#006c49',
  onPrimary: '#ffffff',
  primaryContainer: '#6ffbbe',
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
  tertiary: '#3d6473',
  onTertiary: '#ffffff',
  tertiaryContainer: '#c1e9fb',
  onTertiaryContainer: '#001f29',
  tertiaryFixed: '#68fcbf',
  tertiaryFixedDim: '#45dfa4',
  onTertiaryFixed: '#002114',
  onTertiaryFixedVariant: '#005137',

  // Surface & Background
  background: '#f5f7f5',
  onBackground: '#191c1a',
  surface: '#f5f7f5',
  surfaceDim: '#d8dcd7',
  surfaceBright: '#f5f7f5',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#eff3ef',
  surfaceContainer: '#e9ede9',
  surfaceContainerHigh: '#e3e7e3',
  surfaceContainerHighest: '#dde2de',
  surfaceVariant: '#dde5df',
  onSurface: '#191c1a',
  onSurfaceVariant: '#414943',
  surfaceTint: '#006c49',
  inverseSurface: '#2e312f',
  inverseOnSurface: '#eff1ed',

  // Outline & Error
  outline: '#717973',
  outlineVariant: '#c1c9c3',
  error: '#ba1a1a',
  errorText: '#ba1a1a',
  onError: '#ffffff',
  errorContainer: '#ffdad6',
  onErrorContainer: '#410002',

  // Extended Semantic Design Tokens
  scrim: 'rgba(0, 0, 0, 0.45)',
  shadow: '#000000',
  borderSubtle: 'rgba(0, 0, 0, 0.08)',
  borderFaint: 'rgba(0, 0, 0, 0.04)',
  surfaceTranslucent: 'rgba(245, 247, 245, 0.88)',
  onBrand: '#ffffff',
  link: '#006c49',
  errorMuted: 'rgba(186, 26, 26, 0.08)',
  errorBorder: 'rgba(186, 26, 26, 0.25)',
  transparent: 'transparent',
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
 * Converted from rem to unitless pixels (1rem = 16px)
 */
export const spacing = {
  xs: 4,      // 0.25rem
  sm: 8,      // 0.5rem
  md: 16,     // 1rem
  lg: 24,     // 1.5rem
  xl: 42,     // 2.25rem
  xxl: 80,    // 5rem
  margin: 20, // 1.25rem
  marginTop: 60, // 1.25rem
  gutter: 16, // 1rem
} as const;

export const borderRadius = {
  DEFAULT: 4, // 0.25rem
  sm: 4,      // 0.25rem
  md: 6,      // 0.375rem
  lg: 8,      // 0.5rem
  xl: 12,     // 0.75rem
  xxl: 24,    // 1.5rem
  full: 9999,
} as const;

/**
 * Note: Ensure you load the exact font weights via expo-font or react-native-asset.
 * On Android/iOS, custom fonts often require weight-specific family names
 * (e.g., 'PlusJakartaSans-Bold') depending on your font setup.
 */
export const fontFamilies = {
  jakarta: 'Plus Jakarta Sans',
  inter: 'Inter',
} as const;

export const typography: Record<string, TextStyle> = {
  headlineXl: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 40,
    lineHeight: 48,
    letterSpacing: -1.2, // -0.03em * 40
    fontWeight: '700',
  },
  headlineXlMobile: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.8, // -0.025em * 32
    fontWeight: '700',
  },
  headlineLg: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.64, // -0.02em * 32
    fontWeight: '600',
  },
  headlineLgMobile: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 26,
    lineHeight: 34,
    letterSpacing: -0.52, // -0.02em * 26
    fontWeight: '600',
  },
  headlineMd: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: -0.33, // -0.015em * 22
    fontWeight: '600',
  },
  headlineSm: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 18,
    lineHeight: 26,
    letterSpacing: -0.18, // -0.01em * 18
    fontWeight: '600',
  },
  titleMd: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
  },
  titleSm: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  metricDisplay: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -1.08, // -0.03em * 36
    fontWeight: '700',
  },
  metricDisplayMobile: {
    fontFamily: fontFamilies.jakarta,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.7, // -0.025em * 28
    fontWeight: '700',
  },
  bodyLg: {
    fontFamily: fontFamilies.inter,
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: -0.16, // -0.01em * 16
    fontWeight: '400',
  },
  bodyMd: {
    fontFamily: fontFamilies.inter,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: '400',
  },
  bodySm: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    lineHeight: 18,
    letterSpacing: 0.12, // 0.01em * 12
    fontWeight: '400',
  },
  labelLg: {
    fontFamily: fontFamilies.inter,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14, // 0.01em * 14
    fontWeight: '600',
  },
  labelMd: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24, // 0.02em * 12
    fontWeight: '500',
  },
  labelSm: {
    fontFamily: fontFamilies.inter,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6, // 0.06em * 10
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
  withAlpha,
  getTheme,
} as const;

export type AppTheme = typeof theme;
export default theme;
