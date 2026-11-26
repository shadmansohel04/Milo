import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { borderRadius, spacing, typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from './PressableScale';

type IconName = ComponentProps<typeof MaterialIcons>['name'];

interface Props {
  label: string;
  accessibilityLabel: string;
  icon: IconName;
  iconPosition?: 'before' | 'after';
  isLoading?: boolean;
  onPress: () => void;
}

export default function PrimaryActionButton({
  label,
  accessibilityLabel,
  icon,
  iconPosition = 'after',
  isLoading = false,
  onPress,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const iconElement = (
    <MaterialIcons
      name={icon}
      size={iconPosition === 'before' ? 20 : 18}
      color={colors.onPrimary}
    />
  );

  return (
    <View style={styles.wrapper}>
      <PressableScale
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        onPress={onPress}
        disabled={isLoading}
        haptic="medium"
        scale={0.98}
        style={[styles.button, isLoading && styles.buttonDisabled]}
      >
        {isLoading ? (
          <ActivityIndicator color={colors.onPrimary} size="small" />
        ) : (
          <>
            {iconPosition === 'before' && iconElement}
            <Text style={styles.text}>{label}</Text>
            {iconPosition === 'after' && iconElement}
          </>
        )}
      </PressableScale>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      paddingTop: spacing.xs,
      width: '100%',
    },
    button: {
      width: '100%',
      minHeight: 52,
      paddingVertical: 14,
      paddingHorizontal: spacing.lg,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.18,
      shadowRadius: 8,
      elevation: 4,
    },
    buttonDisabled: {
      opacity: 0.55,
    },
    text: {
      ...typography.titleMd,
      color: colors.onPrimary,
      fontWeight: '700',
    },
  });
