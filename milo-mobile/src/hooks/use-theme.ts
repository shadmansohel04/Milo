import { useContext, useMemo } from 'react';
import { useColorScheme as useDeviceColorScheme } from 'react-native';
import {
  ThemeColors,
  ColorScheme,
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
  const contextValue = useContext(ThemeContext);
  const rawScheme = useDeviceColorScheme();
  const deviceScheme: ColorScheme = rawScheme === 'light' ? 'light' : 'dark';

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
