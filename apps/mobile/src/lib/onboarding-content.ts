export type OnboardingStep = {
  accent: 'default' | 'recording';
  body: string;
  cta: string;
  eyebrow: string;
  title: string;
  visualKind: 'feed' | 'record' | 'status';
};

export const onboardingSteps: OnboardingStep[] = [
  {
    eyebrow: 'Welcome to circle',
    title: 'Start with your identity.',
    body: 'Circle now opens with a short setup and sign-in. Your feed, uploads, notifications, and recovery all stay attached to one profile.',
    cta: 'Continue',
    accent: 'default',
    visualKind: 'feed',
  },
  {
    eyebrow: 'Record in three taps',
    title: 'Tap. Record. Send.',
    body: 'Camera and mic permissions are requested only when you choose to record. Publishing routes into upload recovery instead of leaving you guessing.',
    cta: 'Continue',
    accent: 'recording',
    visualKind: 'record',
  },
  {
    eyebrow: 'Stay informed',
    title: 'Know what happened.',
    body: 'Uploads can be under review, published, or rejected. Notifications and upload status keep those states explicit for the creator.',
    cta: 'Continue to sign in',
    accent: 'default',
    visualKind: 'status',
  },
];
