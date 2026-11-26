import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/use-theme';
import { selectionHaptic } from '@/utils/haptics';
import MiloGlyph from '@/components/shared/MiloGlyph';

export const unstable_settings = {
  initialRouteName: '(home)',
};

export default function AppLayout() {
  const { colors, withAlpha } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      initialRouteName="(home)"
      screenListeners={{
        tabPress: () => {
          void selectionHaptic();
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.outline,
        tabBarStyle: {
          backgroundColor: colors.surfaceContainerLow,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.borderSubtle,
          height: 58 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 6),
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="milo"
        options={{
          title: 'Milo',
          tabBarLabel: () => null,
          tabBarIcon: ({ focused }) => (
            <View
              style={{
                backgroundColor: colors.primaryContainer,
                width: 52,
                height: 52,
                borderRadius: 26,
                justifyContent: 'center',
                alignItems: 'center',
                borderWidth: focused ? 2 : 1,
                borderColor: focused ? colors.primaryFixed : withAlpha(colors.primaryFixed, 0.35),
                shadowColor: colors.shadow,
                shadowOffset: { width: 0, height: 3 },
                shadowOpacity: 0.22,
                shadowRadius: 6,
                elevation: 4,
              }}
            >
              <MiloGlyph
                size={30}
                variant="face"
                color={colors.onPrimaryContainer}
                shellColor={colors.primaryContainer}
                mood={focused ? 'speaking' : 'idle'}
              />
            </View>
          ),
        }}
      />

      <Tabs.Screen
        name="add-expense"
        options={{
          title: 'Cash',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'cash' : 'cash-outline'} size={22} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="budgets"
        options={{
          title: 'Budgets',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'wallet' : 'wallet-outline'} size={22} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
