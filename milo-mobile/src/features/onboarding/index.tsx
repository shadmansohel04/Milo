import React, { useEffect } from 'react';
import {
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  interpolate,
} from 'react-native-reanimated';

import AmbientGlow from './components/AmbientGlow';
import OnboardingProgressBar from './components/OnboardingProgressBar';
import AnimatedStepWrapper from './components/AnimatedStepWrapper';
import StepIdentity from './components/StepIdentity';
import StepPassword from './components/StepPassword';
import StepBankLink from './components/StepBankLink';
import StepCelebration from './components/StepCelebration';
import LoginFlipCard from './components/LoginFlipCard';
import { useOnboardingState } from './hooks/useOnboardingState';

export default function OnboardingScreen() {
  const {
    step,
    direction,
    isLoginMode,
    formData,
    isSubmitting,
    errorMessage,
    institutionName,
    accountsCount,
    updateName,
    updateEmail,
    updatePassword,
    toggleLoginMode,
    goBack,
    advanceToPassword,
    submitCredentials,
    handleBankLinked,
    handleSkipBank,
    finalizeOnboarding,
  } = useOnboardingState();

  // 3D Flip animation value (0 = Onboarding, 1 = Login)
  const flipProgress = useSharedValue(0);

  useEffect(() => {
    flipProgress.value = withSpring(isLoginMode ? 1 : 0, {
      damping: 16,
      stiffness: 120,
    });
  }, [flipProgress, isLoginMode]);

  // Front card (Onboarding)
  const frontAnimatedStyle = useAnimatedStyle(() => {
    const rotateValue = interpolate(flipProgress.value, [0, 1], [0, 180]);
    return {
      transform: [
        { perspective: 1200 },
        { rotateY: `${rotateValue}deg` },
      ],
      backfaceVisibility: 'hidden',
      zIndex: isLoginMode ? 0 : 1,
      pointerEvents: isLoginMode ? 'none' : 'auto',
    };
  });

  // Back card (Login)
  const backAnimatedStyle = useAnimatedStyle(() => {
    const rotateValue = interpolate(flipProgress.value, [0, 1], [180, 360]);
    return {
      transform: [
        { perspective: 1200 },
        { rotateY: `${rotateValue}deg` },
      ],
      backfaceVisibility: 'hidden',
      zIndex: isLoginMode ? 1 : 0,
      pointerEvents: isLoginMode ? 'auto' : 'none',
    };
  });

  return (
    <View style={styles.root}>
      {/* Dynamic ambient glowing background */}
      <AmbientGlow />

      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.keyboardContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          {/* Top Progress & Mode Header */}
          <OnboardingProgressBar
            currentStep={step}
            isLoginMode={isLoginMode}
            canGoBack={step !== 'identity'}
            onGoBack={goBack}
          />

          {/* Flip Container */}
          <View style={styles.stageContainer}>
            {/* Front: Onboarding Steps */}
            <Animated.View style={[styles.cardSurface, frontAnimatedStyle]}>
              <AnimatedStepWrapper stepKey={step} direction={direction}>
                {step === 'identity' && (
                  <StepIdentity
                    name={formData.name}
                    email={formData.email}
                    onUpdateName={updateName}
                    onUpdateEmail={updateEmail}
                    onContinue={advanceToPassword}
                    onSwitchToLogin={toggleLoginMode}
                  />
                )}

                {step === 'password' && (
                  <StepPassword
                    name={formData.name}
                    email={formData.email}
                    password={formData.password}
                    isSubmitting={isSubmitting}
                    externalError={errorMessage}
                    onUpdatePassword={updatePassword}
                    onSubmit={submitCredentials}
                    onSwitchToLogin={toggleLoginMode}
                  />
                )}

                {step === 'bank_link' && (
                  <StepBankLink
                    onSuccess={handleBankLinked}
                    onSkip={handleSkipBank}
                  />
                )}

                {step === 'celebration' && (
                  <StepCelebration
                    name={formData.name}
                    institutionName={institutionName}
                    accountsCount={accountsCount}
                    onComplete={finalizeOnboarding}
                  />
                )}
              </AnimatedStepWrapper>
            </Animated.View>

            {/* Back: Login Form */}
            <Animated.View style={[styles.cardSurface, styles.backSurface, backAnimatedStyle]}>
              <LoginFlipCard
                initialEmail={formData.email}
                onSwitchToSignup={toggleLoginMode}
              />
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#101418',
  },
  safeArea: {
    flex: 1,
  },
  keyboardContainer: {
    flex: 1,
  },
  stageContainer: {
    flex: 1,
    position: 'relative',
    marginTop: 8,
  },
  cardSurface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  backSurface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
