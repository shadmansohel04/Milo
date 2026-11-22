import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import theme, { withAlpha } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import PrimaryActionButton from '@/components/shared/PrimaryActionButton';
import type { LinkExit } from 'react-native-plaid-link-sdk';
import { createLinkToken, exchangePublicToken, getNetWorth } from '@/services/plaid-api';
import { invalidateExpenseCache, subscribeToExpenseUpdates } from '@/services/expenses-api';
import { getBudgetsSummary, subscribeToBudgetUpdates, type BudgetGroupData } from '@/services/budgets-api';
import RecentActivity from '@/components/RecentActivity';
import NetWorthCard from '@/components/NetWorthCard';
import BudgetCard, { BudgetCardSkeleton } from '@/components/BudgetCard';
import { SkeletonGroup } from '@/components/shared/Skeleton';

interface HomeBudget {
  id: string;
  title: string;
  spentAmount: string;
  totalAmount: string;
  leftAmount: string;
  percentage: number;
  iconName: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  iconBgColor: string;
  progressColor: string;
  isOver: boolean;
}

function formatCurrency(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded)
    ? `$${rounded.toLocaleString('en-US')}`
    : `$${rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const BUDGET_PALETTES = [
  { color: theme.colors.primary },
  { color: theme.colors.secondary },
  { color: theme.colors.tertiary },
  { color: theme.colors.primaryFixedDim },
];

function toHomeBudget(group: BudgetGroupData, index: number): HomeBudget {
  const spent = group.spent;
  const limit = group.limit;
  const percentage = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const remaining = limit - spent;
  const isOver = remaining < 0;

  const palette = BUDGET_PALETTES[index % BUDGET_PALETTES.length];

  let progressColor = palette.color;
  if (isOver || percentage >= 100) {
    progressColor = theme.colors.error;
  } else if (percentage >= 85) {
    progressColor = theme.colors.tertiary;
  }

  const iconName = (
    group.icon && group.icon in MaterialIcons.glyphMap
      ? group.icon
      : 'folder'
  ) as keyof typeof MaterialIcons.glyphMap;

  return {
    id: String(group.id),
    title: group.name,
    spentAmount: formatCurrency(spent),
    totalAmount: formatCurrency(limit),
    leftAmount: formatCurrency(Math.abs(remaining)),
    percentage,
    iconName,
    iconColor: isOver ? theme.colors.error : palette.color,
    iconBgColor: withAlpha(isOver ? theme.colors.error : palette.color, 0.15),
    progressColor,
    isOver,
  };
}

export default function AppHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  
  const [isConnectingBank, setIsConnectingBank] = useState(false);
  const [isExchangingBank, setIsExchangingBank] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [netWorth, setNetWorth] = useState<number>(0);

  const [budgets, setBudgets] = useState<HomeBudget[]>([]);
  const [loadingBudgets, setLoadingBudgets] = useState(true);
  const isFirstBudgetLoad = useRef(true);

  const loadNetWorth = useCallback(async () => {
    try {
      const data = await getNetWorth();
      setNetWorth(data.net_worth);
    } catch {
      // Keep existing balance if offline
    }
  }, []);

  const loadBudgets = useCallback(async (isRefresh = false) => {
    try {
      if (!isRefresh && isFirstBudgetLoad.current) {
        setLoadingBudgets(true);
      }
      const data = await getBudgetsSummary();
      const validGroups = (data.groups || []).filter((g) => g.limit > 0);
      setBudgets(validGroups.map(toHomeBudget));
      isFirstBudgetLoad.current = false;
    } catch {
      // Keep existing budgets if offline
    } finally {
      setLoadingBudgets(false);
    }
  }, []);

  useEffect(() => {
    void loadNetWorth();
    void loadBudgets();

    const unsubscribeExpenses = subscribeToExpenseUpdates(() => {
      void loadNetWorth();
      void loadBudgets(true);
    });

    const unsubscribeBudgets = subscribeToBudgetUpdates(() => {
      void loadBudgets(true);
    });

    return () => {
      unsubscribeExpenses();
      unsubscribeBudgets();
    };
  }, [loadNetWorth, loadBudgets]);

  useFocusEffect(
    useCallback(() => {
      void loadNetWorth();
      void loadBudgets(true);
    }, [loadNetWorth, loadBudgets]),
  );

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Failed to sign out', error);
    }
  };

  const handlePlaidSuccess = async (publicToken: string) => {
    setIsExchangingBank(true);
    try {
      const response = await exchangePublicToken(publicToken);
      if (response.sync_summary?.status === 'failed') {
        setLinkError(
          'Bank connected, but sync failed: ' + (response.sync_summary.failure_reason || 'unknown error'),
        );
        setLinkMessage(null);
      } else {
        setLinkMessage('Bank connection completed.');
        setLinkError(null);
      }
      invalidateExpenseCache();
      void loadNetWorth();
      void loadBudgets(true);
    } catch (error) {
      setLinkError(error instanceof Error ? error.message : 'Could not connect to Plaid. Please try again.');
      setLinkMessage(null);
    } finally {
      setIsExchangingBank(false);
    }
  };

  const handlePlaidExit = (exit: LinkExit) => {
    if (exit.error) {
      setLinkError(exit.error.displayMessage || exit.error.errorMessage || 'Plaid Link could not finish.');
      setLinkMessage(null);
    }
  };

  const handleConnectBank = async () => {
    setIsConnectingBank(true);
    setLinkError(null);
    setLinkMessage(null);

    try {
      const { createPlaidLinkSession } = await import('react-native-plaid-link-sdk');
      const { link_token } = await createLinkToken();
      const session = await createPlaidLinkSession({
        token: link_token,
        onSuccess: (success) => void handlePlaidSuccess(success.publicToken),
        onExit: handlePlaidExit,
        onEvent: (event) => console.info('Plaid Link event', event.eventName),
      });
      await session.open();
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setLinkError(
        message.includes('ReactNativePlaidLinkSdk')
          ? 'Plaid Link requires a native development build. Expo Go does not include the Plaid SDK; rebuild and launch the app with `npx expo run:android` or `npx expo run:ios`.'
          : message || 'Could not connect to Plaid. Please try again.',
      );
    } finally {
      setIsConnectingBank(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([loadNetWorth(), loadBudgets(true)]);
    } finally {
      setRefreshing(false);
    }
  }, [loadNetWorth, loadBudgets]);
  const onRefreshComplete = useCallback(() => setRefreshing(false), []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.surfaceContainer}
          />
        }
      >
        <NetWorthCard amount={netWorth} name="Member" />

        <View style={styles.budgetSection}>
          <View style={styles.budgetHeader}>
            <Text style={styles.sectionHeading}>Budgets</Text>
            {budgets.length > 0 && (
              <Pressable
                hitSlop={8}
                onPress={() => router.push('/(app)/budgets' as any)}
                accessibilityRole="button"
                accessibilityLabel="View all budgets"
              >
                <Text style={styles.seeAllText}>See all</Text>
              </Pressable>
            )}
          </View>

          {loadingBudgets && budgets.length === 0 ? (
            <SkeletonGroup>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.budgetRow}
              >
                <BudgetCardSkeleton />
                <BudgetCardSkeleton />
              </ScrollView>
            </SkeletonGroup>
          ) : budgets.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.budgetRow}
            >
              {budgets.map((budget) => (
                <BudgetCard
                  key={budget.id}
                  title={budget.title}
                  spentAmount={budget.spentAmount}
                  totalAmount={budget.totalAmount}
                  leftAmount={budget.leftAmount}
                  percentage={budget.percentage}
                  iconName={budget.iconName}
                  iconColor={budget.iconColor}
                  iconBgColor={budget.iconBgColor}
                  progressColor={budget.progressColor}
                  isOver={budget.isOver}
                  onPress={() => router.push('/(app)/budgets' as any)}
                />
              ))}
            </ScrollView>
          ) : (
            <Pressable
              onPress={() => router.push('/(app)/budgets' as any)}
              style={({ pressed }) => [
                styles.emptyBudgetCard,
                pressed && styles.emptyBudgetCardPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="No budgets set yet. Tap to manage budgets."
            >
              <View style={styles.emptyBudgetIcon}>
                <MaterialIcons name="account-balance-wallet" size={24} color={theme.colors.primary} />
              </View>
              <View style={styles.emptyBudgetContent}>
                <Text style={styles.emptyBudgetTitle}>No budgets yet</Text>
                <Text style={styles.emptyBudgetSubtitle}>
                  Set monthly category limits in the Budgets tab
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={20} color={theme.colors.outline} />
            </Pressable>
          )}
        </View>
        
        <RecentActivity 
          isRefreshing={refreshing} 
          onRefreshComplete={onRefreshComplete} 
        />
        
        {Platform.OS !== 'web' && (
          <PrimaryActionButton
            label="Connect bank"
            accessibilityLabel="Connect bank"
            icon="account-balance"
            isLoading={isConnectingBank || isExchangingBank}
            onPress={() => void handleConnectBank()}
          />
        )}
        {linkError && <Text style={styles.errorMessage} accessibilityRole="alert">{linkError}</Text>}
        {linkMessage && <Text style={styles.successMessage} accessibilityRole="alert">{linkMessage}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  container: {
    flexGrow: 1,
    gap: theme.spacing.lg,
    padding: theme.spacing.margin,
    paddingTop: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  budgetSection: {
    gap: theme.spacing.sm,
  },
  budgetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionHeading: {
    color: theme.colors.onSurface,
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '700',
  },
  seeAllText: {
    ...theme.typography.labelMd,
    color: theme.colors.primary,
  },
  budgetRow: {
    gap: theme.spacing.md,
  },
  emptyBudgetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surfaceContainer,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
  },
  emptyBudgetCardPressed: {
    opacity: 0.85,
  },
  emptyBudgetIcon: {
    width: 44,
    height: 44,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: withAlpha(theme.colors.primary, 0.15),
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBudgetContent: {
    flex: 1,
    gap: 2,
  },
  emptyBudgetTitle: {
    ...theme.typography.labelLg,
    color: theme.colors.onSurface,
  },
  emptyBudgetSubtitle: {
    ...theme.typography.bodySm,
    color: theme.colors.onSurfaceVariant,
  },
  errorMessage: {
    ...theme.typography.bodySm,
    color: theme.colors.error,
  },
  successMessage: {
    ...theme.typography.bodySm,
    color: theme.colors.primary,
  },
});