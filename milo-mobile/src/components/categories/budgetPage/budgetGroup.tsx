import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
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
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { selectionHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import ProgressBar from '@/components/categories/budgetPage/progressBar';
import { BudgetFlexibility, BudgetGroupData } from '@/services/budgets-api';
import { formatMoney, percent } from '@/components/categories/budgetPage/format';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface BudgetEditItem {
  budgetid: number;
  categoryid: number;
  name: string;
  amount: number;
  baseline_limit?: number | null;
  flexibility?: BudgetFlexibility;
  min_floor?: number | null;
  icon?: string | null;
}

export interface BudgetAddItem {
  categoryid: number;
  name: string;
  icon?: string | null;
}

interface Props {
  group: BudgetGroupData;
  onEditBudget?: (budget: BudgetEditItem) => void;
  onAddBudget?: (item: BudgetAddItem) => void;
}

export default function BudgetGroup({ group, onEditBudget, onAddBudget }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [expanded, setExpanded] = useState(true);

  const spent = group.spent;
  const limit = group.limit;
  const pct = percent(spent, limit);
  const isOver = limit > 0 && spent > limit;
  const barColor = isOver
    ? colors.error
    : pct >= 85
      ? colors.warning
      : colors.primary;

  const chevronDeg = useSharedValue(expanded ? 0 : -90);

  useEffect(() => {
    chevronDeg.value = withTiming(expanded ? 0 : -90, { duration: TIMING_FAST });
  }, [chevronDeg, expanded]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronDeg.value}deg` }],
  }));

  const toggleExpanded = () => {
    if (group.children.length === 0) return;
    void selectionHaptic();
    if (Platform.OS !== 'web') {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setExpanded((e) => !e);
  };

  const iconName = (group.icon && group.icon in MaterialIcons.glyphMap
    ? group.icon
    : 'folder') as keyof typeof MaterialIcons.glyphMap;

  return (
    <View style={styles.card}>
      <Pressable
        style={({ pressed }) => [styles.parent, pressed && styles.parentPressed]}
        onPress={toggleExpanded}
      >
        <View style={styles.parentTop}>
          <View style={styles.titleWrap}>
            <View style={[styles.iconBox, isOver && styles.iconBoxOver]}>
              <MaterialIcons
                name={iconName}
                size={18}
                color={isOver ? colors.errorText : colors.primary}
              />
            </View>
            <View style={styles.titleBlock}>
              <Text style={styles.title} numberOfLines={1}>
                {group.name}
              </Text>
              {(group.adjustment !== undefined && group.adjustment !== 0) ||
              group.flexibility === 'protected' ||
              (group.committed_upcoming !== undefined && group.committed_upcoming > 0) ? (
                <View style={styles.metaBadgeRow}>
                  {group.flexibility === 'protected' && (
                    <View style={styles.protectedPill}>
                      <MaterialIcons name="lock-outline" size={11} color={colors.outline} />
                      <Text style={styles.protectedPillText}>Protected</Text>
                    </View>
                  )}
                  {group.committed_upcoming !== undefined && group.committed_upcoming > 0 && (
                    <View style={styles.protectedPill}>
                      <MaterialIcons name="event-repeat" size={11} color={colors.outline} />
                      <Text style={styles.protectedPillText}>
                        {formatMoney(group.committed_upcoming)} bills locked
                      </Text>
                    </View>
                  )}
                  {group.adjustment !== undefined && group.adjustment !== 0 && (
                    <View
                      style={[
                        styles.adjustPill,
                        group.adjustment > 0 ? styles.adjustPillPositive : styles.adjustPillTrimmed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.adjustPillText,
                          { color: group.adjustment > 0 ? colors.positive : colors.warning },
                        ]}
                      >
                        {group.adjustment > 0
                          ? `+${formatMoney(group.adjustment)} healed`
                          : `−${formatMoney(Math.abs(group.adjustment))} shared`}
                      </Text>
                    </View>
                  )}
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.rightWrap}>
            <View style={styles.amountRow}>
              <Text style={styles.parentSpent}>{formatMoney(spent)}</Text>
              <Text style={styles.muted}>/ {formatMoney(limit)}</Text>
            </View>

            {group.budgetid !== null && onEditBudget ? (
              <PressableScale
                accessibilityLabel="Edit category budget"
                accessibilityRole="button"
                hitSlop={8}
                haptic="light"
                scale={0.9}
                onPress={(e) => {
                  e.stopPropagation();
                  onEditBudget({
                    budgetid: group.budgetid!,
                    categoryid: group.id,
                    name: group.name,
                    amount: group.baseline_limit ?? group.limit,
                    baseline_limit: group.baseline_limit,
                    flexibility: group.flexibility,
                    min_floor: group.min_floor,
                    icon: group.icon,
                  });
                }}
                style={styles.editIconBtn}
              >
                <MaterialIcons name="edit" size={16} color={colors.outline} />
              </PressableScale>
            ) : group.budgetid === null && onAddBudget ? (
              <PressableScale
                accessibilityLabel="Set budget for this group"
                accessibilityRole="button"
                hitSlop={8}
                haptic="light"
                scale={0.9}
                onPress={(e) => {
                  e.stopPropagation();
                  onAddBudget({
                    categoryid: group.id,
                    name: group.name,
                    icon: group.icon,
                  });
                }}
                style={styles.editIconBtn}
              >
                <MaterialIcons name="add" size={18} color={colors.primary} />
              </PressableScale>
            ) : null}

            {group.children.length > 0 && (
              <Animated.View style={chevronStyle}>
                <MaterialIcons name="expand-more" size={20} color={colors.outline} />
              </Animated.View>
            )}
          </View>
        </View>

        <ProgressBar value={pct} height={5} color={barColor} />
      </Pressable>

      {expanded && group.children.length > 0 && (
        <View style={styles.children}>
          <View style={styles.line} />
          {group.children.map((c) => (
            <View key={c.id} style={styles.child}>
              <Text style={styles.childName}>{c.name}</Text>
              <Text style={styles.childSpent}>{formatMoney(c.spent)}</Text>
            </View>
          ))}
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
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      overflow: 'hidden',
    },
    parent: {
      padding: spacing.md,
    },
    parentPressed: {
      opacity: 0.92,
    },
    parentTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.smMd,
      gap: spacing.sm,
    },
    titleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
      flex: 1,
      minWidth: 0,
    },
    iconBox: {
      width: 34,
      height: 34,
      borderRadius: borderRadius.md,
      backgroundColor: withAlpha(colors.primary, 0.12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconBoxOver: {
      backgroundColor: colors.errorMuted,
    },
    title: {
      ...typography.titleSm,
      color: colors.onSurface,
      flexShrink: 1,
    },
    titleBlock: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    metaBadgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
    },
    protectedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: borderRadius.sm,
    },
    protectedPillText: {
      ...typography.labelSm,
      color: colors.outline,
      fontSize: 10,
    },
    adjustPill: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: borderRadius.sm,
    },
    adjustPillPositive: {
      backgroundColor: colors.positiveMuted,
    },
    adjustPillTrimmed: {
      backgroundColor: colors.warningMuted,
    },
    adjustPillText: {
      ...typography.labelSm,
      fontSize: 10,
      ...tabularNums,
    },
    rightWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 0,
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
    },
    parentSpent: {
      ...typography.labelLg,
      color: colors.onSurface,
      ...tabularNums,
    },
    muted: {
      ...typography.bodySm,
      color: colors.outline,
      ...tabularNums,
    },
    editIconBtn: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: borderRadius.md,
    },
    children: {
      paddingLeft: 48,
      paddingRight: spacing.md,
      paddingBottom: spacing.md,
      gap: 10,
    },
    line: {
      position: 'absolute',
      left: 32,
      top: 0,
      bottom: spacing.md,
      width: 1,
      backgroundColor: colors.borderSubtle,
    },
    child: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    childName: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
    },
    childSpent: {
      ...typography.labelMd,
      color: colors.onSurface,
      ...tabularNums,
    },
  });
