import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme as useDeviceColorScheme } from 'react-native';
import {
  ThemeColors,
  ColorScheme,
  darkColors,
  lightColors,
  withAlpha,
} from '@/constants/theme';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemeContextValue {
  mode: ThemeMode;
  scheme: ColorScheme;
  isDark: boolean;
  colors: ThemeColors;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  withAlpha: (color: string, alpha: number) => string;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

interface ThemeProviderProps {
  children: React.ReactNode;
  initialMode?: ThemeMode;
}

export function ThemeProvider({ children, initialMode = 'system' }: ThemeProviderProps) {
  const deviceColorScheme = useDeviceColorScheme();
  const [mode, setMode] = useState<ThemeMode>(initialMode);

  const scheme: ColorScheme = useMemo(() => {
    if (mode === 'system') {
      return deviceColorScheme === 'light' ? 'light' : 'dark';
    }
    return mode;
  }, [mode, deviceColorScheme]);

  const colors = useMemo(() => {
    return scheme === 'light' ? lightColors : darkColors;
  }, [scheme]);

  const isDark = scheme === 'dark';

  const toggleTheme = () => {
    setMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const value: ThemeContextValue = useMemo(
    () => ({
      mode,
      scheme,
      isDark,
      colors,
      setMode,
      toggleTheme,
      withAlpha,
    }),
    [mode, scheme, isDark, colors]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useThemeContext(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    return {
      mode: 'system',
      scheme: 'dark',
      isDark: true,
      colors: darkColors,
      setMode: () => {},
      toggleTheme: () => {},
      withAlpha,
    };
  }
  return context;
}
