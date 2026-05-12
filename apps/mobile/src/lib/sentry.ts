import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';
import type { ComponentType } from 'react';

import { resolveMobileSentryEnvironment } from './mobile-app-config';

let initialized = false;

export function initializeMobileSentry() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  if (initialized || !dsn) {
    return;
  }

  Sentry.init({
    dsn,
    environment: resolveSentryEnvironment(),
    enableNative: true,
    debug: false,
    tracesSampleRate: 0.1,
  });

  initialized = true;
}

export function withMobileSentry(component: ComponentType): ComponentType {
  if (!initialized) {
    return component;
  }

  return Sentry.wrap(component);
}

export function captureMobileException(error: unknown) {
  if (initialized) {
    Sentry.captureException(error);
  }
}

function resolveSentryEnvironment() {
  return resolveMobileSentryEnvironment(
    Constants.expoConfig?.extra?.appVariant,
  );
}
