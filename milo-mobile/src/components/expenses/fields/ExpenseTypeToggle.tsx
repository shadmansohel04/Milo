import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { SPRING_SNAPPY } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { selectionHaptic } from '@/utils/haptics';
import type { TransactionType } from '../types';

interface Props {
  value: TransactionType;
  onChange: (type: TransactionType) => void;
}

export default function ExpenseTypeToggle({ value, onChange }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [trackWidth, setTrackWidth] = useState(0);
  const initializedRef = useRef(false);

  const isExpense = value === 'expense';
  const isIncome = value === 'income';
  const pillWidth = trackWidth > 0 ? (trackWidth - spacing.xs * 2) / 2 : 0;

  const translateX = useSharedValue(0);

  useEffect(() => {
    if (pillWidth > 0) {
      const target = isIncome ? pillWidth : 0;
      if (!initializedRef.current) {
        initializedRef.current = true;
        translateX.value = target;
      } else {
        translateX.value = withSpring(target, SPRING_SNAPPY);
      }
    }
  }, [isIncome, pillWidth, translateX]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && w !== trackWidth) {
      setTrackWidth(w);
    }
  };

  const handleSelect = (next: TransactionType) => {
    if (next !== value) {
      void selectionHaptic();
      onChange(next);
    }
  };

  return (
    <View style={styles.container} onLayout={handleLayout}>
      {pillWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activePill,
            { width: pillWidth },
            isIncome ? styles.incomePill : styles.expensePill,
            pillStyle,
          ]}
        />
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: isExpense }}
        accessibilityLabel="Select expense"
        style={styles.button}
        onPress={() => handleSelect('expense')}
      >
        <Text style={[styles.text, isExpense && styles.activeExpenseText]}>
          Expense
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: isIncome }}
        accessibilityLabel="Select income"
        style={styles.button}
        onPress={() => handleSelect('income')}
      >
        <Text style={[styles.text, isIncome && styles.activeIncomeText]}>
          Income
        </Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      width: '100%',
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      padding: spacing.xs,
      position: 'relative',
    },
    activePill: {
      position: 'absolute',
      top: spacing.xs,
      bottom: spacing.xs,
      left: spacing.xs,
      borderRadius: borderRadius.lg,
    },
    expensePill: {
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    incomePill: {
      backgroundColor: withAlpha(colors.primary, 0.16),
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.4),
    },
    button: {
      flex: 1,
      minHeight: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: borderRadius.lg,
    },
    text: {
      ...typography.labelLg,
      color: colors.onSurfaceVariant,
      fontWeight: '600',
    },
    activeExpenseText: {
      color: colors.onSurface,
    },
    activeIncomeText: {
      color: colors.primary,
    },
  });
