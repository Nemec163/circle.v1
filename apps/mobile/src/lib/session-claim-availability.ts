export type NativeClaimPlatform =
  | 'android'
  | 'ios'
  | 'web'
  | 'macos'
  | 'windows';
type GoogleClaimEnv = Partial<Record<string, string | undefined>>;

export function getGoogleSessionClaimAvailability(
  platform: NativeClaimPlatform,
  env: GoogleClaimEnv = process.env,
) {
  const webClientId = env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const iosClientId = env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const iosUrlScheme = env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim();

  if (platform === 'web') {
    return {
      available: false,
      reason:
        'Google sign-in is available only in iOS and Android device builds.',
    };
  }

  if (platform !== 'ios' && platform !== 'android') {
    return {
      available: false,
      reason: 'Google sign-in is unavailable on this platform.',
    };
  }

  if (!webClientId) {
    return {
      available: false,
      reason: 'Google sign-in is not configured for this build yet.',
    };
  }

  if (platform === 'ios' && (!iosClientId || !iosUrlScheme)) {
    return {
      available: false,
      reason: 'Google iOS sign-in is not configured for this build yet.',
    };
  }

  return {
    available: true,
    reason: null,
  };
}
