import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withSpring,
  withTiming,
  SlideInDown,
  FadeInDown,
  FadeIn,
} from 'react-native-reanimated';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { successHaptic, mediumHaptic } from '../utils/haptics';

interface Props {
  name: string;
  institutionName?: string;
  accountsCount: number;
  onComplete: () => void;
}

const PARTICLE_COUNT = 18;

// Deterministic golden-ratio radial distribution (pure, zero render jitter)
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
    color: isAltColor ? '#6ffbbe' : '#4edea3',
  };
});

export default function StepCelebration({
  name,
  institutionName,
  accountsCount,
  onComplete,
}: Props) {
  useEffect(() => {
    void successHaptic();
  }, []);

  return (
    <View style={styles.container}>
      {/* Particle Explosion Layer */}
      <View style={styles.particleCenter} pointerEvents="none">
        {STATIC_PARTICLES.map((p, index) => (
          <ParticleDot key={p.id} particle={p} index={index} />
        ))}
      </View>

      <View style={styles.content}>
        {/* Celebration Header */}
        <Animated.View entering={FadeInDown.duration(400).springify()} style={styles.header}>
          <View style={styles.checkCircle}>
            <Ionicons name="checkmark-sharp" size={32} color="#003824" />
          </View>
          <Text style={styles.title}>{"You're all set, "}{name || 'Explorer'}!</Text>
          <Text style={styles.subtitle}>
            Your Milo vault is initialized and ready to track your cash flow.
          </Text>
        </Animated.View>

        {/* Holographic Virtual Card Swoop */}
        <Animated.View
          entering={SlideInDown.delay(180).springify().damping(12).mass(0.8)}
          style={styles.virtualCard}
        >
          {/* Card Glass Highlight */}
          <View style={styles.cardHighlight} />

          <View style={styles.cardTop}>
            <View style={styles.cardChip}>
              <MaterialCommunityIcons name="integrated-circuit-chip" size={26} color="#ffd54f" />
            </View>
            <Text style={styles.cardBankName}>
              {institutionName || 'Milo Cash Vault'}
            </Text>
          </View>

          <View style={styles.cardMiddle}>
            <Text style={styles.cardNumber}>•••• •••• •••• {accountsCount > 0 ? 'SYNC' : 'FREE'}</Text>
          </View>

          <View style={styles.cardBottom}>
            <View>
              <Text style={styles.cardHolderLabel}>CARDHOLDER</Text>
              <Text style={styles.cardHolderName}>{name.toUpperCase() || 'MEMBER'}</Text>
            </View>
            <View style={styles.cardBadge}>
              <Ionicons name="shield-checkmark" size={14} color="#4edea3" />
              <Text style={styles.cardBadgeText}>VERIFIED</Text>
            </View>
          </View>
        </Animated.View>

        {/* Summary Details */}
        <Animated.View entering={FadeIn.delay(350).duration(400)} style={styles.summaryBox}>
          <View style={styles.summaryItem}>
            <Ionicons name="wallet-outline" size={18} color="#4edea3" />
            <Text style={styles.summaryText}>
              {accountsCount > 0
                ? `${accountsCount} Account(s) Connected & Syncing`
                : 'Manual & Cash Tracking Enabled'}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Ionicons name="sparkles-outline" size={18} color="#4edea3" />
            <Text style={styles.summaryText}>Automated AI Spending Insights Ready</Text>
          </View>
        </Animated.View>
      </View>

      {/* Enter Dashboard Button */}
      <Animated.View entering={FadeInDown.delay(450).duration(400)} style={styles.bottomSection}>
        <Pressable
          onPress={() => {
            void mediumHaptic();
            onComplete();
          }}
          style={({ pressed }) => [styles.enterBtn, pressed && styles.btnPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.enterBtnText}>Enter Dashboard</Text>
          <Ionicons name="arrow-forward" size={18} color="#003824" />
        </Pressable>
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
      withSpring(particle.targetX, { damping: 14, stiffness: 90 })
    );
    transY.value = withDelay(
      delay,
      withSpring(particle.targetY, { damping: 14, stiffness: 90 })
    );
    opacity.value = withDelay(delay + 500, withTiming(0, { duration: 600 }));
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

  return <Animated.View style={[styles.particle, dotStyle]} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingBottom: 24,
  },
  content: {
    paddingTop: 12,
  },
  particleCenter: {
    position: 'absolute',
    top: 90,
    left: '50%',
    zIndex: 10,
  },
  particle: {
    position: 'absolute',
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  checkCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#4edea3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#e0e3e8',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#bbcabf',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 12,
  },
  virtualCard: {
    height: 180,
    borderRadius: 20,
    backgroundColor: '#1c2024',
    borderWidth: 1.5,
    borderColor: 'rgba(78, 222, 163, 0.4)',
    padding: 20,
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 6,
    marginBottom: 20,
  },
  cardHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 80,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    transform: [{ skewY: '-12deg' }],
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardChip: {
    width: 38,
    height: 28,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 213, 79, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBankName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#4edea3',
    letterSpacing: 0.5,
  },
  cardMiddle: {
    marginVertical: 10,
  },
  cardNumber: {
    fontSize: 16,
    letterSpacing: 3,
    color: '#86948a',
    fontWeight: '600',
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  cardHolderLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#86948a',
    letterSpacing: 0.8,
  },
  cardHolderName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#e0e3e8',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  cardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(78, 222, 163, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  cardBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4edea3',
  },
  summaryBox: {
    backgroundColor: '#181c20',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  summaryText: {
    fontSize: 13,
    color: '#e0e3e8',
    fontWeight: '500',
  },
  bottomSection: {
    width: '100%',
  },
  enterBtn: {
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
  enterBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#003824',
  },
  btnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
});
