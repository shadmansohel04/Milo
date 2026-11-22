import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useTheme } from '@/hooks/use-theme';

export const unstable_settings = {
  initialRouteName: '(home)',
};

export default function AppLayout() {
  const theme = useTheme();

  return (
    <Tabs
      initialRouteName="(home)"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.outline,
        tabBarStyle: {
          backgroundColor: theme.surfaceContainer,
          borderTopColor: theme.outlineVariant,
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <Ionicons name="home-outline" size={24} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="milo"
        options={{
          title: 'Milo',
          tabBarLabel: () => null,
          tabBarIcon: () => (
            <View
              style={{
                backgroundColor: theme.primaryContainer,
                width: 54,
                height: 54,
                borderRadius: 30,
                justifyContent: 'center',
                alignItems: 'center',
                shadowColor: theme.primaryContainer,
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.25,
                shadowRadius: 3,
                elevation: 3,
              }}
            >
              <Ionicons name="sparkles" size={22} color={theme.onPrimaryContainer} />
            </View>
          ),
        }}
      />

      <Tabs.Screen
        name="add-expense"
        options={{
          title: 'Cash',
          tabBarIcon: ({ color }) => (
            <Ionicons name="cash-outline" size={24} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="budgets"
        options={{
          title: 'Budgets',
          tabBarIcon: ({ color }) => (
            <Ionicons name="wallet-outline" size={24} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
