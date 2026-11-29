import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import { formatMoney } from '@/components/categories/budgetPage/format';
import type { HealingProposal } from '@/services/budgets-api';

interface Props {
  proposal: HealingProposal;
  isBusy?: boolean;
  onApply: (proposalId: number) => void;
  onDismiss: (proposalId: number) => void;
  onAskMilo: (proposal: HealingProposal) => void;
}

function strategyTag(strategy: string): string {
  switch (strategy) {
    case 'unallocated':
      return 'Unallocated';
    case 'chronic_surplus':
      return 'Usual Surplus';
    case 'discretionary_cut':
      return 'Trim Spend';
    default:
      return 'Rebalance';
  }
}

export default function HealingProposalCard({
  proposal,
  isBusy = false,
  onApply,
  onDismiss,
  onAskMilo,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const shockLabel =
    proposal.trigger_kind === 'projected_overage'
      ? 'Pacing Alert'
      : proposal.shock_type === 'lump_sum'
        ? 'One-off Spike'
        : 'Pacing Over';

  const titleText =
    proposal.trigger_kind === 'projected_overage'
      ? `Protect ${formatMoney(proposal.covered_amount)} for ${proposal.target_category_name}`
      : `Cover ${formatMoney(proposal.covered_amount)} for ${proposal.target_category_name}`;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.badge}>
          <MaterialIcons name="auto-fix-high" size={14} color={colors.primary} />
          <Text style={styles.badgeText}>Self-Heal · {shockLabel}</Text>
        </View>

        <PressableScale
          accessibilityLabel={`Dismiss rebalance for ${proposal.target_category_name}`}
          accessibilityRole="button"
          disabled={isBusy}
          hitSlop={8}
          haptic="light"
          onPress={() => onDismiss(proposal.id)}
          style={styles.dismissIconBtn}
        >
          <MaterialIcons name="close" size={18} color={colors.outline} />
        </PressableScale>
      </View>

      <Text style={styles.title}>{titleText}</Text>

      <Text style={styles.coachingText}>{proposal.coaching_text}</Text>

      {proposal.transfers.length > 0 && (
        <View style={styles.transfersList}>
          {proposal.transfers.map((tr) => (
            <View key={tr.id} style={styles.transferPill}>
              <Text style={styles.transferSource} numberOfLines={1}>
                {tr.from_category_name ?? 'Unallocated Budget'}
              </Text>
              <View style={styles.transferMeta}>
                <Text style={styles.transferTag}>{strategyTag(tr.strategy)}</Text>
                <Text style={styles.transferAmount}>−{formatMoney(tr.amount)}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {proposal.actionable_cuts.length > 0 && (
        <View style={styles.paceStrip}>
          {proposal.actionable_cuts.map((cut) => (
            <Text key={cut.categoryid} style={styles.paceText}>
              {cut.category_name}: {formatMoney(cut.old_daily_allowance)}/day →{' '}
              {formatMoney(cut.new_daily_allowance)}/day
            </Text>
          ))}
        </View>
      )}

      <View style={styles.actionsRow}>
        <PressableScale
          accessibilityLabel={`Apply rebalance plan for ${proposal.target_category_name}`}
          accessibilityRole="button"
          disabled={isBusy}
          haptic="medium"
          scale={0.97}
          onPress={() => onApply(proposal.id)}
          style={[styles.applyBtn, isBusy && { opacity: 0.6 }]}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <>
              <MaterialIcons name="check" size={16} color={colors.onPrimary} />
              <Text style={styles.applyBtnText}>Apply Plan</Text>
            </>
          )}
        </PressableScale>

        <PressableScale
          accessibilityLabel={`Discuss ${proposal.target_category_name} rebalance with Milo`}
          accessibilityRole="button"
          disabled={isBusy}
          haptic="light"
          scale={0.97}
          onPress={() => onAskMilo(proposal)}
          style={styles.miloBtn}
        >
          <MaterialIcons name="chat-bubble-outline" size={15} color={colors.primary} />
          <Text style={styles.miloBtnText}>Adjust with Milo</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.35),
      gap: spacing.smMd,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: withAlpha(colors.primary, 0.14),
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
    },
    badgeText: {
      ...typography.labelSm,
      color: colors.primary,
    },
    dismissIconBtn: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: borderRadius.full,
    },
    title: {
      ...typography.titleSm,
      color: colors.onSurface,
      ...tabularNums,
    },
    coachingText: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
      lineHeight: 20,
    },
    transfersList: {
      gap: spacing.xs,
    },
    transferPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.smMd,
      paddingVertical: spacing.sm,
      gap: spacing.sm,
    },
    transferSource: {
      ...typography.labelMd,
      color: colors.onSurface,
      flex: 1,
    },
    transferMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    transferTag: {
      ...typography.labelSm,
      color: colors.outline,
    },
    transferAmount: {
      ...typography.labelLg,
      color: colors.warning,
      ...tabularNums,
    },
    paceStrip: {
      backgroundColor: withAlpha(colors.warning, 0.1),
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.smMd,
      paddingVertical: 6,
      gap: 2,
    },
    paceText: {
      ...typography.labelMd,
      color: colors.onSurface,
      ...tabularNums,
    },
    actionsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingTop: 2,
    },
    applyBtn: {
      flex: 1,
      height: 42,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    applyBtnText: {
      ...typography.labelLg,
      color: colors.onPrimary,
      fontWeight: '700',
    },
    miloBtn: {
      height: 42,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.lg,
      backgroundColor: withAlpha(colors.primary, 0.12),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    miloBtnText: {
      ...typography.labelMd,
      color: colors.primary,
      fontWeight: '600',
    },
  });
