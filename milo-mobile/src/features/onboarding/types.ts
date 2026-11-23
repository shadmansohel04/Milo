export type OnboardingStep = 'identity' | 'password' | 'bank_link' | 'budget' | 'celebration';

export type AnimationDirection = 'forward' | 'backward';

export type OnboardingFormData = {
  name: string;
  email: string;
  password: string;
};

export type BankSyncSummary = {
  institutionName: string;
  accountsImported: number;
};
