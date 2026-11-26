import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import MiloGlyph from '@/components/shared/MiloGlyph';
import { mediumHaptic, successHaptic } from '../utils/haptics';

interface Props {
  name: string;
  institutionName?: string;
  accountsCount: number;
  onComplete: () => void;
}

const PARTICLE_COUNT = 18;

const STATIC_PARTICLES = Array.from({ length: PARTICLE_COUNT }).map((_, i) => {
  const angle = (i * 137.5 * Math.PI) / 180;
  const distance = 85 + ((i * 23) % 75);
  const size = 6 + ((i * 3) % 6);
  const isAltColor = i % 3 === 0;
  return {
    id: i,
    targetX: Math.cos(angle) * distance,
    targetY: Math.sin(angle) * distance,
    size,
    isAltColor,
  };
});

export default function StepCelebration({
  name,
  institutionName,
  accountsCount,
  onComplete,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  useEffect(() => {
    void successHaptic();
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.particleCenter} pointerEvents="none">
        {STATIC_PARTICLES.map((p, index) => (
          <ParticleDot
            key={p.id}
            particle={{
              ...p,
              color: p.isAltColor ? colors.primaryFixed : colors.primary,
            }}
            index={index}
          />
        ))}
      </View>

      <View style={styles.content}>
        <Animated.View entering={FadeInDown.duration(380).springify()} style={styles.header}>
          <View style={styles.checkCircle}>
            <Ionicons name="checkmark-sharp" size={30} color={colors.onPrimary} />
          </View>
          <Text style={styles.title}>Welcome, {name || 'Member'}.</Text>
          <Text style={styles.subtitle}>Your ledger is live.</Text>
        </Animated.View>

        <Animated.View
          entering={SlideInDown.delay(160).springify().damping(14).mass(0.8)}
          style={styles.passCard}
        >
          <View style={styles.cardSheen} />

          <View style={styles.cardTop}>
            <View style={styles.miloIdentity}>
              <MiloGlyph
                size={28}
                variant="badge"
                color={colors.onPrimaryContainer}
                shellColor={colors.primaryContainer}
                mood="speaking"
              />
              <Text style={styles.cardLabel}>MILO LEDGER</Text>
            </View>
            <Text style={styles.cardBankName} numberOfLines={1}>
              {institutionName || 'Cash Mode'}
            </Text>
          </View>

          <View style={styles.cardBottom}>
            <View>
              <Text style={styles.cardHolderLabel}>MEMBER</Text>
              <Text style={styles.cardHolderName}>{(name || 'Member').toUpperCase()}</Text>
            </View>
            <View style={styles.cardBadge}>
              <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
              <Text style={styles.cardBadgeText}>ACTIVE</Text>
            </View>
          </View>
        </Animated.View>

        <Animated.View entering={FadeIn.delay(320).duration(350)} style={styles.summaryBox}>
          <View style={styles.summaryItem}>
            <Ionicons name="wallet-outline" size={18} color={colors.primary} />
            <Text style={styles.summaryText}>
              {accountsCount > 0
                ? `${accountsCount} account${accountsCount === 1 ? '' : 's'} connected`
                : 'Cash tracking ready'}
            </Text>
          </View>
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(400).duration(350)} style={styles.bottomSection}>
        <PressableScale
          onPress={() => {
            void mediumHaptic();
            onComplete();
          }}
          scale={0.97}
          style={styles.enterBtn}
          accessibilityRole="button"
        >
          <Text style={styles.enterBtnText}>Open Milo</Text>
          <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
        </PressableScale>
      </Animated.View>
    </View>
  );
}

function ParticleDot({
  particle,
  index,
}: {
  particle: { targetX: number; targetY: number; size: number; color: string };
  index: number;
}) {
  const transX = useSharedValue(0);
  const transY = useSharedValue(0);
  const opacity = useSharedValue(1);
  const scale = useSharedValue(0);

  useEffect(() => {
    const delay = index * 12;
    scale.value = withDelay(delay, withSpring(1, { damping: 10 }));
    transX.value = withDelay(
      delay,
      withSpring(particle.targetX, { damping: 14, stiffness: 90 }),
    );
    transY.value = withDelay(
      delay,
      withSpring(particle.targetY, { damping: 14, stiffness: 90 }),
    );
    opacity.value = withDelay(delay + 480, withTiming(0, { duration: 550 }));
  }, [index, opacity, particle.targetX, particle.targetY, scale, transX, transY]);

  const dotStyle = useAnimatedStyle(() => ({
    width: particle.size,
    height: particle.size,
    borderRadius: particle.size / 2,
    backgroundColor: particle.color,
    transform: [
      { translateX: transX.value },
      { translateY: transY.value },
      { scale: scale.value },
    ],
    opacity: opacity.value,
  }));

  return <Animated.View style={[particleStyle.dot, dotStyle]} />;
}

const particleStyle = StyleSheet.create({
  dot: {
    position: 'absolute',
  },
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingHorizontal: spacing.lg,
      justifyContent: 'space-between',
      paddingBottom: spacing.lg,
    },
    content: {
      paddingTop: spacing.smMd,
    },
    particleCenter: {
      position: 'absolute',
      top: 90,
      left: '50%',
      zIndex: 10,
    },
    header: {
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    checkCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 12,
      elevation: 6,
    },
    title: {
      ...typography.headlineLgMobile,
      color: colors.onSurface,
      textAlign: 'center',
      marginBottom: 4,
    },
    subtitle: {
      ...typography.bodyLg,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
    passCard: {
      height: 168,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1.5,
      borderColor: withAlpha(colors.primary, 0.36),
      padding: spacing.mdLg,
      justifyContent: 'space-between',
      overflow: 'hidden',
      marginBottom: spacing.md,
    },
    cardSheen: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 76,
      backgroundColor: withAlpha(colors.primary, 0.05),
      transform: [{ skewY: '-10deg' }],
    },
    cardTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    miloIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    cardLabel: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      letterSpacing: 1,
    },
    cardBankName: {
      ...typography.labelLg,
      color: colors.primary,
      flexShrink: 1,
    },
    cardBottom: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
    },
    cardHolderLabel: {
      ...typography.labelSm,
      fontSize: 10,
      color: colors.outline,
      letterSpacing: 0.8,
    },
    cardHolderName: {
      ...typography.labelLg,
      color: colors.onSurface,
      letterSpacing: 0.5,
      marginTop: 2,
    },
    cardBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: withAlpha(colors.primary, 0.14),
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: borderRadius.md,
    },
    cardBadgeText: {
      ...typography.labelSm,
      fontSize: 10,
      color: colors.primary,
    },
    summaryBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    summaryItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
    },
    summaryText: {
      ...typography.bodyMd,
      color: colors.onSurface,
      fontWeight: '500',
    },
    bottomSection: {
      width: '100%',
    },
    enterBtn: {
      backgroundColor: colors.primary,
      height: 52,
      borderRadius: borderRadius.full,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      width: '100%',
    },
    enterBtnText: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });
