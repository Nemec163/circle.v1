import { describe, expect, it } from 'vitest';

import {
  resolveMobileApiBaseUrl,
  resolveMobileSentryEnvironment,
} from './mobile-app-config';

describe('mobile app config helpers', () => {
  it('prefers runtime env api base url over embedded expo config', () => {
    expect(
      resolveMobileApiBaseUrl({
        expoConfigApiBaseUrl: 'https://api.circle.qa/',
        envApiBaseUrl: 'https://env.example',
      }),
    ).toBe('https://env.example');
  });

  it('falls back to env api base url when expo config is unavailable', () => {
    expect(
      resolveMobileApiBaseUrl({
        expoConfigApiBaseUrl: null,
        envApiBaseUrl: 'https://env.example/',
      }),
    ).toBe('https://env.example');
  });

  it('falls back to localhost when no api base url is configured', () => {
    expect(
      resolveMobileApiBaseUrl({
        expoConfigApiBaseUrl: '',
        envApiBaseUrl: undefined,
      }),
    ).toBe('http://localhost:3001');
  });

  it('returns the normalized app variant for sentry when available', () => {
    expect(resolveMobileSentryEnvironment(' qa ')).toBe('qa');
    expect(resolveMobileSentryEnvironment(null)).toBeUndefined();
  });
});
