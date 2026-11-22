import React from 'react';
import { StyleSheet, View, Pressable } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import type { VoiceState } from '@/services/voice-api';

interface VoiceControlDockProps {
  voiceState: VoiceState;
  isMuted: boolean;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onEndCall: () => void;
}

export default function VoiceControlDock({
  voiceState,
  isMuted,
  onToggleMute,
  onInterrupt,
  onEndCall,
}: VoiceControlDockProps) {
  const muteScale = useSharedValue(1);
  const interruptScale = useSharedValue(1);
  const endScale = useSharedValue(1);

  const handleMutePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    muteScale.value = withSequence(
      withSpring(0.85, { damping: 10 }),
      withSpring(1, { damping: 12 }),
    );
    onToggleMute();
  };

  const handleInterruptPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    interruptScale.value = withSequence(
      withSpring(0.85, { damping: 10 }),
      withSpring(1, { damping: 12 }),
    );
    onInterrupt();
  };

  const handleEndPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    endScale.value = withSequence(
      withSpring(0.88, { damping: 10 }),
      withSpring(1, { damping: 12 }),
    );
    onEndCall();
  };

  const animatedMuteStyle = useAnimatedStyle(() => ({
    transform: [{ scale: muteScale.value }],
  }));
  const animatedInterruptStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interruptScale.value }],
  }));
  const animatedEndStyle = useAnimatedStyle(() => ({
    transform: [{ scale: endScale.value }],
  }));

  const isSpeaking = voiceState === 'speaking';

  return (
    <View style={styles.dockContainer}>
      <Animated.View layout={LinearTransition.duration(200)} style={styles.floatingDock}>
        {/* 1. Mic Mute / Unmute Button */}
        <Animated.View style={animatedMuteStyle}>
          <Pressable
            onPress={handleMutePress}
            hitSlop={12}
            accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            accessibilityRole="button"
            style={[styles.dockButton, isMuted && styles.mutedButtonActive]}
          >
            <MaterialIcons
              name={isMuted ? 'mic-off' : 'mic'}
              size={24}
              color={isMuted ? '#f87171' : '#ffffff'}
            />
          </Pressable>
        </Animated.View>

        {/* 2. Contextual Interrupt Button (Only appears when Milo is actively speaking) */}
        {isSpeaking && (
          <Animated.View
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
            style={animatedInterruptStyle}
          >
            <Pressable
              onPress={handleInterruptPress}
              hitSlop={12}
              accessibilityLabel="Interrupt Milo speaking"
              accessibilityRole="button"
              style={[styles.dockButton, styles.interruptActiveButton]}
            >
              <MaterialIcons name="stop" size={24} color="#38bdf8" />
            </Pressable>
          </Animated.View>
        )}

        {/* 3. End Session / Hangup Button */}
        <Animated.View style={animatedEndStyle}>
          <Pressable
            onPress={handleEndPress}
            hitSlop={12}
            accessibilityLabel="End voice session"
            accessibilityRole="button"
            style={styles.endCallButton}
          >
            <MaterialIcons name="call-end" size={26} color="#ffffff" />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockContainer: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 22, 28, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 42,
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 12,
  },
  dockButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedButtonActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.5)',
  },
  interruptActiveButton: {
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.6)',
  },
  endCallButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 8,
  },
});
