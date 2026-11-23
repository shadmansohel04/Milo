import React, { useEffect, useState } from 'react';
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
import theme from '@/constants/theme';
import { setOverallBudget } from '@/services/budgets-api';
import { formatMoney } from '@/components/categories/budgetPage/format';

const { colors, spacing, borderRadius, typography } = theme;

interface Props {
  visible: boolean;
  currentBudget: number | null;
  allocatedBudget: number;
  onClose: () => void;
  onSuccess: () => void;
}

const PRESETS = [1500, 2500, 4000, 5000];

export default function OverallBudgetModal({
  visible,
  currentBudget,
  allocatedBudget,
  onClose,
  onSuccess,
}: Props) {
  const [amount, setAmount] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setErrorMessage(null);
      if (currentBudget !== null && currentBudget > 0) {
        setAmount(currentBudget.toString());
      } else if (allocatedBudget > 0) {
        setAmount(allocatedBudget.toString());
      } else {
        setAmount('3000');
      }
    }
  }, [visible, currentBudget, allocatedBudget]);

  const handleSelectPreset = (preset: number) => {
    setAmount(preset.toString());
    setErrorMessage(null);
  };

  const handleSave = async () => {
    Keyboard.dismiss();
    setErrorMessage(null);

    const cleaned = amount.replace(/[^0-9.]/g, '');
    const num = parseFloat(cleaned);

    if (isNaN(num) || num <= 0) {
      setErrorMessage('Please enter a valid monthly amount greater than 0.');
      return;
    }

    const roundedAmount = Math.round(num * 100) / 100;

    setIsSubmitting(true);
    try {
      await setOverallBudget(roundedAmount);
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save overall budget.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDismiss = () => {
    Keyboard.dismiss();
    onClose();
  };

  if (!visible) return null;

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
          <Pressable style={styles.container} onPress={(e) => e.stopPropagation()}>
            {/* Header */}
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Overall Monthly Budget</Text>
                <Text style={styles.subtitle}>
                  Master monthly spending limit for all your expenses
                </Text>
              </View>
              <Pressable hitSlop={8} onPress={handleDismiss} style={styles.closeBtn}>
                <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
              bounces={false}
            >
              {/* Error Box */}
              {errorMessage && (
                <View style={styles.errorBox}>
                  <MaterialIcons name="error-outline" size={18} color={colors.error} />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              {/* Flex Policy Note */}
              {allocatedBudget > 0 && (
                <View style={styles.infoBanner}>
                  <MaterialIcons name="info-outline" size={18} color={colors.primary} />
                  <Text style={styles.infoBannerText}>
                    You have {formatMoney(allocatedBudget)} allocated across categories. If you set your overall budget lower than this, it will automatically flex to match your category allocations.
                  </Text>
                </View>
              )}

              {/* Amount Input */}
              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Monthly Budget Limit</Text>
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
                    placeholderTextColor={theme.withAlpha(colors.outline, 0.35)}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    selectionColor={colors.primary}
                    cursorColor={colors.primary}
                  />
                  <Text style={styles.perMonthText}>/ month</Text>
                </View>
              </View>

              {/* Presets */}
              <View style={styles.presetsRow}>
                {PRESETS.map((preset) => {
                  const isSelected = amount === preset.toString();
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => handleSelectPreset(preset)}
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
                    </Pressable>
                  );
                })}
              </View>

              {/* Actions */}
              <View style={styles.actions}>
                <Pressable
                  accessibilityLabel="Save overall budget"
                  disabled={isSubmitting}
                  onPress={handleSave}
                  style={({ pressed }) => [
                    styles.btnSave,
                    pressed && { opacity: 0.8 },
                    isSubmitting && { opacity: 0.5 },
                  ]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color={colors.onPrimaryContainer} />
                  ) : (
                    <>
                      <MaterialIcons name="check" size={18} color={colors.onPrimaryContainer} />
                      <Text style={styles.btnSaveText}>Save Overall Budget</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.xxl,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  scrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: {
    ...typography.headlineSm,
    color: colors.onSurface,
  },
  subtitle: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.errorMuted,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.errorBorder,
  },
  errorText: {
    ...typography.bodySm,
    color: colors.error,
    flex: 1,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: theme.withAlpha(colors.primary, 0.08),
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.primary, 0.2),
  },
  infoBannerText: {
    ...typography.bodySm,
    color: colors.onSurface,
    flex: 1,
    lineHeight: 18,
  },
  section: {
    gap: 8,
  },
  fieldLabel: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  amountInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: borderRadius.xl,
    paddingHorizontal: 14,
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.transparent,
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
  },
  perMonthText: {
    ...typography.labelMd,
    color: colors.onSurfaceVariant,
    marginLeft: 6,
    lineHeight: undefined,
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginTop: 4,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderFaint,
  },
  presetChipActive: {
    backgroundColor: theme.withAlpha(colors.primary, 0.16),
    borderColor: colors.primary,
  },
  presetChipText: {
    ...typography.labelSm,
    color: colors.outline,
    fontWeight: '600',
  },
  presetChipTextActive: {
    color: colors.primary,
  },
  actions: {
    marginTop: 8,
  },
  btnSave: {
    height: 48,
    borderRadius: borderRadius.xl,
    backgroundColor: colors.primaryContainer,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  btnSaveText: {
    ...typography.labelLg,
    color: colors.onPrimaryContainer,
    fontWeight: '600',
  },
});
