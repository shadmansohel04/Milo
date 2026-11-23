import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import theme from '@/constants/theme';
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
  const pct = percent(spent, limit);
  const pctLabel = (Math.floor(pct * 10) / 10).toFixed(1);
  const remaining = limit - spent;
  const isOver = remaining < 0;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.headerLabel}>Overall Monthly Budget</Text>
        {onPressEdit ? (
          <Pressable
            style={({ pressed }) => [styles.editBtn, pressed && styles.pressed]}
            onPress={onPressEdit}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Edit overall budget"
          >
            <MaterialIcons name="edit" size={13} color={colors.primary} />
            <Text style={styles.editBtnText}>Edit</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.topRow}>
        <View style={styles.amountRow}>
          <Text style={styles.spent}>{formatMoney(spent)}</Text>
          <Text style={styles.limit}>/ {formatMoney(limit)}</Text>
        </View>
        <Text style={[styles.left, isOver && { color: colors.error }]}>
          {isOver ? `${formatMoney(Math.abs(remaining))} over` : `${formatMoney(remaining)} left`}
        </Text>
      </View>

      <View style={{ marginBottom: 10 }}>
        <ProgressBar value={pct} height={6} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{pctLabel}% consumed</Text>
        {unallocated !== undefined && unallocated > 0 ? (
          <Text style={[styles.footerText, { color: colors.primary }]}>
            {formatMoney(unallocated)} unallocated
          </Text>
        ) : null}
        <Text style={styles.footerText}>{daysRemaining} days remaining</Text>
      </View>
    </View>
  );
}

const { colors, spacing, borderRadius, typography } = theme;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  headerLabel: {
    ...typography.labelSm,
    color: colors.outline,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.withAlpha(colors.primary, 0.12),
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.sm,
  },
  editBtnText: {
    ...typography.labelSm,
    color: colors.primary,
    fontWeight: '600',
    fontSize: 11,
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.97 }],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 8,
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
  },
  left: {
    ...typography.labelLg,
    color: colors.primary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerText: {
    ...typography.labelSm,
    color: colors.outline,
  },
});
