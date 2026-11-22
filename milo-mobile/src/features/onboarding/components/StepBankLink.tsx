import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
  FadeInDown,
} from 'react-native-reanimated';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { LinkExit } from 'react-native-plaid-link-sdk';
import { createLinkToken, exchangePublicToken } from '@/services/plaid-api';
import { lightHaptic, mediumHaptic, successHaptic, selectionHaptic } from '../utils/haptics';

interface Props {
  onSuccess: (institutionName: string, accountsCount: number) => void;
  onSkip: () => void;
}

const SUPPORTED_BANKS = ['Chase', 'Bank of America', 'Wells Fargo', 'Citi', 'Capital One'];

export default function StepBankLink({ onSuccess, onSkip }: Props) {
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Breathing pulse for the Plaid CTA button
  const borderPulse = useSharedValue(1);

  React.useEffect(() => {
    borderPulse.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 1500, easing: Easing.inOut(Easing.ease) }),
        withTiming(1.0, { duration: 1500, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [borderPulse]);

  const buttonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: borderPulse.value }],
  }));

  const handlePlaidSuccess = async (publicToken: string, metadata?: { institution?: { name?: string } }) => {
    try {
      setIsConnecting(true);
      setErrorMsg(null);
      void mediumHaptic();

      const exchangeResult = await exchangePublicToken(publicToken);
      const accountsCount = exchangeResult.sync_summary?.accounts_imported || 1;
      const institutionName = metadata?.institution?.name || 'Linked Bank';

      void successHaptic();
      onSuccess(institutionName, accountsCount);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not link your bank. Please try again.';
      setErrorMsg(message);
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePlaidExit = (exit: LinkExit) => {
    setIsConnecting(false);
    if (exit.error) {
      setErrorMsg(exit.error.displayMessage || exit.error.errorMessage || 'Bank linking was cancelled.');
    }
  };

  const handleConnectBank = async () => {
    try {
      setIsConnecting(true);
      setErrorMsg(null);
      void lightHaptic();

      // Step 1: Create Link Token from backend
      const { link_token } = await createLinkToken();

      // Step 2: Open Native Plaid Link Sheet
      let plaidModule;
      try {
        plaidModule = await import('react-native-plaid-link-sdk');
      } catch {
        throw new Error('Plaid Link requires a native development build (`npx expo run:android` or `npx expo run:ios`).');
      }

      if (!plaidModule.createPlaidLinkSession) {
        throw new Error('Plaid Link SDK is not available in Expo Go. Please use a development build.');
      }

      const session = await plaidModule.createPlaidLinkSession({
        token: link_token,
        onSuccess: (success) => {
          void handlePlaidSuccess(success.publicToken, success.metadata);
        },
        onExit: handlePlaidExit,
        onEvent: (event) => console.info('Plaid Link event', event.eventName),
      });
      await session.open();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not initialize Plaid Link.';
      setIsConnecting(false);

      if (message.includes('native development build') || message.includes('Expo Go')) {
        // Helpful fallback for dev preview
        Alert.alert(
          'Native Build Required for Live Plaid',
          'Plaid Link native SDK requires a development build (`npx expo run:ios` / `android`).\n\nWould you like to simulate a successful sandbox connection for preview?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Simulate Sandbox Bank',
              onPress: () => {
                void successHaptic();
                onSuccess('Chase (Sandbox Demo)', 2);
              },
            },
          ]
        );
      } else {
        setErrorMsg(message);
      }
    }
  };

  const handleSkip = () => {
    void selectionHaptic();
    onSkip();
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        {/* Header Hook */}
        <Animated.View entering={FadeInDown.duration(400).springify()}>
          <View style={styles.badgeRow}>
            <View style={styles.plaidBadge}>
              <MaterialCommunityIcons name="bank" size={14} color="#4edea3" />
              <Text style={styles.badgeText}>Real-Time Sync</Text>
            </View>
          </View>
          <Text style={styles.title}>Connect your bank.</Text>
          <Text style={styles.subtitle}>
            Milo automatically tracks and categorizes your spending.
          </Text>
        </Animated.View>

        {/* 3D Perspective Trust Vault Card */}
        <Animated.View
          entering={FadeInDown.delay(100).duration(400).springify()}
          style={styles.trustCard}
        >
          {/* Supported Bank Logo Pills */}
          <View style={styles.bankMarquee}>
            {SUPPORTED_BANKS.map((bank) => (
              <View key={bank} style={styles.bankChip}>
                <Ionicons name="business" size={12} color="#bbcabf" />
                <Text style={styles.bankChipText}>{bank}</Text>
              </View>
            ))}
          </View>

          {/* Guarantee Badges */}
          <View style={styles.guarantees}>
            <View style={styles.guaranteeRow}>
              <View style={styles.guaranteeIcon}>
                <Ionicons name="lock-closed" size={16} color="#4edea3" />
              </View>
              <View style={styles.guaranteeText}>
                <Text style={styles.guaranteeTitle}>256-Bit Bank-Grade Encryption</Text>
                <Text style={styles.guaranteeSub}>Your credentials are never stored on our servers.</Text>
              </View>
            </View>

            <View style={styles.guaranteeRow}>
              <View style={styles.guaranteeIcon}>
                <Ionicons name="eye-outline" size={16} color="#4edea3" />
              </View>
              <View style={styles.guaranteeText}>
                <Text style={styles.guaranteeTitle}>100% Read-Only Access</Text>
                <Text style={styles.guaranteeSub}>We can never move, withdraw, or transfer your funds.</Text>
              </View>
            </View>
          </View>
        </Animated.View>

        {/* Error Feedback */}
        {errorMsg && (
          <Animated.View entering={FadeInDown.duration(200)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color="#ffb4ab" />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </Animated.View>
        )}
      </View>

      {/* Action Buttons */}
      <View style={styles.bottomSection}>
        <Animated.View style={[styles.pulseWrapper, buttonAnimatedStyle]}>
          <Pressable
            onPress={handleConnectBank}
            disabled={isConnecting}
            style={({ pressed }) => [
              styles.connectBtn,
              isConnecting && styles.btnDisabled,
              pressed && styles.btnPressed,
            ]}
            accessibilityRole="button"
          >
            {isConnecting ? (
              <ActivityIndicator size="small" color="#003824" />
            ) : (
              <>
                <MaterialCommunityIcons name="shield-lock-outline" size={20} color="#003824" />
                <Text style={styles.connectBtnText}>Connect Bank via Plaid</Text>
              </>
            )}
          </Pressable>
        </Animated.View>

        <Pressable
          onPress={handleSkip}
          style={({ pressed }) => [styles.skipBtn, pressed && styles.btnPressed]}
          hitSlop={12}
        >
          <Text style={styles.skipBtnText}>{"I'll do this later (Skip for now)"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingBottom: 24,
  },
  content: {
    paddingTop: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  plaidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(78, 222, 163, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(78, 222, 163, 0.25)',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4edea3',
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    color: '#e0e3e8',
    letterSpacing: -0.6,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    color: '#bbcabf',
    lineHeight: 22,
    marginBottom: 24,
  },
  trustCard: {
    backgroundColor: '#181c20',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  bankMarquee: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#262a2f',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  bankChipText: {
    fontSize: 12,
    color: '#e0e3e8',
    fontWeight: '500',
  },
  guarantees: {
    gap: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 16,
  },
  guaranteeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  guaranteeIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(78, 222, 163, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guaranteeText: {
    flex: 1,
  },
  guaranteeTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#e0e3e8',
    marginBottom: 2,
  },
  guaranteeSub: {
    fontSize: 12,
    color: '#86948a',
    lineHeight: 16,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 180, 171, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 171, 0.25)',
    marginTop: 16,
  },
  errorText: {
    fontSize: 13,
    color: '#ffb4ab',
    fontWeight: '500',
  },
  bottomSection: {
    gap: 14,
    alignItems: 'center',
    width: '100%',
  },
  pulseWrapper: {
    width: '100%',
  },
  connectBtn: {
    backgroundColor: '#4edea3',
    height: 54,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  connectBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#003824',
  },
  btnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  skipBtn: {
    paddingVertical: 6,
  },
  skipBtnText: {
    fontSize: 14,
    color: '#86948a',
    fontWeight: '500',
  },
});
