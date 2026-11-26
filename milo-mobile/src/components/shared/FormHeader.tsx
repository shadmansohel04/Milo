import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from './PressableScale';

export const FORM_HEADER_HEIGHT = 56;

interface Props {
  title: string;
  onCancel?: () => void;
  /** Override the cancel button label (default "Cancel"). */
  cancelLabel?: string;
  /** Override the cancel button icon (default "close"). */
  cancelIcon?: keyof typeof MaterialIcons.glyphMap;
  onDelete?: () => void;
  isDeleting?: boolean;
}

export default function FormHeader({
  title,
  onCancel,
  cancelLabel = 'Cancel',
  cancelIcon = 'close',
  onDelete,
  isDeleting,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <View style={styles.sideSlot}>
          <PressableScale
            accessibilityLabel={cancelLabel}
            accessibilityRole="button"
            onPress={onCancel}
            hitSlop={8}
            haptic="light"
            scale={0.95}
            style={styles.cancel}
          >
            <MaterialIcons
              name={cancelIcon}
              size={18}
              color={colors.onSurfaceVariant}
              style={styles.cancelIcon}
            />
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </PressableScale>
        </View>

        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>

        <View style={[styles.sideSlot, styles.rightSlot]}>
          {onDelete ? (
            <PressableScale
              accessibilityLabel="Delete Expense"
              accessibilityRole="button"
              onPress={onDelete}
              disabled={isDeleting}
              hitSlop={8}
              haptic="medium"
              scale={0.94}
              style={styles.deleteBtn}
            >
              <MaterialIcons
                name="delete-outline"
                size={21}
                color={colors.error}
              />
            </PressableScale>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 50,
      backgroundColor: colors.surfaceTranslucent,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    bar: {
      height: FORM_HEADER_HEIGHT,
      paddingHorizontal: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sideSlot: {
      minWidth: 80,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    rightSlot: {
      alignItems: 'flex-end',
    },
    cancel: {
      minWidth: 44,
      minHeight: 44,
      paddingHorizontal: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    cancelIcon: { marginRight: spacing.xs },
    cancelText: {
      ...typography.labelLg,
      color: colors.onSurfaceVariant,
    },
    title: {
      ...typography.titleMd,
      color: colors.onSurface,
      flex: 1,
      textAlign: 'center',
    },
    deleteBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
