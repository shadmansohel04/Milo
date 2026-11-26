import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import type { IconName, ParentCategory } from './data';

interface NameFieldProps {
  value: string;
  onChangeText: (text: string) => void;
}

export function CategoryNameField({ value, onChangeText }: NameFieldProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createNameStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.container,
        focused && styles.focused,
      ]}
    >
      <Text style={styles.label}>Title</Text>
      <TextInput
        accessibilityLabel="Category title"
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        maxLength={100}
        placeholder="Coffee, SaaS, Transit"
        placeholderTextColor={withAlpha(colors.outline, 0.45)}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        returnKeyType="done"
      />
    </View>
  );
}

const createNameStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 62,
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
    },
    focused: {
      backgroundColor: colors.surfaceContainer,
      borderColor: colors.primary,
    },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: 2,
    },
    input: {
      ...typography.headlineSm,
      color: colors.onSurface,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
  });

interface ParentCategoryRowProps {
  parent: ParentCategory;
}

export function ParentCategoryRow({ parent }: ParentCategoryRowProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createParentRowStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <View style={styles.left}>
        <MaterialIcons
          name="subdirectory-arrow-right"
          size={18}
          color={colors.onSurfaceVariant}
        />
        <Text style={styles.label}>Parent</Text>
      </View>
      <View style={styles.pill}>
        <MaterialIcons name={parent.icon} size={16} color={colors.primary} />
        <Text style={styles.pillText}>{parent.label}</Text>
      </View>
    </View>
  );
}

const createParentRowStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      width: '100%',
      backgroundColor: colors.surfaceContainerLow,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderRadius: borderRadius.xl,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    left: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerHigh,
    },
    pillText: {
      ...typography.labelMd,
      color: colors.onSurface,
      fontWeight: '600',
    },
  });

interface IconPreviewProps {
  icon: IconName;
}

export function IconPreview({ icon }: IconPreviewProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createIconPreviewStyles(colors), [colors]);

  return (
    <PressableScale
      accessibilityLabel="Selected category icon preview"
      haptic="light"
      scale={0.94}
      style={styles.badge}
    >
      <MaterialIcons name={icon} size={28} color={colors.primary} />
    </PressableScale>
  );
}

const createIconPreviewStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    badge: {
      width: 62,
      height: 62,
      borderRadius: borderRadius.xl,
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderWidth: 1.5,
      borderColor: withAlpha(colors.primary, 0.32),
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

interface BudgetFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
}

export function CategoryBudgetField({ value, onChangeText, error }: BudgetFieldProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createBudgetFieldStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>Monthly Limit (Optional)</Text>
      <View
        style={[
          styles.container,
          focused && styles.containerFocused,
          Boolean(error) && styles.containerError,
        ]}
      >
        <Text style={styles.currencyPrefix}>$</Text>
        <TextInput
          accessibilityLabel="Monthly budget amount"
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="0.00"
          placeholderTextColor={withAlpha(colors.outline, 0.4)}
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

const createBudgetFieldStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
    },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: 6,
    },
    container: {
      width: '100%',
      height: 52,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
    },
    containerFocused: {
      backgroundColor: colors.surfaceContainer,
      borderColor: colors.primary,
    },
    containerError: {
      borderColor: colors.error,
    },
    currencyPrefix: {
      ...typography.headlineSm,
      color: colors.primary,
      fontWeight: '700',
      marginRight: 6,
      lineHeight: undefined,
    },
    input: {
      ...typography.headlineSm,
      color: colors.onSurface,
      flex: 1,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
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
