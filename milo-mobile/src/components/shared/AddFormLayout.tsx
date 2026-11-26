import React, { useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import FormHeader, { FORM_HEADER_HEIGHT } from './FormHeader';
import { MaterialIcons } from '@expo/vector-icons';

interface Props {
  title: string;
  contentTopSpacing?: number;
  onCancel?: () => void;
  /** Override the cancel button label (default "Cancel"). */
  cancelLabel?: string;
  /** Override the cancel button icon (default "close"). */
  cancelIcon?: keyof typeof MaterialIcons.glyphMap;
  onDelete?: () => void;
  isDeleting?: boolean;
  children: React.ReactNode;
}

export default function AddFormLayout({
  title,
  contentTopSpacing = 0,
  onCancel,
  cancelLabel,
  cancelIcon,
  onDelete,
  isDeleting,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <FormHeader
        title={title}
        onCancel={onCancel}
        cancelLabel={cancelLabel}
        cancelIcon={cancelIcon}
        onDelete={onDelete}
        isDeleting={isDeleting}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            {
              paddingTop:
                FORM_HEADER_HEIGHT + insets.top + spacing.md + contentTopSpacing,
              paddingBottom: spacing.xl + insets.bottom,
            },
          ]}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.margin,
      gap: spacing.lg,
    },
  });
