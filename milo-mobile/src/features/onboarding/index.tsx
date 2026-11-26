import React, { useEffect, useMemo } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  StyleSheet,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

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

  useEffect(() => {
    const onBackPress = () => {
      if (isLoginMode) {
        toggleLoginMode();
        return true;
      }
      if (step === 'password' && !isSubmitting) {
        goBack();
        return true;
      }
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
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <AmbientGlow />

      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.keyboardContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <TouchableWithoutFeedback onPress={handleDismissKeyboard} accessible={false}>
            <View style={styles.innerContainer}>
              <OnboardingProgressBar
                currentStep={step}
                isLoginMode={isLoginMode}
                canGoBack={step === 'password' && !isSubmitting}
                onGoBack={goBack}
              />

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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.surface,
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
