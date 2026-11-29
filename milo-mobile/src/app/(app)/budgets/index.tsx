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
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { TIMING_FAST, TIMING_NORMAL } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import SummaryCard from '@/components/categories/budgetPage/summaryCard';
import HealingProposalCard from '@/components/categories/budgetPage/HealingProposalCard';
import BudgetGroup, {
  BudgetAddItem,
  BudgetEditItem,
} from '@/components/categories/budgetPage/budgetGroup';
import { BudgetSkeletonContent } from '@/components/categories/budgetPage/BudgetSkeleton';
import BudgetModal, { BudgetModalItem } from '@/components/categories/budgetPage/BudgetModal';
import OverallBudgetModal from '@/components/categories/budgetPage/OverallBudgetModal';
import { formatMoney } from '@/components/categories/budgetPage/format';
import {
  applyHealingProposal,
  BudgetSummary,
  dismissHealingProposal,
  getBudgetsSummary,
  getHealingProposals,
  HealingOverview,
  HealingProposal,
  revertHealingProposal,
  subscribeToBudgetUpdates,
} from '@/services/budgets-api';

export default function BudgetsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [healing, setHealing] = useState<HealingOverview | null>(null);
  const [busyProposalId, setBusyProposalId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalItem, setModalItem] = useState<BudgetModalItem | null>(null);
  const [overallModalVisible, setOverallModalVisible] = useState(false);

  const fetchBudgets = useCallback(async () => {
    try {
      const [summaryData, healingData] = await Promise.all([
        getBudgetsSummary(),
        getHealingProposals().catch(() => null),
      ]);
      setError(null);
      setSummary(summaryData);
      if (healingData) {
        setHealing(healingData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load budgets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      getBudgetsSummary(),
      getHealingProposals().catch(() => null),
    ])
      .then(([summaryData, healingData]) => {
        if (!active) return;
        setError(null);
        setSummary(summaryData);
        if (healingData) {
          setHealing(healingData);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load budgets');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const unsubscribe = subscribeToBudgetUpdates(() => {
      void fetchBudgets();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [fetchBudgets]);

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

  const handleApplyProposal = useCallback(
    async (proposalId: number) => {
      setBusyProposalId(proposalId);
      try {
        await applyHealingProposal(proposalId);
        await fetchBudgets();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to apply budget rebalance');
      } finally {
        setBusyProposalId(null);
      }
    },
    [fetchBudgets],
  );

  const handleDismissProposal = useCallback(
    async (proposalId: number) => {
      setBusyProposalId(proposalId);
      try {
        await dismissHealingProposal(proposalId);
        await fetchBudgets();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to dismiss proposal');
      } finally {
        setBusyProposalId(null);
      }
    },
    [fetchBudgets],
  );

  const handleRevertProposal = useCallback(
    async (proposalId: number) => {
      setBusyProposalId(proposalId);
      try {
        await revertHealingProposal(proposalId);
        await fetchBudgets();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to undo rebalance');
      } finally {
        setBusyProposalId(null);
      }
    },
    [fetchBudgets],
  );

  const handleAskMiloProposal = useCallback(
    (proposal: HealingProposal) => {
      const prompt = `Review self-healing proposal #${proposal.id} for ${proposal.target_category_name} ($${proposal.deficit_snapshot.toFixed(2)} over). Help me adjust or apply it.`;
      router.push({ pathname: '/(app)/milo', params: { prompt } } as any);
    },
    [router],
  );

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

            {healing?.proposals && healing.proposals.length > 0 ? (
              <View style={styles.healingStack}>
                {healing.proposals.map((proposal) => (
                  <HealingProposalCard
                    key={proposal.id}
                    proposal={proposal}
                    isBusy={busyProposalId === proposal.id}
                    onApply={(id) => void handleApplyProposal(id)}
                    onDismiss={(id) => void handleDismissProposal(id)}
                    onAskMilo={handleAskMiloProposal}
                  />
                ))}
              </View>
            ) : null}

            {healing?.applied_proposals && healing.applied_proposals.length > 0 ? (
              <View style={styles.appliedSection}>
                <Text style={styles.appliedHeader}>Applied Rebalances</Text>
                {healing.applied_proposals.map((applied) => (
                  <View key={applied.id} style={styles.appliedRow}>
                    <View style={styles.appliedInfo}>
                      <View style={styles.appliedTitleRow}>
                        <Text style={styles.appliedTitle}>
                          +{formatMoney(applied.covered_amount)} to {applied.target_category_name}
                        </Text>
                        {applied.execution_mode === 'auto_heal' && (
                          <View style={styles.autoHealPill}>
                            <Text style={styles.autoHealPillText}>Auto-Healed</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.appliedSub} numberOfLines={2}>
                        {applied.execution_mode === 'auto_heal' && applied.coaching_text
                          ? applied.coaching_text
                          : applied.transfers
                              .map(
                                (t) =>
                                  `${formatMoney(t.amount)} from ${t.from_category_name ?? 'Unallocated'}`,
                              )
                              .join(' · ')}
                      </Text>
                    </View>
                    <PressableScale
                      accessibilityLabel={`Undo rebalance for ${applied.target_category_name}`}
                      accessibilityRole="button"
                      disabled={busyProposalId === applied.id}
                      haptic="light"
                      onPress={() => void handleRevertProposal(applied.id)}
                      style={styles.undoBtn}
                    >
                      <Text style={styles.undoBtnText}>Undo</Text>
                    </PressableScale>
                  </View>
                ))}
              </View>
            ) : null}

            {healing?.baseline_recommendations &&
            healing.baseline_recommendations.length > 0 ? (
              <View style={styles.driftCard}>
                <View style={styles.driftHeader}>
                  <MaterialIcons name="insights" size={16} color={colors.primary} />
                  <Text style={styles.driftTitle}>Baseline Insights</Text>
                </View>
                {healing.baseline_recommendations.map((rec) => (
                  <Text key={rec.categoryid} style={styles.driftBody}>
                    {rec.message}
                  </Text>
                ))}
              </View>
            ) : null}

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
        overallBudget={summary?.overall_budget ?? null}
        unallocatedBudget={summary?.unallocated_budget ?? null}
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
    healingStack: {
      gap: spacing.smMd,
    },
    appliedSection: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      padding: spacing.md,
      gap: spacing.sm,
    },
    appliedHeader: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    appliedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.smMd,
    },
    appliedInfo: {
      flex: 1,
      gap: 2,
    },
    appliedTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    autoHealPill: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: borderRadius.sm,
    },
    autoHealPillText: {
      ...typography.labelSm,
      color: colors.primary,
      fontSize: 10,
      fontWeight: '700',
    },
    appliedTitle: {
      ...typography.labelLg,
      color: colors.onSurface,
      ...tabularNums,
    },
    appliedSub: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
    },
    undoBtn: {
      paddingHorizontal: 12,
      minHeight: 32,
      borderRadius: borderRadius.full,
      backgroundColor: withAlpha(colors.primary, 0.12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    undoBtnText: {
      ...typography.labelMd,
      color: colors.primary,
      fontWeight: '600',
    },
    driftCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      padding: spacing.md,
      gap: spacing.xs,
    },
    driftHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    driftTitle: {
      ...typography.labelLg,
      color: colors.onSurface,
    },
    driftBody: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      lineHeight: 18,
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
