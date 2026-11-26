import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface Props {
  label: string;
  right?: React.ReactNode;
}

export default function SectionHeader({ label, right }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      {right}
    </View>
  );
}

export function useSectionHeaderStyles() {
  const { colors } = useTheme();
  return useMemo(
    () =>
      StyleSheet.create({
        rightPrimary: {
          ...typography.labelSm,
          color: colors.primary,
        },
        rightOutline: {
          ...typography.labelSm,
          color: colors.outline,
        },
      }),
    [colors],
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
    },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
  });
