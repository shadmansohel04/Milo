import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import ProgressBar from '@/components/categories/budgetPage/progressBar';
import { formatMoney, percent } from '@/components/categories/budgetPage/format';

type Props = {
  spent: number;
  limit: number;
  daysRemaining: number;
  allocated?: number;
  unallocated?: number;
  onPressEdit?: () => void;
};

export default function SummaryCard({
  spent,
  limit,
  daysRemaining,
  unallocated,
  onPressEdit,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const pct = percent(spent, limit);
  const pctLabel = (Math.floor(pct * 10) / 10).toFixed(1);
  const remaining = limit - spent;
  const isOver = remaining < 0;
  const barColor = isOver
    ? colors.error
    : pct >= 85
      ? colors.warning
      : colors.primary;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.headerLabel}>Monthly Limit</Text>
        {onPressEdit ? (
          <PressableScale
            style={styles.editBtn}
            onPress={onPressEdit}
            hitSlop={8}
            haptic="light"
            scale={0.95}
            accessibilityRole="button"
            accessibilityLabel="Edit monthly limit"
          >
            <MaterialIcons name="edit" size={13} color={colors.primary} />
            <Text style={styles.editBtnText}>Edit</Text>
          </PressableScale>
        ) : null}
      </View>

      <View style={styles.topRow}>
        <View style={styles.amountRow}>
          <Text style={styles.spent}>{formatMoney(spent)}</Text>
          <Text style={styles.limit}>/ {formatMoney(limit)}</Text>
        </View>
        <Text style={[styles.left, isOver && { color: colors.errorText }]}>
          {isOver
            ? `${formatMoney(Math.abs(remaining))} over`
            : `${formatMoney(remaining)} left`}
        </Text>
      </View>

      <View style={styles.barWrap}>
        <ProgressBar value={pct} height={7} color={barColor} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{pctLabel}%</Text>
        {unallocated !== undefined && unallocated > 0 ? (
          <Text style={[styles.footerText, { color: colors.primary }]}>
            {formatMoney(unallocated)} unallocated
          </Text>
        ) : null}
        <Text style={styles.footerText}>{daysRemaining}d left</Text>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.12,
      shadowRadius: 10,
      elevation: 3,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.xs,
    },
    headerLabel: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    editBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: withAlpha(colors.primary, 0.12),
      paddingHorizontal: 10,
      minHeight: 30,
      borderRadius: borderRadius.full,
    },
    editBtnText: {
      ...typography.labelSm,
      color: colors.primary,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginBottom: spacing.smMd,
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
    },
    spent: {
      ...typography.metricDisplayMobile,
      color: colors.onSurface,
    },
    limit: {
      ...typography.bodyMd,
      color: colors.outline,
      ...tabularNums,
    },
    left: {
      ...typography.labelLg,
      color: colors.primary,
      ...tabularNums,
    },
    barWrap: {
      marginBottom: spacing.smMd,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    footerText: {
      ...typography.labelSm,
      color: colors.outline,
      ...tabularNums,
    },
  });
