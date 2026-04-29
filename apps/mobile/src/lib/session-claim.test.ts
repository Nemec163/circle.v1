import { describe, expect, it } from 'vitest';

import { getGoogleSessionClaimAvailability } from './session-claim-availability';

describe('session claim availability', () => {
  it('keeps Google sign-in unavailable on web', () => {
    expect(
      getGoogleSessionClaimAvailability('web', {
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-client',
      }),
    ).toEqual({
      available: false,
      reason:
        'Google sign-in is available only in iOS and Android device builds.',
    });
  });

  it('requires the iOS client id and URL scheme for Google sign-in', () => {
    expect(
      getGoogleSessionClaimAvailability('ios', {
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-client',
        EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: 'ios-client',
      }).available,
    ).toBe(false);

    expect(
      getGoogleSessionClaimAvailability('ios', {
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-client',
        EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: 'ios-client',
        EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME: 'com.googleusercontent.apps.123',
      }),
    ).toEqual({
      available: true,
      reason: null,
    });
  });

  it('requires the web client id for Android Google sign-in', () => {
    expect(getGoogleSessionClaimAvailability('android', {}).available).toBe(
      false,
    );

    expect(
      getGoogleSessionClaimAvailability('android', {
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-client',
      }),
    ).toEqual({
      available: true,
      reason: null,
    });
  });
});
