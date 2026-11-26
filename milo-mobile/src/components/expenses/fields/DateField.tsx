import React, { useMemo, useState } from 'react';
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import {
  Keyboard,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { selectionHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import { getTodayIsoDate, getYesterdayIsoDate } from '../validation';

function isoToDate(iso: string): Date {
  if (!iso) return new Date();
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || !parts.every(Number.isInteger)) {
    return new Date();
  }
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return new Date();
  }
  return date;
}

function dateToIso(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(iso: string): string {
  if (!iso) return 'Select date';
  const today = getTodayIsoDate();
  const yesterday = getYesterdayIsoDate();
  if (iso === today) return `Today · ${isoToDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  if (iso === yesterday) return `Yesterday · ${isoToDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  return isoToDate(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface Props {
  value: string;
  error?: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
}

export default function DateField({
  value,
  error,
  onChangeText,
  onBlur,
}: Props) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [showPicker, setShowPicker] = useState(false);

  const today = getTodayIsoDate();
  const yesterday = getYesterdayIsoDate();

  const togglePicker = (open: boolean) => {
    if (Platform.OS !== 'web') {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setShowPicker(open);
  };

  const handleFieldPress = () => {
    void selectionHaptic();
    if (Platform.OS === 'ios' && showPicker) {
      togglePicker(false);
      onBlur?.();
      return;
    }

    Keyboard.dismiss();
    togglePicker(true);
  };

  const handlePickerChange = (
    event: DateTimePickerEvent,
    date?: Date,
  ) => {
    if (Platform.OS === 'android') {
      setShowPicker(false);
      if (event.type === 'set' && date) {
        onChangeText(dateToIso(date));
      }
      onBlur?.();
      return;
    }

    if (date) {
      onChangeText(dateToIso(date));
      togglePicker(false);
      onBlur?.();
    }
  };

  const handleShortcut = (iso: string) => {
    void selectionHaptic();
    onChangeText(iso);
    if (showPicker) {
      togglePicker(false);
    }
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>Date</Text>
        <View style={styles.shortcuts}>
          <PressableScale
            accessibilityRole="button"
            scale={0.95}
            style={[styles.shortcutPill, value === today && styles.shortcutPillActive]}
            onPress={() => handleShortcut(today)}
          >
            <Text style={[styles.shortcutText, value === today && styles.shortcutTextActive]}>
              Today
            </Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            scale={0.95}
            style={[styles.shortcutPill, value === yesterday && styles.shortcutPillActive]}
            onPress={() => handleShortcut(yesterday)}
          >
            <Text style={[styles.shortcutText, value === yesterday && styles.shortcutTextActive]}>
              Yesterday
            </Text>
          </PressableScale>
        </View>
      </View>

      <View
        style={[
          styles.container,
          showPicker && styles.containerFocused,
          Boolean(error) && styles.containerError,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Expense date ${value || 'not selected'}. Tap to change`}
          onPress={handleFieldPress}
          style={({ pressed }) => [
            styles.fieldPressable,
            pressed && styles.fieldPressablePressed,
          ]}
        >
          <MaterialIcons
            name="event"
            size={19}
            color={showPicker ? colors.primary : colors.outline}
            style={styles.icon}
          />
          <Text style={styles.input}>{formatDisplayDate(value)}</Text>
          <MaterialIcons
            name={showPicker ? 'expand-less' : 'expand-more'}
            size={20}
            color={colors.outline}
          />
        </Pressable>
      </View>

      {showPicker && (
        <Animated.View
          entering={FadeInDown.duration(TIMING_FAST)}
          style={styles.pickerContainer}
        >
          <DateTimePicker
            value={isoToDate(value)}
            mode="date"
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            maximumDate={isoToDate(getTodayIsoDate())}
            accentColor={colors.primary}
            themeVariant={scheme === 'dark' ? 'dark' : 'light'}
            onChange={handlePickerChange}
          />
        </Animated.View>
      )}
      {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    shortcuts: {
      flexDirection: 'row',
      gap: 6,
    },
    shortcutPill: {
      paddingHorizontal: 10,
      minHeight: 28,
      justifyContent: 'center',
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    shortcutPillActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: withAlpha(colors.primary, 0.4),
    },
    shortcutText: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    shortcutTextActive: {
      color: colors.primary,
    },
    pickerContainer: {
      width: '100%',
      alignItems: 'center',
      marginTop: spacing.xs,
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
    fieldPressable: {
      flex: 1,
      height: '100%',
      flexDirection: 'row',
      alignItems: 'center',
    },
    fieldPressablePressed: {
      opacity: 0.75,
    },
    icon: {
      marginRight: spacing.sm,
    },
    input: {
      ...typography.bodyLg,
      flex: 1,
      color: colors.onSurface,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      marginTop: spacing.xs,
      marginLeft: spacing.xs,
    },
  });
