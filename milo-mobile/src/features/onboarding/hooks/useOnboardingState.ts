import { useState, useCallback } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { signUp, logIn } from '@/services/auth-api';
import { useAuth } from '@/context/auth';
import type { OnboardingStep, AnimationDirection, OnboardingFormData } from '../types';

export function useOnboardingState() {
  const { signIn } = useAuth();

  const [step, setStep] = useState<OnboardingStep>('identity');
  const [direction, setDirection] = useState<AnimationDirection>('forward');
  const [isLoginMode, setIsLoginMode] = useState(false);

  const [formData, setFormData] = useState<OnboardingFormData>({
    name: '',
    email: '',
    password: '',
  });

  const [cachedToken, setCachedToken] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [institutionName, setInstitutionName] = useState<string>('Linked Bank');
  const [accountsCount, setAccountsCount] = useState<number>(0);

  const updateName = useCallback((name: string) => {
    setFormData((prev) => ({ ...prev, name }));
  }, []);

  const updateEmail = useCallback((email: string) => {
    setFormData((prev) => ({ ...prev, email }));
  }, []);

  const updatePassword = useCallback((password: string) => {
    setFormData((prev) => ({ ...prev, password }));
  }, []);

  const toggleLoginMode = useCallback(() => {
    setErrorMessage(null);
    setIsLoginMode((prev) => !prev);
  }, []);

  const goBack = useCallback(() => {
    setErrorMessage(null);
    // Only allow going back from password to identity before account creation
    if (step === 'password' && !isSubmitting) {
      setDirection('backward');
      setStep('identity');
    }
  }, [isSubmitting, step]);

  const advanceToPassword = useCallback(() => {
    setErrorMessage(null);
    setDirection('forward');
    setStep('password');
  }, []);

  // Submit credentials: create account, sign in silently, cache token for Plaid
  const submitCredentials = useCallback(async () => {
    setIsSubmitting(true);
    setErrorMessage(null);

    const { name, email, password } = formData;

    try {
      // 1. Sign up user
      await signUp(email.trim(), name.trim(), password);

      // 2. Log in to obtain JWT access token
      const loginRes = await logIn(email.trim(), password);
      const token = loginRes.access_token;
      setCachedToken(token);

      // 3. Persist token to SecureStore so subsequent Plaid API calls pick it up
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('jwt', token);
        }
      } else {
        await SecureStore.setItemAsync('jwt', token);
      }

      // 4. Advance to Bank Link stage
      setDirection('forward');
      setStep('bank_link');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create your account.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  }, [formData]);

  // When Bank is connected successfully via Plaid
  const handleBankLinked = useCallback((institution: string, count: number) => {
    setInstitutionName(institution);
    setAccountsCount(count);
    setDirection('forward');
    setStep('budget');
  }, []);

  // When user chooses to skip Plaid bank linking
  const handleSkipBank = useCallback(() => {
    setInstitutionName('Milo Cash');
    setAccountsCount(0);
    setDirection('forward');
    setStep('budget');
  }, []);

  // When user sets or skips the overall monthly budget
  const handleBudgetSet = useCallback(() => {
    setDirection('forward');
    setStep('celebration');
  }, []);

  const handleSkipBudget = useCallback(() => {
    setDirection('forward');
    setStep('celebration');
  }, []);

  // Finalize onboarding: tell AuthContext we are fully logged in
  const finalizeOnboarding = useCallback(async () => {
    if (cachedToken) {
      await signIn(cachedToken);
    }
  }, [cachedToken, signIn]);

  return {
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
  };
}
