import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { TIMING_FAST } from '@/constants/motion';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import PrimaryActionButton from '@/components/shared/PrimaryActionButton';
import MiloGlyph from '@/components/shared/MiloGlyph';
import type { LinkExit } from 'react-native-plaid-link-sdk';
import {
  createLinkToken,
  exchangePublicToken,
  getNetWorth,
  type NetWorth,
} from '@/services/plaid-api';
import { invalidateExpenseCache, subscribeToExpenseUpdates } from '@/services/expenses-api';
import {
  getBudgetsSummary,
  subscribeToBudgetUpdates,
  type BudgetGroupData,
} from '@/services/budgets-api';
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

function toHomeBudget(
  group: BudgetGroupData,
  index: number,
  colors: ThemeColors,
): HomeBudget {
  const spent = group.spent;
  const limit = group.limit;
  const percentage = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const remaining = limit - spent;
  const isOver = remaining < 0;

  const paletteColors = [
    colors.primary,
    colors.secondary,
    colors.tertiary,
    colors.accentCyan,
  ];
  const baseColor = paletteColors[index % paletteColors.length];

  let progressColor = baseColor;
  if (isOver || percentage >= 100) {
    progressColor = colors.error;
  } else if (percentage >= 85) {
    progressColor = colors.warning;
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
    iconColor: isOver ? colors.error : baseColor,
    iconBgColor: withAlpha(isOver ? colors.error : baseColor, 0.14),
    progressColor,
    isOver,
  };
}

