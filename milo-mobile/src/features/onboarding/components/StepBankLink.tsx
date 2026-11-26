import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { LinkExit } from 'react-native-plaid-link-sdk';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import { createLinkToken, exchangePublicToken } from '@/services/plaid-api';
import {
  lightHaptic,
  mediumHaptic,
  selectionHaptic,
  successHaptic,
} from '../utils/haptics';

interface Props {
  onSuccess: (institutionName: string, accountsCount: number) => void;
  onSkip: () => void;
}

const SUPPORTED_BANKS = ['Chase', 'Bank of America', 'Wells Fargo', 'Citi', 'Capital One'];

export default function StepBankLink({ onSuccess, onSkip }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Calm luminous aura behind CTA rather than scaling button text
  const haloOpacity = useSharedValue(0.25);

  useEffect(() => {
    haloOpacity.value = withRepeat(
      withSequence(
        withTiming(0.65, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.22, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [haloOpacity]);

  const haloAnimatedStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
  }));

  const handlePlaidSuccess = async (
    publicToken: string,
    metadata?: { institution?: { name?: string } },
  ) => {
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
      const message =
        err instanceof Error ? err.message : 'Could not link your bank. Please try again.';
      setErrorMsg(message);
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePlaidExit = (exit: LinkExit) => {
    setIsConnecting(false);
    if (exit.error) {
      setErrorMsg(
        exit.error.displayMessage ||
          exit.error.errorMessage ||
          'Bank linking was cancelled.',
      );
    }
  };

  const handleConnectBank = async () => {
    try {
      setIsConnecting(true);
      setErrorMsg(null);
      void lightHaptic();

      const { link_token } = await createLinkToken();

      let plaidModule;
      try {
        plaidModule = await import('react-native-plaid-link-sdk');
      } catch {
        throw new Error(
          'Plaid Link requires a native development build (`npx expo run:android` or `npx expo run:ios`).',
        );
      }

      if (!plaidModule.createPlaidLinkSession) {
        throw new Error('Plaid Link SDK requires a development build.');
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
      const message =
        err instanceof Error ? err.message : 'Could not initialize Plaid Link.';
      setIsConnecting(false);

      if (message.includes('native development build') || message.includes('development build')) {
        Alert.alert(
          'Native Build Required for Live Plaid',
          'Plaid Link native SDK requires a development build (`npx expo run:ios` / `android`).\n\nSimulate a sandbox connection for preview?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Simulate Sandbox Bank',
              onPress: () => {
                void successHaptic();
                onSuccess('Chase (Sandbox Demo)', 2);
              },
            },
          ],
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
        <Animated.View entering={FadeInDown.duration(350).springify()}>
          <Text style={styles.title}>Connect a bank.</Text>
          <Text style={styles.subtitle}>
            Sync transactions and balances automatically.
          </Text>
        </Animated.View>

        <Animated.View
          entering={FadeInDown.delay(90).duration(350).springify()}
          style={styles.trustCard}
        >
          <View style={styles.bankMarquee}>
            {SUPPORTED_BANKS.map((bank) => (
              <View key={bank} style={styles.bankChip}>
                <Ionicons name="business" size={12} color={colors.onSurfaceVariant} />
                <Text style={styles.bankChipText}>{bank}</Text>
              </View>
            ))}
          </View>

          <View style={styles.guarantees}>
            <View style={styles.guaranteeRow}>
              <View style={styles.guaranteeIcon}>
                <Ionicons name="lock-closed" size={15} color={colors.primary} />
              </View>
              <View style={styles.guaranteeText}>
                <Text style={styles.guaranteeTitle}>256-Bit Encryption</Text>
                <Text style={styles.guaranteeSub}>Credentials stay with Plaid, never Milo.</Text>
              </View>
            </View>

            <View style={styles.guaranteeRow}>
              <View style={styles.guaranteeIcon}>
                <Ionicons name="eye-outline" size={15} color={colors.primary} />
              </View>
              <View style={styles.guaranteeText}>
                <Text style={styles.guaranteeTitle}>Read-Only Access</Text>
                <Text style={styles.guaranteeSub}>Milo can never move or withdraw funds.</Text>
              </View>
            </View>
          </View>
        </Animated.View>

        {errorMsg && (
          <Animated.View entering={FadeInDown.duration(180)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color={colors.errorText} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </Animated.View>
        )}
      </View>

      <View style={styles.bottomSection}>
        <View style={styles.ctaWrap}>
          <Animated.View pointerEvents="none" style={[styles.ctaHalo, haloAnimatedStyle]} />
          <PressableScale
            onPress={handleConnectBank}
            disabled={isConnecting}
            scale={0.97}
            style={[styles.connectBtn, isConnecting && styles.btnDisabled]}
            accessibilityRole="button"
          >
            {isConnecting ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <>
                <MaterialCommunityIcons
                  name="shield-lock-outline"
                  size={20}
                  color={colors.onPrimary}
                />
                <Text style={styles.connectBtnText}>Connect via Plaid</Text>
              </>
            )}
          </PressableScale>
        </View>

        <PressableScale
          onPress={handleSkip}
          scale={0.97}
          style={styles.skipBtn}
          hitSlop={10}
        >
          <Text style={styles.skipBtnText}>Skip for now</Text>
        </PressableScale>
      </View>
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
      marginBottom: spacing.lg,
    },
    trustCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.mdLg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    bankMarquee: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginBottom: spacing.mdLg,
    },
    bankChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: borderRadius.full,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderSubtle,
    },
    bankChipText: {
      ...typography.labelMd,
      color: colors.onSurface,
    },
    guarantees: {
      gap: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSubtle,
      paddingTop: spacing.md,
    },
    guaranteeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.smMd,
    },
    guaranteeIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: withAlpha(colors.primary, 0.12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    guaranteeText: {
      flex: 1,
    },
    guaranteeTitle: {
      ...typography.titleSm,
      fontSize: 14,
      color: colors.onSurface,
      marginBottom: 2,
    },
    guaranteeSub: {
      ...typography.bodySm,
      color: colors.outline,
    },
    errorContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.smMd,
      paddingVertical: 10,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.errorMuted,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      marginTop: spacing.md,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      flex: 1,
    },
    bottomSection: {
      gap: spacing.smMd,
      alignItems: 'center',
      width: '100%',
    },
    ctaWrap: {
      width: '100%',
      position: 'relative',
      justifyContent: 'center',
    },
    ctaHalo: {
      position: 'absolute',
      inset: -3,
      borderRadius: borderRadius.full,
      borderWidth: 2,
      borderColor: colors.primary,
    },
    connectBtn: {
      backgroundColor: colors.primary,
      height: 52,
      borderRadius: borderRadius.full,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      width: '100%',
    },
    btnDisabled: {
      opacity: 0.6,
    },
    connectBtnText: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    skipBtn: {
      minHeight: 44,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    skipBtnText: {
      ...typography.labelLg,
      color: colors.outline,
    },
  });
