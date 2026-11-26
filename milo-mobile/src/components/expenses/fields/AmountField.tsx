import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { TransactionType } from '../types';

interface Props {
  value: string;
  type?: TransactionType;
  error?: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
}

export default function AmountField({
  value,
  type = 'expense',
  error,
  onChangeText,
  onBlur,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);
  const isIncome = type === 'income';

  const handleBlur = () => {
    setFocused(false);
    onBlur?.();
  };

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.heroSurface,
          focused && (isIncome ? styles.surfaceFocusedIncome : styles.surfaceFocused),
          Boolean(error) && styles.surfaceError,
        ]}
      >
        <View style={styles.inputRow}>
          <Text
            style={[
              styles.currencyPrefix,
              isIncome ? styles.currencyPrefixIncome : styles.currencyPrefixExpense,
            ]}
          >
            {isIncome ? '+$' : '-$'}
          </Text>
          <TextInput
            accessibilityLabel={isIncome ? 'Income amount' : 'Expense amount'}
            style={styles.input}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={handleBlur}
            placeholder="0.00"
            placeholderTextColor={withAlpha(colors.outline, 0.38)}
            keyboardType="decimal-pad"
            returnKeyType="done"
            selectionColor={colors.primary}
            cursorColor={colors.primary}
          />
        </View>
      </View>
      {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
    },
    heroSurface: {
      width: '100%',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xxl,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    surfaceFocused: {
      backgroundColor: colors.surfaceContainer,
      borderColor: withAlpha(colors.primary, 0.65),
    },
    surfaceFocusedIncome: {
      backgroundColor: colors.surfaceContainer,
      borderColor: colors.primary,
    },
    surfaceError: {
      borderColor: colors.error,
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    currencyPrefix: {
      fontSize: 34,
      lineHeight: 42,
      fontWeight: '700',
      marginRight: 4,
      ...tabularNums,
    },
    currencyPrefixIncome: {
      color: colors.primary,
    },
    currencyPrefixExpense: {
      color: colors.onSurfaceVariant,
    },
    input: {
      fontSize: 42,
      lineHeight: 48,
      letterSpacing: -1.2,
      fontWeight: '700',
      color: colors.onSurface,
      minWidth: 96,
      paddingVertical: 0,
      margin: 0,
      textAlign: 'left',
      textAlignVertical: 'center',
      includeFontPadding: false,
      ...tabularNums,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      marginTop: spacing.xs,
      marginLeft: spacing.xs,
    },
  });
