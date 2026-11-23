import React, { useEffect } from 'react';
import {
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  View,
  BackHandler,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  FadeIn,
  FadeOut,
} from 'react-native-reanimated';

import AmbientGlow from './components/AmbientGlow';
import OnboardingProgressBar from './components/OnboardingProgressBar';
import AnimatedStepWrapper from './components/AnimatedStepWrapper';
import StepIdentity from './components/StepIdentity';
import StepPassword from './components/StepPassword';
import StepBankLink from './components/StepBankLink';
import StepMonthlyBudget from './components/StepMonthlyBudget';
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
    handleBudgetSet,
    handleSkipBudget,
    finalizeOnboarding,
  } = useOnboardingState();

  // Handle hardware / gesture back button
  useEffect(() => {
    const onBackPress = () => {
      // If in login mode, pressing back returns to onboarding
      if (isLoginMode) {
        toggleLoginMode();
        return true;
      }
      // Allow going back from password to identity before account creation
      if (step === 'password' && !isSubmitting) {
        goBack();
        return true;
      }
      // Once account is created (bank_link, budget, or celebration), prevent going back to account creation
      if (step === 'bank_link' || step === 'budget' || step === 'celebration') {
        return true;
      }
      return false;
    };

    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [goBack, isLoginMode, isSubmitting, step, toggleLoginMode]);

  const handleDismissKeyboard = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && typeof activeEl.blur === 'function') {
        activeEl.blur();
      }
    }
  };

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
          <TouchableWithoutFeedback onPress={handleDismissKeyboard} accessible={false}>
            <View style={styles.innerContainer}>
              {/* Top Progress & Mode Header */}
              <OnboardingProgressBar
                currentStep={step}
                isLoginMode={isLoginMode}
                canGoBack={step === 'password' && !isSubmitting}
                onGoBack={goBack}
              />

              {/* Stage Content: Simple & clean cross-fade between Onboarding and Login */}
              <View style={styles.stageContainer}>
                {isLoginMode ? (
                  <Animated.View
                    key="login-stage"
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    style={styles.cardSurface}
                  >
                    <LoginFlipCard
                      initialEmail={formData.email}
                      onSwitchToSignup={toggleLoginMode}
                    />
                  </Animated.View>
                ) : (
                  <Animated.View
                    key="onboarding-stage"
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    style={styles.cardSurface}
                  >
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

                      {step === 'budget' && (
                        <StepMonthlyBudget
                          onSuccess={handleBudgetSet}
                          onSkip={handleSkipBudget}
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
                )}
              </View>
            </View>
          </TouchableWithoutFeedback>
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
  innerContainer: {
    flex: 1,
  },
  stageContainer: {
    flex: 1,
    marginTop: 8,
  },
  cardSurface: {
    flex: 1,
  },
});
