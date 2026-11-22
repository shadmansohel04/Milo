import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import theme from '@/constants/theme';
import type { TransactionType } from '../types';

const { colors, spacing, borderRadius, typography } = theme;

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
  const [focused, setFocused] = useState(false);
  const isIncome = type === 'income';

  const handleBlur = () => {
    setFocused(false);
    onBlur?.();
  };

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>Amount</Text>
      <View
        style={[
          styles.container,
          focused && styles.containerFocused,
          Boolean(error) && styles.containerError,
        ]}
      >
        <Text style={[styles.currencyPrefix, isIncome ? styles.currencyPrefixIncome : styles.currencyPrefixExpense]}>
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
          placeholderTextColor={theme.withAlpha(colors.outline, 0.35)}
          keyboardType="decimal-pad"
          returnKeyType="done"
          selectionColor={colors.primary}
          cursorColor={colors.primary}
        />
      </View>
      {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  label: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  container: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.transparent,
  },
  containerFocused: {
    backgroundColor: colors.surfaceContainer,
    borderColor: colors.primary,
  },
  containerError: {
    borderColor: colors.error,
  },
  currencyPrefix: {
    ...typography.headlineLg,
    color: colors.primary,
    fontWeight: '700',
    marginRight: 6,
    lineHeight: undefined,
  },
  currencyPrefixIncome: {
    color: colors.primary,
  },
  currencyPrefixExpense: {
    color: colors.onSurfaceVariant,
  },
  input: {
    ...typography.headlineLg,
    flex: 1,
    color: colors.onSurface,
    fontWeight: '700',
    paddingVertical: 0,
    margin: 0,
    lineHeight: undefined,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  errorText: {
    ...typography.bodySm,
    color: colors.error,
    marginTop: 4,
    marginLeft: 4,
  },
});
