import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type NetWorthCardProps = {
  amount: number;
  name?: string;
  label?: string;
  currency?: string;
  totalAssets?: number;
  totalLiabilities?: number;
  accountCount?: number;
  manualCash?: number;
};

function formatCompactMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: Math.abs(amount) >= 1000 ? 0 : 2,
  }).format(amount);
}

export default function NetWorthCard({
  amount,
  label = 'Net Worth',
  currency = 'USD',
  totalAssets,
  totalLiabilities,
  accountCount,
  manualCash,
}: NetWorthCardProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amount);

  const hasBreakdown =
    totalAssets !== undefined ||
    totalLiabilities !== undefined ||
    (manualCash !== undefined && manualCash !== 0);

  const accountSummary =
    accountCount !== undefined && accountCount > 0
      ? `${accountCount} ${accountCount === 1 ? 'account' : 'accounts'}`
      : manualCash !== undefined && manualCash !== 0
        ? 'Cash balance'
        : null;

  return (
    <View style={styles.card}>
      <View style={styles.accentBar} />

      <View style={styles.topRow}>
        <Text style={styles.label}>{label}</Text>
        {accountSummary ? (
          <View style={styles.accountPill}>
            <View style={styles.liveDot} />
            <Text style={styles.accountPillText}>{accountSummary}</Text>
          </View>
        ) : null}
      </View>

      <Text
        style={styles.amount}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {formatted}
      </Text>

      {hasBreakdown && (
        <View style={styles.breakdownRow}>
          {totalAssets !== undefined && (
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>Assets</Text>
              <Text style={styles.metricValue}>
                {formatCompactMoney(totalAssets, currency)}
              </Text>
            </View>
          )}
          {totalLiabilities !== undefined && (
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>Liabilities</Text>
              <Text
                style={[
                  styles.metricValue,
                  totalLiabilities > 0 && styles.liabilityValue,
                ]}
              >
                {formatCompactMoney(totalLiabilities, currency)}
              </Text>
            </View>
          )}
          {manualCash !== undefined && manualCash !== 0 && (
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>Cash</Text>
              <Text style={styles.metricValue}>
                {formatCompactMoney(manualCash, currency)}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.lg,
      paddingTop: spacing.lg,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.14,
      shadowRadius: 14,
      elevation: 4,
    },
    accentBar: {
      position: 'absolute',
      top: 0,
      left: spacing.lg,
      width: 40,
      height: 3,
      borderBottomLeftRadius: borderRadius.sm,
      borderBottomRightRadius: borderRadius.sm,
      backgroundColor: colors.primary,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.sm,
    },
    label: {
      ...typography.labelSm,
      textTransform: 'uppercase',
      letterSpacing: 0.9,
      color: colors.onSurfaceVariant,
    },
    accountPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
      backgroundColor: withAlpha(colors.primary, 0.1),
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.primary, 0.25),
    },
    liveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    accountPillText: {
      ...typography.labelSm,
      color: colors.primary,
      fontSize: 11,
      letterSpacing: 0.1,
    },
    amount: {
      fontSize: 38,
      lineHeight: 44,
      letterSpacing: -1.2,
      fontWeight: '700',
      color: colors.onSurface,
      ...tabularNums,
    },
    breakdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSubtle,
    },
    metricCell: {
      gap: 2,
    },
    metricLabel: {
      ...typography.bodySm,
      color: colors.outline,
    },
    metricValue: {
      ...typography.labelLg,
      color: colors.onSurface,
      ...tabularNums,
    },
    liabilityValue: {
      color: colors.errorText,
    },
  });
