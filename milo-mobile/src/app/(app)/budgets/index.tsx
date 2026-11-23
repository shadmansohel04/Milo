import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import theme from '@/constants/theme';
import SummaryCard from '@/components/categories/budgetPage/summaryCard';
import BudgetGroup, { BudgetEditItem, BudgetAddItem } from '@/components/categories/budgetPage/budgetGroup';
import { BudgetSkeletonContent } from '@/components/categories/budgetPage/BudgetSkeleton';
import BudgetModal, { BudgetModalItem } from '@/components/categories/budgetPage/BudgetModal';
import OverallBudgetModal from '@/components/categories/budgetPage/OverallBudgetModal';
import { formatMoney } from '@/components/categories/budgetPage/format';
import { getBudgetsSummary, BudgetSummary } from '@/services/budgets-api';

export default function BudgetsScreen() {
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [modalItem, setModalItem] = useState<BudgetModalItem | null>(null);
  const [overallModalVisible, setOverallModalVisible] = useState(false);

  const router = useRouter();

  const fetchBudgets = useCallback(async (isRefresh = false) => {
    try {
      if (!isRefresh) {
        setLoading(true);
      }
      setError(null);
      const data = await getBudgetsSummary();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load budgets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchBudgets();
  }, [fetchBudgets]);

  // Automatically refresh when returning to this tab/screen
  useFocusEffect(
    useCallback(() => {
      fetchBudgets(true);
    }, [fetchBudgets]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchBudgets(true);
  }, [fetchBudgets]);

  // Set of category IDs that already have a budget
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
      <ScrollView
        contentContainerStyle={styles.container}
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
        <View style={{ paddingTop: 4 }}>
          <Text style={styles.heading}>Budgets</Text>
        </View>

        {loading && !summary ? (
          <Animated.View exiting={FadeOut.duration(150)}>
            <BudgetSkeletonContent />
          </Animated.View>
        ) : (
          <Animated.View entering={FadeIn.duration(350)} style={{ width: '100%', gap: spacing.md }}>
            {error ? (
              <View style={styles.errorCard}>
                <MaterialIcons name="error-outline" size={24} color={colors.error} />
                <Text style={styles.errorText}>{error}</Text>
                <Pressable style={styles.retryBtn} onPress={() => fetchBudgets()}>
                  <Text style={styles.retryText}>Retry</Text>
                </Pressable>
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
                  <MaterialIcons name="account-balance-wallet" size={48} color={colors.outline} />
                  <Text style={styles.emptyText}>No budgets found</Text>
                  <Text style={styles.emptySubText}>
                    Create your first budget to start tracking spending.
                  </Text>
                </View>
              ) : null}

              {summary?.uncategorized_spent && summary.uncategorized_spent > 0 ? (
                <View style={styles.uncategorizedCard}>
                  <View style={styles.uncategorizedLeft}>
                    <View style={styles.uncategorizedIconBox}>
                      <MaterialIcons name="help-outline" size={20} color={colors.outline} />
                    </View>
                    <View>
                      <Text style={styles.uncategorizedTitle}>Uncategorized</Text>
                      <Text style={styles.uncategorizedSubtitle}>Expenses without a category</Text>
                    </View>
                  </View>
                  <Text style={styles.uncategorizedAmount}>
                    {formatMoney(summary.uncategorized_spent)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [styles.btn, styles.btnSecondary, pressed && styles.pressed]}
                onPress={() => {
                  router.push({ pathname: '/(app)/budgets/add-category' } as any);
                }}
              >
                <MaterialIcons name="add" size={20} color={colors.primary} />
                <Text style={[styles.btnText, { color: colors.onSurface }]}>Add Category</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.btn, styles.btnPrimary, pressed && styles.pressed]}
                onPress={handleOpenAddBudget}
              >
                <MaterialIcons name="add" size={20} color={colors.onPrimaryContainer} />
                <Text style={[styles.btnText, { color: colors.onPrimaryContainer }]}>Add Budget</Text>
              </Pressable>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      {/* Add / Edit Budget Modal */}
      <BudgetModal
        visible={modalVisible}
        budget={modalItem}
        existingBudgetCategoryIds={existingBudgetCategoryIds}
        onClose={() => setModalVisible(false)}
        onSuccess={() => fetchBudgets(true)}
      />

      {/* Edit Overall Budget Modal */}
      <OverallBudgetModal
        visible={overallModalVisible}
        currentBudget={summary?.overall_budget ?? null}
        allocatedBudget={summary?.allocated_budget ?? 0}
        onClose={() => setOverallModalVisible(false)}
        onSuccess={() => fetchBudgets(true)}
      />
    </View>
  );
}

const { colors, spacing, borderRadius, typography } = theme;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  container: {
    flexGrow: 1,
    gap: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: 96,
    paddingHorizontal: spacing.margin,
    backgroundColor: colors.surface,
  },
  heading: { ...typography.headlineLgMobile, color: colors.onSurface },
  groups: { gap: spacing.sm, paddingBottom: 8 },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingTop: 8 },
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
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  btnPrimary: {
    backgroundColor: colors.primaryContainer,
    shadowColor: colors.primaryContainer,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  btnText: { ...typography.labelLg },
  pressed: { transform: [{ scale: 0.98 }] },
  errorCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    alignItems: 'center',
    gap: 8,
  },
  errorText: { ...typography.bodyMd, color: colors.onSurface, textAlign: 'center' },
  retryBtn: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: borderRadius.lg,
    marginTop: 4,
  },
  retryText: { ...typography.labelMd, color: colors.onPrimaryContainer },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    gap: 8,
  },
  emptyText: { ...typography.headlineSm, color: colors.onSurface },
  emptySubText: { ...typography.bodyMd, color: colors.outline, textAlign: 'center' },
  uncategorizedCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  uncategorizedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  uncategorizedIconBox: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uncategorizedTitle: {
    ...typography.titleMediumMobile,
    color: colors.onSurface,
  },
  uncategorizedSubtitle: {
    ...typography.bodySm,
    color: colors.outline,
    marginTop: 1,
  },
  uncategorizedAmount: {
    ...typography.titleMediumMobile,
    color: colors.onSurface,
    fontWeight: '600',
  },
});
