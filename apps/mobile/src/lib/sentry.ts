import * as Sentry from '@sentry/react-native';

let initialized = false;

export function initializeMobileSentry() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  if (initialized || !dsn) {
    return;
  }

  Sentry.init({
    dsn,
    enableNative: true,
    debug: false,
    tracesSampleRate: 0,
  });

  initialized = true;
}

export const withMobileSentry = Sentry.wrap;
