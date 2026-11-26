import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { borderRadius, spacing, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import Skeleton, { SkeletonGroup } from '@/components/shared/Skeleton';

/**
 * Inner skeleton content for the budget page:
 * Summary card + 3 group cards with synchronized shimmer animation.
 */
export function BudgetSkeletonContent() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SkeletonGroup>
      <View style={styles.summaryCard}>
        <View style={styles.rowBetween}>
          <Skeleton width={132} height={28} borderRadius={borderRadius.md} />
          <Skeleton width={74} height={20} borderRadius={borderRadius.full} />
        </View>
        <Skeleton width="100%" height={7} borderRadius={borderRadius.full} />
        <View style={styles.rowBetween}>
          <Skeleton width={70} height={12} borderRadius={borderRadius.sm} />
          <Skeleton width={60} height={12} borderRadius={borderRadius.sm} />
        </View>
      </View>

      {[1, 2, 3].map((i) => (
        <View key={i} style={styles.groupCard}>
          <View style={styles.groupHeader}>
            <View style={styles.rowLeft}>
              <Skeleton
                width={34}
                height={34}
                borderRadius={borderRadius.md}
                baseColor={colors.surfaceContainerHigh}
              />
              <Skeleton width={120} height={18} borderRadius={borderRadius.sm} />
            </View>
            <Skeleton width={88} height={18} borderRadius={borderRadius.sm} />
          </View>
          <Skeleton width="100%" height={5} borderRadius={borderRadius.full} />

          <View style={styles.childrenContainer}>
            <View style={styles.childRow}>
              <Skeleton width={96} height={14} borderRadius={borderRadius.sm} />
              <Skeleton width={64} height={14} borderRadius={borderRadius.sm} />
            </View>
            <View style={styles.childRow}>
              <Skeleton width={88} height={14} borderRadius={borderRadius.sm} />
              <Skeleton width={56} height={14} borderRadius={borderRadius.sm} />
            </View>
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

/**
 * Standalone BudgetSkeleton screen loader.
 */
export default function BudgetSkeleton() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingBottom: spacing.xl + insets.bottom,
        paddingHorizontal: spacing.margin,
        gap: spacing.md,
      }}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      <View style={{ paddingTop: spacing.xs }}>
        <Skeleton width={112} height={30} borderRadius={borderRadius.md} />
      </View>

      <BudgetSkeletonContent />
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    summaryCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      padding: spacing.lg,
      gap: spacing.md,
    },
    groupCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      padding: spacing.md,
      gap: spacing.smMd,
    },
    groupHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
    },
    childrenContainer: {
      paddingLeft: 48,
      gap: 10,
      marginTop: spacing.xs,
    },
    childRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
  });
