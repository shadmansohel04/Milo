import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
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
import { setOverallBudget } from '@/services/budgets-api';
import { lightHaptic, mediumHaptic, selectionHaptic } from '../utils/haptics';

interface Props {
  onSuccess: () => void;
  onSkip: () => void;
}

const PRESETS = [1500, 2500, 4000, 5000];

export default function StepMonthlyBudget({ onSuccess, onSkip }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [budgetInput, setBudgetInput] = useState<string>('3000');
  const [selectedPreset, setSelectedPreset] = useState<number | null>(3000);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectPreset = (amount: number) => {
    void selectionHaptic();
    setSelectedPreset(amount);
    setBudgetInput(amount.toString());
    setErrorMsg(null);
  };

  const handleInputChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setBudgetInput(cleaned);
    setSelectedPreset(null);
    setErrorMsg(null);
  };

  const handleSaveBudget = async () => {
    const num = parseFloat(budgetInput);
    if (isNaN(num) || num <= 0) {
      setErrorMsg('Enter a monthly target above $0.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);
      void mediumHaptic();
      await setOverallBudget(num);
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save limit. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = () => {
    void lightHaptic();
    onSkip();
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Animated.View entering={FadeInDown.duration(350).springify()}>
          <Text style={styles.title}>Monthly limit.</Text>
          <Text style={styles.subtitle}>
            Set a spending target—adjust anytime.
          </Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(90).duration(350).springify()} style={styles.inputWrapper}>
          <View style={styles.currencyRow}>
            <Text style={styles.currencySymbol}>$</Text>
            <TextInput
              style={styles.input}
              value={budgetInput}
              onChangeText={handleInputChange}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={withAlpha(colors.outline, 0.4)}
              maxLength={7}
              selectionColor={colors.primary}
            />
            <Text style={styles.perMonthText}>/ mo</Text>
          </View>

          {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(170).duration(350).springify()} style={styles.presetsRow}>
          {PRESETS.map((amount) => {
            const isSelected = selectedPreset === amount || budgetInput === amount.toString();
            return (
              <PressableScale
                key={amount}
                onPress={() => handleSelectPreset(amount)}
                scale={0.95}
                style={[styles.presetChip, isSelected && styles.presetChipActive]}
              >
                <Text style={[styles.presetChipText, isSelected && styles.presetChipTextActive]}>
                  ${amount.toLocaleString()}
                </Text>
              </PressableScale>
            );
          })}
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(240).duration(350).springify()} style={styles.buttonGroup}>
        <PressableScale
          style={[styles.primaryButton, isSubmitting && styles.btnDisabled]}
          onPress={handleSaveBudget}
          disabled={isSubmitting}
          scale={0.97}
          accessibilityRole="button"
        >
          {isSubmitting ? (
            <ActivityIndicator color={colors.onPrimary} size="small" />
          ) : (
            <>
              <Text style={styles.primaryButtonText}>Set Limit</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
            </>
          )}
        </PressableScale>

        <PressableScale
          style={styles.skipButton}
          onPress={handleSkip}
          disabled={isSubmitting}
          scale={0.97}
          hitSlop={10}
        >
          <Text style={styles.skipButtonText}>Skip for now</Text>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingHorizontal: spacing.lg,
      justifyContent: 'space-between',
      paddingBottom: spacing.lg,
    },
    content: {
      paddingTop: spacing.md,
    },
    title: {
      ...typography.headlineLgMobile,
      fontSize: 30,
      lineHeight: 36,
      color: colors.onSurface,
      marginBottom: 6,
      marginTop: spacing.sm,
    },
    subtitle: {
      ...typography.bodyLg,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.xl,
    },
    inputWrapper: {
      width: '100%',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xxl,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.lg,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
      marginBottom: spacing.md,
    },
    currencyRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'center',
    },
    currencySymbol: {
      fontSize: 32,
      fontWeight: '700',
      color: colors.primary,
      marginRight: 4,
    },
    input: {
      fontSize: 42,
      fontWeight: '700',
      color: colors.onSurface,
      textAlign: 'center',
      minWidth: 100,
      letterSpacing: -1,
      ...tabularNums,
    },
    perMonthText: {
      ...typography.titleSm,
      color: colors.outline,
      marginLeft: 6,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      marginTop: spacing.sm,
      textAlign: 'center',
    },
    presetsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      justifyContent: 'space-between',
    },
    presetChip: {
      flex: 1,
      minHeight: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    presetChipActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: colors.primary,
    },
    presetChipText: {
      ...typography.labelMd,
      color: colors.onSurfaceVariant,
      ...tabularNums,
    },
    presetChipTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
    buttonGroup: {
      width: '100%',
      gap: spacing.smMd,
    },
    primaryButton: {
      height: 52,
      backgroundColor: colors.primary,
      borderRadius: borderRadius.full,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    btnDisabled: {
      opacity: 0.6,
    },
    primaryButtonText: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    skipButton: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    skipButtonText: {
      ...typography.labelLg,
      color: colors.outline,
    },
  });