export default function AppHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const { colors, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [isConnectingBank, setIsConnectingBank] = useState(false);
  const [isExchangingBank, setIsExchangingBank] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [netWorthData, setNetWorthData] = useState<NetWorth | null>(null);

  const [rawGroups, setRawGroups] = useState<BudgetGroupData[]>([]);
  const [loadingBudgets, setLoadingBudgets] = useState(true);
  const isFirstBudgetLoad = useRef(true);

  const budgets = useMemo(
    () => rawGroups.map((group, idx) => toHomeBudget(group, idx, colors)),
    [rawGroups, colors],
  );

  const loadNetWorth = useCallback(async () => {
    try {
      const data = await getNetWorth();
      setNetWorthData(data);
    } catch {
      // Keep existing balance if offline
    }
  }, []);

  const loadBudgets = useCallback(async () => {
    try {
      const data = await getBudgetsSummary();
      const validGroups = (data.groups || []).filter((g) => g.limit > 0);
      setRawGroups(validGroups);
      isFirstBudgetLoad.current = false;
    } catch {
      // Keep existing budgets if offline
    } finally {
      setLoadingBudgets(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getNetWorth()
      .then((data) => {
        if (active) setNetWorthData(data);
      })
      .catch(() => {});

    getBudgetsSummary()
      .then((data) => {
        if (!active) return;
        const validGroups = (data.groups || []).filter((g) => g.limit > 0);
        setRawGroups(validGroups);
        isFirstBudgetLoad.current = false;
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingBudgets(false);
      });

    const unsubscribeExpenses = subscribeToExpenseUpdates(() => {
      void loadNetWorth();
      void loadBudgets();
    });

    const unsubscribeBudgets = subscribeToBudgetUpdates(() => {
      void loadBudgets();
    });

    return () => {
      active = false;
      unsubscribeExpenses();
      unsubscribeBudgets();
    };
  }, [loadNetWorth, loadBudgets]);

  useFocusEffect(
    useCallback(() => {
      void loadNetWorth();
      void loadBudgets();
    }, [loadNetWorth, loadBudgets]),
  );

  const handleSignOut = () => {
    Alert.alert('Sign out', 'Sign out of Milo on this device?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch (error) {
            console.error('Failed to sign out', error);
          }
        },
      },
    ]);
  };

  const handlePlaidSuccess = async (publicToken: string) => {
    setIsExchangingBank(true);
    try {
      const response = await exchangePublicToken(publicToken);
      if (response.sync_summary?.status === 'failed') {
        setLinkError(
          'Bank connected, but sync failed: ' +
            (response.sync_summary.failure_reason || 'unknown error'),
        );
        setLinkMessage(null);
      } else {
        setLinkMessage('Bank connected and syncing.');
        setLinkError(null);
      }
      invalidateExpenseCache();
      void loadNetWorth();
      void loadBudgets();
    } catch (error) {
      setLinkError(
        error instanceof Error
          ? error.message
          : 'Could not connect to Plaid. Please try again.',
      );
      setLinkMessage(null);
    } finally {
      setIsExchangingBank(false);
    }
  };

  const handlePlaidExit = (exit: LinkExit) => {
    if (exit.error) {
      setLinkError(
        exit.error.displayMessage ||
          exit.error.errorMessage ||
          'Plaid Link could not finish.',
      );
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
          ? 'Plaid Link requires a native development build (`npx expo run:android` or `npx expo run:ios`).'
          : message || 'Could not connect to Plaid. Please try again.',
      );
    } finally {
      setIsConnectingBank(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([loadNetWorth(), loadBudgets()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadNetWorth, loadBudgets]);

  const onRefreshComplete = useCallback(() => setRefreshing(false), []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.container,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surfaceContainer}
          />
        }
      >
        {/* Top Utility Header */}
        <View style={styles.topHeader}>
          <View style={styles.brandRow}>
            <MiloGlyph
              size={26}
              variant="badge"
              color={colors.onPrimaryContainer}
              shellColor={colors.primaryContainer}
            />
            <Text style={styles.brandText}>
              milo<Text style={styles.brandDot}>.</Text>
            </Text>
          </View>

          <View style={styles.headerActions}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              onPress={toggleTheme}
              haptic="selection"
              scale={0.92}
              style={styles.headerIconBtn}
            >
              <MaterialIcons
                name={isDark ? 'light-mode' : 'dark-mode'}
                size={20}
                color={colors.onSurfaceVariant}
              />
            </PressableScale>

            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              onPress={handleSignOut}
              haptic="light"
              scale={0.92}
              style={styles.headerIconBtn}
            >
              <MaterialIcons
                name="logout"
                size={19}
                color={colors.onSurfaceVariant}
              />
            </PressableScale>
          </View>
        </View>

        <NetWorthCard
          amount={netWorthData?.net_worth ?? 0}
          currency={netWorthData?.currency ?? 'USD'}
          totalAssets={netWorthData?.total_assets}
          totalLiabilities={netWorthData?.total_liabilities}
          accountCount={netWorthData?.account_count}
          manualCash={netWorthData?.manual_cash}
        />

        <View style={styles.budgetSection}>
          <View style={styles.budgetHeader}>
            <Text style={styles.sectionHeading}>Budgets</Text>
            {budgets.length > 0 && (
              <PressableScale
                hitSlop={10}
                haptic="selection"
                scale={0.96}
                onPress={() => router.push('/(app)/budgets' as any)}
                accessibilityRole="button"
                accessibilityLabel="View all budgets"
                style={styles.seeAllBtn}
              >
                <Text style={styles.seeAllText}>All budgets</Text>
                <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
              </PressableScale>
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
            <PressableScale
              onPress={() => router.push('/(app)/budgets' as any)}
              haptic="light"
              scale={0.985}
              style={styles.emptyBudgetCard}
              accessibilityRole="button"
              accessibilityLabel="No budgets set yet. Tap to manage budgets."
            >
              <View style={styles.emptyBudgetIcon}>
                <MaterialIcons name="account-balance-wallet" size={20} color={colors.primary} />
              </View>
              <Text style={styles.emptyBudgetTitle}>Set monthly category limits</Text>
              <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
            </PressableScale>
          )}
        </View>

        <RecentActivity
          isRefreshing={refreshing}
          onRefreshComplete={onRefreshComplete}
        />

        {Platform.OS !== 'web' && (
          <View style={styles.bankActionArea}>
            <PrimaryActionButton
              label="Connect bank"
              accessibilityLabel="Connect bank"
              icon="account-balance"
              isLoading={isConnectingBank || isExchangingBank}
              onPress={() => void handleConnectBank()}
            />

            {linkError && (
              <Animated.View
                entering={FadeInDown.duration(TIMING_FAST)}
                style={[styles.statusBanner, styles.errorBanner]}
                accessibilityRole="alert"
              >
                <MaterialIcons name="error-outline" size={18} color={colors.errorText} />
                <Text style={styles.errorMessage}>{linkError}</Text>
                <PressableScale
                  hitSlop={10}
                  onPress={() => setLinkError(null)}
                  accessibilityLabel="Dismiss error"
                  style={styles.dismissBtn}
                >
                  <MaterialIcons name="close" size={16} color={colors.errorText} />
                </PressableScale>
              </Animated.View>
            )}

            {linkMessage && (
              <Animated.View
                entering={FadeInDown.duration(TIMING_FAST)}
                style={[styles.statusBanner, styles.successBanner]}
                accessibilityRole="alert"
              >
                <MaterialIcons name="check-circle-outline" size={18} color={colors.primary} />
                <Text style={styles.successMessage}>{linkMessage}</Text>
                <PressableScale
                  hitSlop={10}
                  onPress={() => setLinkMessage(null)}
                  accessibilityLabel="Dismiss message"
                  style={styles.dismissBtn}
                >
                  <MaterialIcons name="close" size={16} color={colors.primary} />
                </PressableScale>
              </Animated.View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    container: {
      flexGrow: 1,
      gap: spacing.lg,
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.sm,
      backgroundColor: colors.surface,
    },
    topHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    brandText: {
      ...typography.headlineMd,
      fontWeight: '700',
      color: colors.onSurface,
      letterSpacing: -0.6,
    },
    brandDot: {
      color: colors.primary,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    headerIconBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    budgetSection: {
      gap: spacing.smMd,
    },
    budgetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
    },
    sectionHeading: {
      ...typography.headlineSm,
      color: colors.onSurface,
    },
    seeAllBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 36,
      paddingLeft: spacing.sm,
    },
    seeAllText: {
      ...typography.labelMd,
      color: colors.primary,
      fontWeight: '600',
    },
    budgetRow: {
      gap: spacing.smMd,
    },
    emptyBudgetCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      minHeight: 60,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    emptyBudgetIcon: {
      width: 38,
      height: 38,
      borderRadius: borderRadius.md,
      backgroundColor: withAlpha(colors.primary, 0.14),
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyBudgetTitle: {
      ...typography.titleSm,
      color: colors.onSurface,
      flex: 1,
    },
    bankActionArea: {
      gap: spacing.smMd,
    },
    statusBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.smMd,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
    },
    errorBanner: {
      backgroundColor: colors.errorMuted,
      borderColor: colors.errorBorder,
    },
    successBanner: {
      backgroundColor: colors.positiveMuted,
      borderColor: withAlpha(colors.primary, 0.28),
    },
    errorMessage: {
      ...typography.bodySm,
      color: colors.errorText,
      flex: 1,
    },
    successMessage: {
      ...typography.bodySm,
      color: colors.primary,
      flex: 1,
    },
    dismissBtn: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
