import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { Text, View } from 'react-native';
import { AuthProvider, useAuth } from '@/context/auth';
import { ThemeProvider as AppThemeProvider, useThemeContext } from '@/context/theme';

void SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  initialRouteName: '(app)',
  '(app)': {
    initialRouteName: '(home)',
  },
};

function RootNavigator() {
  const { scheme, colors } = useThemeContext();
  const { isLoggedIn, authError } = useAuth();
  const ready = isLoggedIn !== null || authError;

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <NavigationThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      {authError ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background }}>
          <Text style={{ color: colors.onSurface }}>Unable to check saved sign-in information. Please restart the app.</Text>
        </View>
      ) : (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={isLoggedIn === true}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={isLoggedIn === false}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
      )}
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </AppThemeProvider>
  );
}
