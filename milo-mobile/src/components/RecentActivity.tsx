import type { ReactNode } from 'react';
import { useEffect, useMemo } from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { STAGGER_MS, TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import type { ExpenseFeedItem } from '@/services/expenses-api';
import { useExpenses } from '@/hooks/use-expenses';
import PressableScale from '@/components/shared/PressableScale';
import Skeleton, { SkeletonGroup } from '@/components/shared/Skeleton';

const SKELETON_ROWS = 4;
const amountFormatter = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface ActivityItem {
  id: string;
  source: 'manual' | 'plaid';
  rawId: number;
  merchant: string;
  category: string;
  date: string;
  rawDate: string;
  amount: string;
  rawAmount: number;
  kind: 'income' | 'expense' | 'transfer';
  note?: string;
  categoryId?: number | null;
  accountLabel?: string;
}

function formatActivityDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) {
    return 'Today';
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatActivityAmount(amount: number): string {
  return amountFormatter.format(amount);
}

function toActivityItem(item: ExpenseFeedItem): ActivityItem {
  const isTransfer = Boolean(item.is_transfer);
  const isIncome = !isTransfer && item.amount < 0;
  const kind: 'income' | 'expense' | 'transfer' = isTransfer
    ? 'transfer'
    : isIncome
      ? 'income'
      : 'expense';

  let categoryLabel: string;
  if (isTransfer) {
    categoryLabel = 'Transfer';
  } else if (item.account_name) {
    categoryLabel = item.account_mask
      ? `${item.account_name} · •${item.account_mask}`
      : item.account_name;
  } else {
    categoryLabel = item.source === 'manual'
      ? (isIncome ? 'Cash income' : 'Cash')
      : 'Bank';
  }

  const sign = isTransfer ? '' : isIncome ? '+' : '-';

  return {
    id: `${item.source}-${item.id}`,
    source: item.source,
    rawId: item.id,
    merchant: item.merchant || item.description,
    category: categoryLabel,
    date: formatActivityDate(item.spent_on),
    rawDate: item.spent_on.slice(0, 10),
    amount: `${sign}$${formatActivityAmount(Math.abs(item.amount))}`,
    rawAmount: Math.abs(item.amount),
    kind,
    note: item.merchant ? item.description : undefined,
    categoryId: item.categoryid,
    accountLabel: item.account_name
      ? `${item.account_name}${item.account_mask ? ` •${item.account_mask}` : ''}`
      : undefined,
  };
}

function ActivitySkeleton({ styles, colors }: { styles: ReturnType<typeof createStyles>; colors: ThemeColors }) {
  return (
    <View style={styles.sheet}>
      <SkeletonGroup>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <View key={row}>
            {row > 0 && <View style={styles.divider} />}
            <View style={styles.rowContainer}>
              <Skeleton
                width={38}
                height={38}
                borderRadius={borderRadius.md}
                baseColor={colors.surfaceContainerHigh}
              />
              <View style={styles.skeletonDetails}>
                <Skeleton
                  width="55%"
                  height={14}
                  borderRadius={borderRadius.sm}
                  baseColor={colors.surfaceContainerHigh}
                />
                <Skeleton
                  width="38%"
                  height={12}
                  borderRadius={borderRadius.sm}
                  baseColor={colors.surfaceContainerHigh}
                />
              </View>
              <Skeleton
                width={60}
                height={14}
                borderRadius={borderRadius.sm}
                baseColor={colors.surfaceContainerHigh}
              />
            </View>
          </View>
        ))}
      </SkeletonGroup>
    </View>
  );
}

function ActivityError({
  message,
  onRetry,
  styles,
  colors,
}: {
  message: string;
  onRetry: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.errorContainer}>
      <MaterialIcons name="error-outline" size={18} color={colors.errorText} />
      <Text style={styles.errorText}>{message}</Text>
      <PressableScale
        accessibilityRole="button"
        onPress={onRetry}
        hitSlop={8}
        haptic="light"
        style={styles.retryPill}
      >
        <Text style={styles.retryText}>Retry</Text>
      </PressableScale>
    </View>
  );
}

