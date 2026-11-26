import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  type ThemeColors,
} from '@/constants/theme';
import { EASING_OUT, TIMING_EMPHASIS } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const clampedPercentage = Math.min(100, Math.max(0, percentage));
  const animatedPct = useSharedValue(clampedPercentage);

  useEffect(() => {
    animatedPct.value = withTiming(clampedPercentage, {
      duration: TIMING_EMPHASIS,
      easing: EASING_OUT,
    });
  }, [animatedPct, clampedPercentage]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${animatedPct.value}%`,
  }));

  return (
    <PressableScale
      disabled={!onPress}
      onPress={onPress}
      haptic="light"
      scale={0.975}
      accessibilityRole={onPress ? 'button' : undefined}
      style={styles.card}
    >
      <View>
        <View style={styles.topRow}>
          <View style={[styles.iconContainer, { backgroundColor: iconBgColor }]}>
            <MaterialIcons name={iconName} size={18} color={iconColor} />
          </View>
          <Text
            style={[
              styles.pctBadgeText,
              { color: isOver ? colors.errorText : progressColor },
            ]}
          >
            {percentage}%
          </Text>
        </View>

        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>

        <View style={styles.amountRow}>
          <Text style={styles.spentAmount}>{spentAmount}</Text>
          <Text style={styles.totalAmount}>/ {totalAmount}</Text>
        </View>
      </View>

      <View style={styles.progressSection}>
        <Text
          style={[
            styles.remainingText,
            isOver ? styles.textOver : styles.textOnSurfaceVariant,
          ]}
        >
          {isOver ? `${leftAmount} over` : `${leftAmount} left`}
        </Text>
        <View style={styles.progressBarBg}>
          <Animated.View
            style={[
              styles.progressBarFill,
              { backgroundColor: progressColor },
              fillStyle,
            ]}
          />
        </View>
      </View>
    </PressableScale>
  );
}

export function BudgetCardSkeleton() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.card}>
      <View>
        <View style={styles.topRow}>
          <Skeleton
            width={34}
            height={34}
            borderRadius={borderRadius.md}
            baseColor={colors.surfaceContainerHigh}
          />
          <Skeleton
            width={36}
            height={16}
            borderRadius={borderRadius.sm}
            baseColor={colors.surfaceContainerHigh}
          />
        </View>
        <Skeleton
          width={116}
          height={16}
          borderRadius={borderRadius.sm}
          baseColor={colors.surfaceContainerHigh}
          style={{ marginTop: 4 }}
        />
        <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Skeleton
            width={72}
            height={22}
            borderRadius={borderRadius.sm}
            baseColor={colors.surfaceContainerHigh}
          />
          <Skeleton
            width={48}
            height={14}
            borderRadius={borderRadius.sm}
            baseColor={colors.surfaceContainerHigh}
          />
        </View>
      </View>

      <View style={styles.progressSection}>
        <Skeleton
          width={58}
          height={12}
          borderRadius={borderRadius.sm}
          baseColor={colors.surfaceContainerHigh}
          style={{ marginBottom: 6 }}
        />
        <Skeleton
          width="100%"
          height={6}
          borderRadius={borderRadius.full}
          baseColor={colors.surfaceContainerHigh}
        />
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      width: 224,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.smMd,
    },
    iconContainer: {
      width: 34,
      height: 34,
      borderRadius: borderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pctBadgeText: {
      ...typography.labelMd,
      fontWeight: '700',
      ...tabularNums,
    },
    title: {
      ...typography.titleSm,
      color: colors.onSurface,
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    spentAmount: {
      fontSize: 20,
      lineHeight: 24,
      fontWeight: '700',
      color: colors.onSurface,
      ...tabularNums,
    },
    totalAmount: {
      ...typography.bodySm,
      color: colors.outline,
      ...tabularNums,
    },
    progressSection: {
      marginTop: spacing.md,
      gap: 6,
    },
    remainingText: {
      ...typography.labelSm,
      ...tabularNums,
    },
    progressBarBg: {
      width: '100%',
      height: 6,
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: borderRadius.full,
      overflow: 'hidden',
    },
    progressBarFill: {
      height: '100%',
      borderRadius: borderRadius.full,
    },
    textOnSurfaceVariant: { color: colors.onSurfaceVariant },
    textOver: { color: colors.errorText },
  });
