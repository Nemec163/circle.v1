import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import type {
  LoginEmailSessionRequest,
  RegisterEmailSessionRequest,
} from '@circle/contracts';

import { mobileApiClient } from './circle-api-client';
import { getGoogleSessionClaimAvailability } from './session-claim-availability';

let googleConfigured = false;
type GoogleSigninModule =
  typeof import('@react-native-google-signin/google-signin');

export type SessionClaimProvider = 'apple' | 'google';

export class SessionClaimCancelledError extends Error {
  constructor() {
    super('Sign-in was cancelled.');
    this.name = 'SessionClaimCancelledError';
  }
}

export async function claimSessionWithProvider(provider: SessionClaimProvider) {
  switch (provider) {
    case 'apple':
      return claimSessionWithApple();
    case 'google':
      return claimSessionWithGoogle();
  }
}

export async function isAppleSessionClaimAvailable() {
  return (
    Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync())
  );
}

async function claimSessionWithApple() {
  if (!(await isAppleSessionClaimAvailable())) {
    throw new Error('Apple sign-in is only available on supported iOS builds.');
  }

  const nonce = await createNonce();
  const credential = await AppleAuthentication.signInAsync({
    nonce,
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
    ],
  }).catch((error: unknown) => {
    if (
      error instanceof Error &&
      (error.message.includes('canceled') ||
        error.message.includes('cancelled'))
    ) {
      throw new SessionClaimCancelledError();
    }

    throw error;
  });

  if (!credential.identityToken || !credential.authorizationCode) {
    throw new Error('Apple did not return a complete sign-in credential.');
  }

  return mobileApiClient.claimSession({
    provider: 'apple',
    authorizationCode: credential.authorizationCode,
    idToken: credential.identityToken,
    nonce,
    profile: {
      displayName: joinNameParts(
        credential.fullName?.givenName ?? null,
        credential.fullName?.familyName ?? null,
      ),
      email: credential.email,
    },
  });
}

async function claimSessionWithGoogle() {
  const availability = getGoogleSessionClaimAvailability(Platform.OS);

  if (!availability.available) {
    throw new Error(
      availability.reason ?? 'Google sign-in is unavailable in this build.',
    );
  }

  const { GoogleSignin } = await loadGoogleSignin();

  configureGoogleSignIn(GoogleSignin);

  if (Platform.OS === 'android') {
    await GoogleSignin.hasPlayServices({
      showPlayServicesUpdateDialog: true,
    });
  }

  const result = await GoogleSignin.signIn();

  if (result.type === 'cancelled') {
    throw new SessionClaimCancelledError();
  }

  if (!result.data.idToken) {
    throw new Error('Google did not return an ID token.');
  }

  return mobileApiClient.claimSession({
    provider: 'google',
    idToken: result.data.idToken,
    profile: {
      avatarUrl: result.data.user.photo,
      displayName: result.data.user.name,
      email: result.data.user.email,
    },
  });
}

export async function loginEmailSession(payload: LoginEmailSessionRequest) {
  return mobileApiClient.loginEmailSession(payload);
}

export async function registerEmailSession(
  payload: RegisterEmailSessionRequest,
) {
  return mobileApiClient.registerEmailSession(payload);
}

async function loadGoogleSignin(): Promise<GoogleSigninModule> {
  try {
    return await import('@react-native-google-signin/google-signin');
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? `Google sign-in is unavailable in this build: ${error.message}`
        : 'Google sign-in is unavailable in this build.',
    );
  }
}

function configureGoogleSignIn(
  GoogleSignin: GoogleSigninModule['GoogleSignin'],
) {
  if (googleConfigured) {
    return;
  }

  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const iosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim();

  if (!webClientId) {
    throw new Error('Google sign-in is not configured for this build yet.');
  }

  if (Platform.OS === 'ios' && (!iosClientId || !iosUrlScheme)) {
    throw new Error('Google iOS sign-in is not configured for this build yet.');
  }

  GoogleSignin.configure({
    iosClientId: iosClientId || undefined,
    webClientId,
  });
  googleConfigured = true;
}

async function createNonce() {
  const bytes = await Crypto.getRandomBytesAsync(16);

  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function joinNameParts(firstName: string | null, lastName: string | null) {
  const value = [firstName?.trim(), lastName?.trim()].filter(Boolean).join(' ');
  return value.length > 0 ? value : null;
}
