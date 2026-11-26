import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { heavyHaptic, lightHaptic, mediumHaptic } from '@/utils/haptics';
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
    void mediumHaptic();
    muteScale.value = withSequence(
      withSpring(0.86, { damping: 12 }),
      withSpring(1, { damping: 14 }),
    );
    onToggleMute();
  };

  const handleInterruptPress = () => {
    void lightHaptic();
    interruptScale.value = withSequence(
      withSpring(0.86, { damping: 12 }),
      withSpring(1, { damping: 14 }),
    );
    onInterrupt();
  };

  const handleEndPress = () => {
    void heavyHaptic();
    endScale.value = withSequence(
      withSpring(0.88, { damping: 12 }),
      withSpring(1, { damping: 14 }),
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

        {isSpeaking && (
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(140)}
            style={animatedInterruptStyle}
          >
            <Pressable
              onPress={handleInterruptPress}
              hitSlop={12}
              accessibilityLabel="Interrupt Milo speaking"
              accessibilityRole="button"
              style={[styles.dockButton, styles.interruptActiveButton]}
            >
              <MaterialIcons name="stop" size={24} color="#5eead4" />
            </Pressable>
          </Animated.View>
        )}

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
    backgroundColor: 'rgba(13, 17, 21, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 42,
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 10,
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
    backgroundColor: 'rgba(94, 234, 212, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(94, 234, 212, 0.55)',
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
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
});
