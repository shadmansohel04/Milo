import { useContext, useMemo } from 'react';
import { useColorScheme as useDeviceColorScheme } from 'react-native';
import {
  ThemeColors,
  ColorScheme,
  darkColors,
  lightColors,
  withAlpha,
  getTheme,
} from '@/constants/theme';
import { ThemeContext, ThemeMode } from '@/context/theme';

export type UseThemeReturn = ThemeColors & {
  colors: ThemeColors;
  isDark: boolean;
  scheme: ColorScheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  withAlpha: (color: string, alpha: number) => string;
};

export function useTheme(): UseThemeReturn {
  let contextValue = null;
  try {
    contextValue = useContext(ThemeContext);
  } catch {
    // Outside React context dispatcher (e.g. non-rendered unit test)
  }

  let deviceScheme: ColorScheme = 'dark';
  try {
    const rawScheme = useDeviceColorScheme();
    if (rawScheme === 'light') deviceScheme = 'light';
  } catch {
    // Fallback if useDeviceColorScheme unavailable
  }

  return useMemo(() => {
    if (contextValue) {
      return {
        ...contextValue.colors,
        colors: contextValue.colors,
        isDark: contextValue.isDark,
        scheme: contextValue.scheme,
        mode: contextValue.mode,
        setMode: contextValue.setMode,
        toggleTheme: contextValue.toggleTheme,
        withAlpha: contextValue.withAlpha,
      };
    }

    const fallbackColors = getTheme(deviceScheme);
    return {
      ...fallbackColors,
      colors: fallbackColors,
      isDark: deviceScheme === 'dark',
      scheme: deviceScheme,
      mode: 'system',
      setMode: () => {},
      toggleTheme: () => {},
      withAlpha,
    };
  }, [contextValue, deviceScheme]);
}
