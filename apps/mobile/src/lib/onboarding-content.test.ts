import { describe, expect, it } from 'vitest';

import { onboardingSteps } from './onboarding-content';

describe('onboarding content', () => {
  it('keeps onboarding required and avoids unsupported product claims', () => {
    const copy = onboardingSteps
      .map((step) => `${step.eyebrow} ${step.title} ${step.body}`)
      .join(' ')
      .toLowerCase();

    expect(copy).toContain('sign-in');
    expect(onboardingSteps.map((step) => step.visualKind)).toEqual([
      'feed',
      'record',
      'status',
    ]);
    expect(copy).not.toContain('people you follow');
    expect(copy).not.toContain('followers');
    expect(copy).not.toContain('styles it into an animated moment');
    expect(copy).not.toMatch(/\bai\b/);
  });
});
