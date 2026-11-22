import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import theme, { withAlpha } from '@/constants/theme';
import Skeleton from '@/components/shared/Skeleton';

export interface BudgetCardProps {
  title: string;
  spentAmount: string;
  totalAmount: string;
  leftAmount: string;
  percentage: number;
  iconName: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  iconBgColor: string;
  progressColor: string;
  isOver?: boolean;
  onPress?: () => void;
}

export default function BudgetCard({
  title,
  spentAmount,
  totalAmount,
  leftAmount,
  percentage,
  iconName,
  iconColor,
  iconBgColor,
  progressColor,
  isOver = false,
  onPress,
}: BudgetCardProps) {
  const clampedPercentage = Math.min(100, Math.max(0, percentage));

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.card,
        pressed && onPress ? styles.cardPressed : null,
      ]}
    >
      <View>
        <View style={styles.topRow}>
          <View style={[styles.iconContainer, { backgroundColor: iconBgColor }]}>
            <MaterialIcons name={iconName} size={18} color={iconColor} />
          </View>
          <View style={[styles.spentPill, isOver && styles.spentPillOver]}>
            <Text
              style={[
                theme.typography.labelSm,
                isOver ? styles.textOver : styles.textOnSurface,
              ]}
            >
              {percentage}% Spent
            </Text>
          </View>
        </View>
        <Text style={[theme.typography.labelLg, styles.textOnSurface]} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.amountRow}>
          <Text style={[theme.typography.metricDisplayMobile, styles.spentAmount]}>
            {spentAmount}
          </Text>
          <Text style={[theme.typography.bodySm, styles.textOnSurfaceVariant]}>
            / {totalAmount}
          </Text>
        </View>
      </View>

      <View style={styles.progressSection}>
        <View style={styles.progressLabelRow}>
          <Text
            style={[
              theme.typography.labelSm,
              isOver ? styles.textOver : styles.textOnSurfaceVariant,
            ]}
          >
            {isOver ? `${leftAmount} over` : `${leftAmount} left`}
          </Text>
          <Text style={[theme.typography.labelSm, { color: progressColor }]}>
            {percentage}%
          </Text>
        </View>
        <View style={styles.progressBarBg}>
          <View
            style={[
              styles.progressBarFill,
              { backgroundColor: progressColor, width: `${clampedPercentage}%` },
            ]}
          />
        </View>
      </View>
    </Pressable>
  );
}

export function BudgetCardSkeleton() {
  return (
    <View style={styles.card}>
      <View>
        <View style={styles.topRow}>
          <Skeleton
            width={32}
            height={32}
            borderRadius={theme.borderRadius.lg}
            baseColor={theme.colors.surfaceContainerHigh}
          />
          <Skeleton
            width={64}
            height={20}
            borderRadius={theme.borderRadius.full}
            baseColor={theme.colors.surfaceContainerHigh}
          />
        </View>
        <Skeleton
          width={120}
          height={16}
          borderRadius={theme.borderRadius.sm}
          baseColor={theme.colors.surfaceContainerHigh}
          style={{ marginTop: 6 }}
        />
        <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Skeleton
            width={70}
            height={24}
            borderRadius={theme.borderRadius.sm}
            baseColor={theme.colors.surfaceContainerHigh}
          />
          <Skeleton
            width={50}
            height={14}
            borderRadius={theme.borderRadius.sm}
            baseColor={theme.colors.surfaceContainerHigh}
          />
        </View>
      </View>

      <View style={styles.progressSection}>
        <View style={styles.progressLabelRow}>
          <Skeleton
            width={50}
            height={12}
            borderRadius={theme.borderRadius.sm}
            baseColor={theme.colors.surfaceContainerHigh}
          />
          <Skeleton
            width={30}
            height={12}
            borderRadius={theme.borderRadius.sm}
            baseColor={theme.colors.surfaceContainerHigh}
          />
        </View>
        <Skeleton
          width="100%"
          height={8}
          borderRadius={theme.borderRadius.full}
          baseColor={theme.colors.surfaceContainerHigh}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 245,
    backgroundColor: theme.colors.surfaceContainer,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.md,
    justifyContent: 'space-between',
    shadowColor: theme.colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 4,
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spentPill: {
    backgroundColor: theme.colors.surfaceContainerHigh,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  spentPillOver: {
    backgroundColor: withAlpha(theme.colors.error, 0.15),
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginTop: 4,
  },
  spentAmount: {
    fontSize: 20,
    lineHeight: 24,
    color: theme.colors.onSurface,
  },
  progressSection: {
    marginTop: 16,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  progressBarBg: {
    width: '100%',
    height: 8,
    backgroundColor: theme.colors.surfaceContainerHighest,
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: theme.borderRadius.full,
  },
  textOnSurface: { color: theme.colors.onSurface },
  textOnSurfaceVariant: { color: theme.colors.onSurfaceVariant },
  textOver: { color: theme.colors.error },
});
