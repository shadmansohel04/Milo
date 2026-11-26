import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  type ThemeColors,
} from '@/constants/theme';
import { TIMING_FAST, TIMING_NORMAL } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import SummaryCard from '@/components/categories/budgetPage/summaryCard';
import BudgetGroup, {
  BudgetAddItem,
  BudgetEditItem,
} from '@/components/categories/budgetPage/budgetGroup';
import { BudgetSkeletonContent } from '@/components/categories/budgetPage/BudgetSkeleton';
import BudgetModal, { BudgetModalItem } from '@/components/categories/budgetPage/BudgetModal';
import OverallBudgetModal from '@/components/categories/budgetPage/OverallBudgetModal';
import { formatMoney } from '@/components/categories/budgetPage/format';
import { BudgetSummary, getBudgetsSummary } from '@/services/budgets-api';

export default function BudgetsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalItem, setModalItem] = useState<BudgetModalItem | null>(null);
  const [overallModalVisible, setOverallModalVisible] = useState(false);

  const fetchBudgets = useCallback(async () => {
    try {
      const data = await getBudgetsSummary();
      setError(null);
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load budgets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getBudgetsSummary()
      .then((data) => {
        if (!active) return;
        setError(null);
        setSummary(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load budgets');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchBudgets();
    }, [fetchBudgets]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchBudgets();
  }, [fetchBudgets]);

  const existingBudgetCategoryIds = useMemo(() => {
    const set = new Set<number>();
    if (!summary?.groups) return set;
    for (const group of summary.groups) {
      if (group.budgetid !== null) {
        set.add(group.id);
      }
    }
    return set;
  }, [summary]);

  const handleOpenAddBudget = useCallback(() => {
    setModalItem(null);
    setModalVisible(true);
  }, []);

  const handleEditBudget = useCallback((item: BudgetEditItem) => {
    setModalItem(item);
    setModalVisible(true);
  }, []);

  const handleAddBudgetForCategory = useCallback((item: BudgetAddItem) => {
    setModalItem({
      categoryid: item.categoryid,
      name: item.name,
      icon: item.icon,
    });
    setModalVisible(true);
  }, []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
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
        <View style={styles.headerRow}>
          <Text style={styles.heading}>Budgets</Text>
        </View>

        {loading && !summary ? (
          <Animated.View exiting={FadeOut.duration(TIMING_FAST)}>
            <BudgetSkeletonContent />
          </Animated.View>
        ) : (
          <Animated.View
            entering={FadeIn.duration(TIMING_NORMAL)}
            style={styles.contentStack}
          >
            {error ? (
              <View style={styles.errorCard}>
                <MaterialIcons name="error-outline" size={20} color={colors.errorText} />
                <Text style={styles.errorText}>{error}</Text>
                <PressableScale
                  style={styles.retryBtn}
                  haptic="light"
                  onPress={() => {
                    setError(null);
                    setLoading(true);
                    void fetchBudgets();
                  }}
                >
                  <Text style={styles.retryText}>Retry</Text>
                </PressableScale>
              </View>
            ) : null}

            <SummaryCard
              spent={summary?.total_spent ?? 0}
              limit={summary?.total_budget ?? 0}
              daysRemaining={summary?.days_remaining ?? 0}
              allocated={summary?.allocated_budget}
              unallocated={summary?.unallocated_budget}
              onPressEdit={() => setOverallModalVisible(true)}
            />

            <View style={styles.groups}>
              {summary?.groups && summary.groups.length > 0 ? (
                summary.groups.map((g) => (
                  <BudgetGroup
                    key={g.id}
                    group={g}
                    onEditBudget={handleEditBudget}
                    onAddBudget={handleAddBudgetForCategory}
                  />
                ))
              ) : !loading && (!summary?.uncategorized_spent || summary.uncategorized_spent <= 0) ? (
                <View style={styles.emptyContainer}>
                  <MaterialIcons name="account-balance-wallet" size={32} color={colors.outline} />
                  <Text style={styles.emptyText}>No category limits yet</Text>
                </View>
              ) : null}

              {summary?.uncategorized_spent && summary.uncategorized_spent > 0 ? (
                <View style={styles.uncategorizedCard}>
                  <View style={styles.uncategorizedLeft}>
                    <View style={styles.uncategorizedIconBox}>
                      <MaterialIcons name="label-outline" size={18} color={colors.outline} />
                    </View>
                    <Text style={styles.uncategorizedTitle}>Uncategorized</Text>
                  </View>
                  <Text style={styles.uncategorizedAmount}>
                    {formatMoney(summary.uncategorized_spent)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.actions}>
              <PressableScale
                style={[styles.btn, styles.btnSecondary]}
                haptic="light"
                scale={0.97}
                onPress={() => {
                  router.push({ pathname: '/(app)/budgets/add-category' } as any);
                }}
              >
                <MaterialIcons name="add" size={18} color={colors.primary} />
                <Text style={[styles.btnText, { color: colors.onSurface }]}>New Category</Text>
              </PressableScale>

              <PressableScale
                style={[styles.btn, styles.btnPrimary]}
                haptic="medium"
                scale={0.97}
                onPress={handleOpenAddBudget}
              >
                <MaterialIcons name="add" size={18} color={colors.onPrimary} />
                <Text style={[styles.btnText, { color: colors.onPrimary }]}>New Limit</Text>
              </PressableScale>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      <BudgetModal
        visible={modalVisible}
        budget={modalItem}
        existingBudgetCategoryIds={existingBudgetCategoryIds}
        onClose={() => setModalVisible(false)}
        onSuccess={() => void fetchBudgets()}
      />

      <OverallBudgetModal
        visible={overallModalVisible}
        currentBudget={summary?.overall_budget ?? null}
        allocatedBudget={summary?.allocated_budget ?? 0}
        onClose={() => setOverallModalVisible(false)}
        onSuccess={() => void fetchBudgets()}
      />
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
      gap: spacing.md,
      paddingTop: spacing.sm,
      paddingHorizontal: spacing.margin,
      backgroundColor: colors.surface,
    },
    headerRow: {
      minHeight: 40,
      justifyContent: 'center',
    },
    heading: {
      ...typography.headlineLgMobile,
      color: colors.onSurface,
    },
    contentStack: {
      width: '100%',
      gap: spacing.md,
    },
    groups: {
      gap: spacing.smMd,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.smMd,
      paddingTop: spacing.xs,
    },
    btn: {
      flex: 1,
      height: 48,
      borderRadius: borderRadius.xl,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    btnSecondary: {
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    btnPrimary: {
      backgroundColor: colors.primary,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.16,
      shadowRadius: 6,
      elevation: 3,
    },
    btnText: {
      ...typography.labelLg,
      fontWeight: '700',
    },
    errorCard: {
      backgroundColor: colors.errorMuted,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      padding: spacing.md,
      alignItems: 'center',
      gap: spacing.sm,
    },
    errorText: {
      ...typography.bodyMd,
      color: colors.onSurface,
      textAlign: 'center',
    },
    retryBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.md,
      minHeight: 36,
      justifyContent: 'center',
      borderRadius: borderRadius.lg,
    },
    retryText: {
      ...typography.labelMd,
      color: colors.onPrimary,
      fontWeight: '700',
    },
    emptyContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xl,
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    emptyText: {
      ...typography.titleSm,
      color: colors.onSurfaceVariant,
    },
    uncategorizedCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      padding: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    uncategorizedLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
    },
    uncategorizedIconBox: {
      width: 34,
      height: 34,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    uncategorizedTitle: {
      ...typography.titleSm,
      color: colors.onSurface,
    },
    uncategorizedAmount: {
      ...typography.titleSm,
      color: colors.onSurface,
      ...tabularNums,
    },
  });
