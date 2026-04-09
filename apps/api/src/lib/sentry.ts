import * as Sentry from '@sentry/node';

import type { AppEnv } from '../config/env.js';

let initialized = false;

export function initializeSentry(env: AppEnv) {
  if (initialized || !env.SENTRY_DSN) {
    return;
  }

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    enabled: true,
    tracesSampleRate: 0,
  });

  initialized = true;
}

export function captureServerException(
  error: unknown,
  context?: Record<string, unknown>,
) {
  if (!initialized) {
    return;
  }

  Sentry.captureException(error, {
    extra: context,
  });
}

export async function flushSentry(timeoutMs = 2_000) {
  if (!initialized) {
    return;
  }

  await Sentry.close(timeoutMs).catch(() => undefined);
  initialized = false;
}
