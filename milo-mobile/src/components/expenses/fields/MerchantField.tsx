import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface Props {
  value: string;
  error?: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
}

export default function MerchantField({
  value,
  error,
  onChangeText,
  onBlur,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);

  const handleBlur = () => {
    setFocused(false);
    onBlur?.();
  };

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>Merchant</Text>
      <View
        style={[
          styles.container,
          focused && styles.containerFocused,
          Boolean(error) && styles.containerError,
        ]}
      >
        <MaterialIcons
          name="storefront"
          size={19}
          color={focused ? colors.primary : colors.outline}
          style={styles.icon}
        />
        <TextInput
          accessibilityLabel="Merchant or store name"
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          maxLength={255}
          placeholder="Trader Joe's, Target, Uber"
          placeholderTextColor={withAlpha(colors.outline, 0.45)}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          returnKeyType="next"
        />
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
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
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
    icon: {
      marginRight: spacing.sm,
    },
    input: {
      ...typography.bodyLg,
      flex: 1,
      color: colors.onSurface,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      marginTop: spacing.xs,
      marginLeft: spacing.xs,
    },
  });
