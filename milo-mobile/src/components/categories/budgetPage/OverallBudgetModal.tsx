import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { EASING_OUT, TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import { setOverallBudget } from '@/services/budgets-api';
import { formatMoney } from '@/components/categories/budgetPage/format';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  visible: boolean;
  currentBudget: number | null;
  allocatedBudget: number;
  onClose: () => void;
  onSuccess: () => void;
}

const PRESETS = [1500, 2500, 4000, 5000];

export default function OverallBudgetModal(props: Props) {
  if (!props.visible) return null;
  return <OverallBudgetModalContent {...props} />;
}

function OverallBudgetModalContent({
  visible,
  currentBudget,
  allocatedBudget,
  onClose,
  onSuccess,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const initialAmount =
    currentBudget !== null && currentBudget > 0
      ? currentBudget.toString()
      : allocatedBudget > 0
        ? allocatedBudget.toString()
        : '3000';

  const [amount, setAmount] = useState<string>(initialAmount);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSelectPreset = (preset: number) => {
    void selectionHaptic();
    setAmount(preset.toString());
    setErrorMessage(null);
  };

  const handleSave = async () => {
    Keyboard.dismiss();
    setErrorMessage(null);

    const cleaned = amount.replace(/[^0-9.]/g, '');
    const num = parseFloat(cleaned);

    if (isNaN(num) || num <= 0) {
      setErrorMessage('Enter an amount greater than 0.');
      return;
    }

    const roundedAmount = Math.round(num * 100) / 100;

    void mediumHaptic();
    setIsSubmitting(true);
    try {
      await setOverallBudget(roundedAmount);
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save monthly limit.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDismiss = () => {
    Keyboard.dismiss();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleDismiss}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.overlay} onPress={handleDismiss}>
          <AnimatedPressable
            entering={FadeInDown.duration(TIMING_FAST + 30).easing(EASING_OUT)}
            style={styles.container}
            onPress={(e) => e.stopPropagation()}
          >
              <View style={styles.header}>
                <Text style={styles.title}>Monthly Limit</Text>
                <PressableScale
                  hitSlop={8}
                  haptic="light"
                  onPress={handleDismiss}
                  accessibilityLabel="Close"
                  accessibilityRole="button"
                  style={styles.closeBtn}
                >
                  <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />
                </PressableScale>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollContent}
                bounces={false}
              >
                {errorMessage && (
                  <View style={styles.errorBox}>
                    <MaterialIcons name="error-outline" size={18} color={colors.errorText} />
                    <Text style={styles.errorText}>{errorMessage}</Text>
                  </View>
                )}

                {allocatedBudget > 0 && (
                  <View style={styles.infoBanner}>
                    <MaterialIcons name="info-outline" size={18} color={colors.primary} />
                    <Text style={styles.infoBannerText}>
                      {formatMoney(allocatedBudget)} is already allocated across categories—setting a lower total automatically flexes up to match.
                    </Text>
                  </View>
                )}

                <View style={styles.amountInputContainer}>
                  <Text style={styles.currencyPrefix}>$</Text>
                  <TextInput
                    accessibilityLabel="Overall monthly budget amount"
                    style={styles.amountInput}
                    value={amount}
                    onChangeText={(val) => {
                      setAmount(val);
                      setErrorMessage(null);
                    }}
                    placeholder="0.00"
                    placeholderTextColor={withAlpha(colors.outline, 0.4)}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    selectionColor={colors.primary}
                    cursorColor={colors.primary}
                  />
                </View>

                <View style={styles.presetsRow}>
                  {PRESETS.map((preset) => {
                    const isSelected = amount === preset.toString();
                    return (
                      <PressableScale
                        key={preset}
                        onPress={() => handleSelectPreset(preset)}
                        scale={0.95}
                        style={[styles.presetChip, isSelected && styles.presetChipActive]}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            isSelected && styles.presetChipTextActive,
                          ]}
                        >
                          ${preset.toLocaleString()}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>

                <PressableScale
                  accessibilityLabel="Save monthly limit"
                  disabled={isSubmitting}
                  onPress={handleSave}
                  haptic="medium"
                  scale={0.97}
                  style={[styles.btnSave, isSubmitting && { opacity: 0.5 }]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <>
                      <MaterialIcons name="check" size={18} color={colors.onPrimary} />
                      <Text style={styles.btnSaveText}>Save</Text>
                    </>
                  )}
                </PressableScale>
              </ScrollView>
          </AnimatedPressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    keyboardAvoid: {
      flex: 1,
    },
    overlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.md,
    },
    container: {
      width: '100%',
      maxHeight: '85%',
      overflow: 'hidden',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xxl,
      paddingTop: spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.3,
      shadowRadius: 18,
      elevation: 16,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    scrollContent: {
      gap: spacing.md,
    },
    title: {
      ...typography.headlineSm,
      color: colors.onSurface,
    },
    closeBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -10,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.errorMuted,
      paddingHorizontal: spacing.smMd,
      paddingVertical: 10,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.errorBorder,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      flex: 1,
    },
    infoBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      backgroundColor: withAlpha(colors.primary, 0.08),
      paddingHorizontal: spacing.smMd,
      paddingVertical: 10,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.2),
    },
    infoBannerText: {
      ...typography.bodySm,
      color: colors.onSurface,
      flex: 1,
      lineHeight: 18,
    },
    amountInputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
      height: 56,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    currencyPrefix: {
      ...typography.headlineMd,
      color: colors.primary,
      fontWeight: '700',
      marginRight: 6,
      lineHeight: undefined,
    },
    amountInput: {
      ...typography.headlineMd,
      color: colors.onSurface,
      flex: 1,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
      ...tabularNums,
    },
    presetsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      justifyContent: 'space-between',
    },
    presetChip: {
      flex: 1,
      minHeight: 40,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    presetChipActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: colors.primary,
    },
    presetChipText: {
      ...typography.labelMd,
      color: colors.outline,
      ...tabularNums,
    },
    presetChipTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
    btnSave: {
      height: 48,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: spacing.xs,
    },
    btnSaveText: {
      ...typography.labelLg,
      color: colors.onPrimary,
      fontWeight: '700',
    },
  });
