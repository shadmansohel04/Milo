import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { setOverallBudget } from '@/services/budgets-api';
import { lightHaptic, mediumHaptic, selectionHaptic } from '../utils/haptics';

interface Props {
  onSuccess: () => void;
  onSkip: () => void;
}

const PRESETS = [1500, 2500, 4000, 5000];

export default function StepMonthlyBudget({ onSuccess, onSkip }: Props) {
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
      setErrorMsg('Please enter a valid monthly budget amount.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);
      void mediumHaptic();
      await setOverallBudget(num);
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save budget. Please try again.');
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
      {/* Visual Header */}
      <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.iconCircle}>
        <Ionicons name="pie-chart-outline" size={32} color="#4edea3" />
      </Animated.View>

      <Animated.Text entering={FadeInDown.duration(400).delay(200)} style={styles.title}>
        Overall Monthly Budget
      </Animated.Text>

      <Animated.Text entering={FadeInDown.duration(400).delay(250)} style={styles.subtitle}>
        Set a master monthly spending target. All category spending will flow into this, and you can flex it anytime.
      </Animated.Text>

      {/* Input Area */}
      <Animated.View entering={FadeInDown.duration(400).delay(300)} style={styles.inputWrapper}>
        <View style={styles.currencyRow}>
          <Text style={styles.currencySymbol}>$</Text>
          <TextInput
            style={styles.input}
            value={budgetInput}
            onChangeText={handleInputChange}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor="rgba(255, 255, 255, 0.2)"
            maxLength={7}
            selectionColor="#4edea3"
          />
          <Text style={styles.perMonthText}>/ mo</Text>
        </View>

        {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
      </Animated.View>

      {/* Preset Chips */}
      <Animated.View entering={FadeInDown.duration(400).delay(350)} style={styles.presetsRow}>
        {PRESETS.map((amount) => {
          const isSelected = selectedPreset === amount || budgetInput === amount.toString();
          return (
            <Pressable
              key={amount}
              onPress={() => handleSelectPreset(amount)}
              style={[styles.presetChip, isSelected && styles.presetChipActive]}
            >
              <Text style={[styles.presetChipText, isSelected && styles.presetChipTextActive]}>
                ${amount.toLocaleString()}
              </Text>
            </Pressable>
          );
        })}
      </Animated.View>

      {/* Action Buttons */}
      <Animated.View entering={FadeInDown.duration(400).delay(400)} style={styles.buttonGroup}>
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]}
          onPress={handleSaveBudget}
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#051f15" size="small" />
          ) : (
            <>
              <Text style={styles.primaryButtonText}>Set Overall Budget</Text>
              <Ionicons name="arrow-forward" size={18} color="#051f15" />
            </>
          )}
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.skipButton, pressed && styles.skipButtonPressed]}
          onPress={handleSkip}
          disabled={isSubmitting}
        >
          <Text style={styles.skipButtonText}>Skip for now</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(78, 222, 163, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(78, 222, 163, 0.25)',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#e0e3e8',
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#9098a5',
    textAlign: 'center',
    marginBottom: 24,
    paddingHorizontal: 12,
  },
  inputWrapper: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 16,
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
  },
  currencySymbol: {
    fontSize: 32,
    fontWeight: '600',
    color: '#4edea3',
    marginRight: 4,
  },
  input: {
    fontSize: 36,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    minWidth: 100,
    letterSpacing: -0.5,
  },
  perMonthText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#9098a5',
    marginLeft: 6,
  },
  errorText: {
    fontSize: 12,
    color: '#ff6b6b',
    marginTop: 8,
    textAlign: 'center',
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginBottom: 28,
  },
  presetChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  presetChipActive: {
    backgroundColor: 'rgba(78, 222, 163, 0.16)',
    borderColor: '#4edea3',
  },
  presetChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9098a5',
  },
  presetChipTextActive: {
    color: '#4edea3',
  },
  buttonGroup: {
    width: '100%',
    gap: 12,
  },
  primaryButton: {
    height: 52,
    backgroundColor: '#4edea3',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  primaryButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#051f15',
  },
  skipButton: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButtonPressed: {
    opacity: 0.6,
  },
  skipButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#9098a5',
  },
});
