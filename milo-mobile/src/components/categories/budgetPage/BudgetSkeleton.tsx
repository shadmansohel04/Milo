import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import theme from '@/constants/theme';
import Skeleton, { SkeletonGroup } from '@/components/shared/Skeleton';

const { colors, spacing, borderRadius } = theme;

/**
 * Inner skeleton content for the budget page:
 * Summary card + 3 group cards with synchronized shimmer animation.
 */
export function BudgetSkeletonContent() {
  return (
    <SkeletonGroup>
      {/* Summary Card Skeleton */}
      <View style={styles.summaryCard}>
        <View style={styles.rowBetween}>
          <Skeleton width={140} height={28} borderRadius={borderRadius.md} />
          <Skeleton width={80} height={20} borderRadius={borderRadius.full} />
        </View>
        <Skeleton width="100%" height={6} borderRadius={borderRadius.full} />
        <View style={styles.rowBetween}>
          <Skeleton width={90} height={14} borderRadius={borderRadius.sm} />
          <Skeleton width={90} height={14} borderRadius={borderRadius.sm} />
        </View>
      </View>

      {/* Budget Group Cards Skeleton */}
      {[1, 2, 3].map((i) => (
        <View key={i} style={styles.groupCard}>
          <View style={styles.groupHeader}>
            <View style={styles.rowLeft}>
              <Skeleton
                width={36}
                height={36}
                borderRadius={borderRadius.lg}
                baseColor={colors.surfaceContainerHigh}
              />
              <Skeleton width={130} height={20} borderRadius={borderRadius.md} />
            </View>
            <Skeleton width={90} height={20} borderRadius={borderRadius.md} />
          </View>
          <Skeleton width="100%" height={6} borderRadius={borderRadius.full} />

          <View style={styles.childrenContainer}>
            <View style={styles.childRow}>
              <Skeleton width={100} height={16} borderRadius={borderRadius.sm} />
              <Skeleton width={70} height={16} borderRadius={borderRadius.sm} />
            </View>
            <Skeleton width="100%" height={4} borderRadius={borderRadius.full} />

            <View style={[styles.childRow, { marginTop: 8 }]}>
              <Skeleton width={100} height={16} borderRadius={borderRadius.sm} />
              <Skeleton width={70} height={16} borderRadius={borderRadius.sm} />
            </View>
            <Skeleton width="100%" height={4} borderRadius={borderRadius.full} />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

/**
 * Standalone BudgetSkeleton screen loader (e.g. initial full-screen loading).
 */
export default function BudgetSkeleton() {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: 60,
        paddingBottom: 96,
        paddingHorizontal: spacing.margin,
        gap: spacing.md,
      }}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      <View style={{ paddingTop: 4, marginBottom: 4 }}>
        <Skeleton width={120} height={32} borderRadius={borderRadius.md} />
      </View>

      <BudgetSkeletonContent />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  summaryCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    gap: 16,
  },
  groupCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    gap: 12,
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
    gap: spacing.sm,
  },
  childrenContainer: {
    paddingLeft: 44,
    gap: 8,
    marginTop: 4,
  },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