function ActivityRow({
  item,
  index,
  showDivider,
  router,
  styles,
  colors,
}: {
  item: ActivityItem;
  index: number;
  showDivider: boolean;
  router: ReturnType<typeof useRouter>;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  const isIncome = item.kind === 'income';
  const isTransfer = item.kind === 'transfer';
  const iconName = isTransfer ? 'swap-horiz' : isIncome ? 'south-west' : 'receipt-long';
  const iconBg = isIncome
    ? withAlpha(colors.primary, 0.14)
    : colors.surfaceContainerHigh;
  const iconColor = isIncome
    ? colors.primary
    : isTransfer
      ? colors.outline
      : colors.onSurfaceVariant;

  return (
    <Animated.View
      entering={FadeInDown.delay(index * STAGGER_MS).duration(TIMING_FAST)}
    >
      {showDivider && <View style={styles.divider} />}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Edit transaction ${item.merchant}, ${item.amount}`}
        haptic="light"
        scale={0.985}
        onPress={() => {
          router.push({
            pathname: '/(app)/(home)/update-expense',
            params: {
              editSource: item.source,
              editId: String(item.rawId),
              amount: String(item.rawAmount),
              type: item.kind === 'transfer' ? 'expense' : item.kind,
              merchant: item.merchant,
              note: item.note ?? '',
              spentOn: item.rawDate,
              categoryId:
                item.categoryId === null || item.categoryId === undefined
                  ? ''
                  : String(item.categoryId),
            },
          });
        }}
        style={styles.rowContainer}
      >
        <View style={[styles.icon, { backgroundColor: iconBg }]}>
          <MaterialIcons name={iconName} size={18} color={iconColor} />
        </View>

        <View style={styles.details}>
          <Text style={styles.merchant} numberOfLines={1}>
            {item.merchant}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {item.category} · {item.date}
          </Text>
          {item.note && item.note !== item.merchant ? (
            <Text style={styles.noteText} numberOfLines={1}>
              {item.note}
            </Text>
          ) : null}
        </View>

        <Text
          style={[
            styles.amount,
            isIncome && styles.amountIncome,
            isTransfer && styles.amountTransfer,
          ]}
        >
          {item.amount}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

export default function RecentActivity({
  isRefreshing,
  onRefreshComplete,
}: {
  isRefreshing?: boolean;
  onRefreshComplete?: () => void;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { data: expenses, isLoading, error, refetch } = useExpenses(5);

  useEffect(() => {
    if (isRefreshing) {
      void refetch().finally(() => {
        onRefreshComplete?.();
      });
    }
  }, [isRefreshing, refetch, onRefreshComplete]);

  const items = expenses ? expenses.map(toActivityItem) : null;
  const errorMessage = error instanceof Error
    ? error.message
    : error
      ? 'Unable to load recent activity.'
      : null;

  let content: ReactNode;
  if (errorMessage && items === null) {
    content = (
      <ActivityError
        message={errorMessage}
        onRetry={() => void refetch()}
        styles={styles}
        colors={colors}
      />
    );
  } else if (isLoading && items === null) {
    content = <ActivitySkeleton styles={styles} colors={colors} />;
  } else if (items?.length === 0) {
    content = (
      <View style={styles.sheet}>
        {errorMessage && (
          <ActivityError
            message={errorMessage}
            onRetry={() => void refetch()}
            styles={styles}
            colors={colors}
          />
        )}
        <View style={styles.emptyState}>
          <MaterialIcons name="receipt-long" size={24} color={colors.outline} />
          <Text style={styles.emptyTitle}>No transactions yet</Text>
        </View>
      </View>
    );
  } else if (items) {
    content = (
      <View style={styles.sheet}>
        {errorMessage && (
          <ActivityError
            message={errorMessage}
            onRetry={() => void refetch()}
            styles={styles}
            colors={colors}
          />
        )}
        {items.map((item, idx) => (
          <ActivityRow
            key={item.id}
            item={item}
            index={idx}
            showDivider={idx > 0}
            router={router}
            styles={styles}
            colors={colors}
          />
        ))}
      </View>
    );
  } else {
    content = <ActivitySkeleton styles={styles} colors={colors} />;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Recent Activity</Text>
      <View
        accessibilityLabel={items === null && !errorMessage ? 'Loading recent activity' : undefined}
        accessibilityRole={items === null && !errorMessage ? 'progressbar' : undefined}
      >
        {content}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    section: {
      gap: spacing.smMd,
    },
    heading: {
      ...typography.headlineSm,
      color: colors.onSurface,
      paddingHorizontal: 2,
    },
    sheet: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      overflow: 'hidden',
    },
    rowContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
      paddingHorizontal: spacing.md,
      paddingVertical: 14,
      minHeight: 60,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.borderSubtle,
      marginLeft: spacing.md + 38 + spacing.smMd,
      marginRight: spacing.md,
    },
    icon: {
      width: 38,
      height: 38,
      borderRadius: borderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    details: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    merchant: {
      ...typography.titleSm,
      color: colors.onSurface,
    },
    meta: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
    },
    noteText: {
      ...typography.bodySm,
      color: colors.outline,
      marginTop: 1,
    },
    amount: {
      ...typography.titleSm,
      color: colors.onSurface,
      textAlign: 'right',
      ...tabularNums,
    },
    amountIncome: {
      color: colors.positive,
    },
    amountTransfer: {
      color: colors.onSurfaceVariant,
    },
    emptyState: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
    },
    emptyTitle: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
    },
    errorContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      backgroundColor: colors.errorMuted,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.errorBorder,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      flex: 1,
    },
    retryPill: {
      minHeight: 36,
      paddingHorizontal: spacing.smMd,
      justifyContent: 'center',
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerHigh,
    },
    retryText: {
      ...typography.labelMd,
      color: colors.primary,
      fontWeight: '600',
    },
    skeletonDetails: {
      flex: 1,
      gap: spacing.xs,
    },
  });
