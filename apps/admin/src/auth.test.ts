import { describe, expect, it, vi } from 'vitest';

import {
  buildAdminRedirectUrl,
  createAdminSessionCookieValue,
  getAdminPublicBaseUrl,
  hasSafeAdminSessionSecret,
  isStubAuthEnabled,
  normalizeAdminEmail,
  readAdminSessionCookie,
  sanitizeAdminRedirectPath,
  shouldUseSecureAdminCookie,
} from './auth';

describe('admin auth helpers', () => {
  it('signs and verifies admin session cookies', async () => {
    vi.stubEnv(
      'ADMIN_SESSION_SECRET',
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    );
    vi.stubEnv('ADMIN_AUTH_MODE', 'stub');
    vi.stubEnv('ADMIN_PUBLIC_BASE_URL', 'http://localhost:3000');

    expect(hasSafeAdminSessionSecret()).toBe(true);

    const cookie = await createAdminSessionCookieValue('Moderator@Circle.test');
    const session = await readAdminSessionCookie(cookie);

    expect(session).toEqual({
      email: 'moderator@circle.test',
    });

    vi.unstubAllEnvs();
  });

  it('rejects tampered cookies and unsafe redirect targets', async () => {
    vi.stubEnv(
      'ADMIN_SESSION_SECRET',
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    );
    vi.stubEnv('ADMIN_AUTH_MODE', 'stub');
    vi.stubEnv('ADMIN_PUBLIC_BASE_URL', 'http://localhost:3000');

    const cookie = await createAdminSessionCookieValue('moderator@circle.test');
    const [payload, signature] = cookie.split('.');
    const tamperedCookie = `${payload}.${signature.slice(0, -1)}${
      signature.endsWith('a') ? 'b' : 'a'
    }`;

    expect(await readAdminSessionCookie(tamperedCookie)).toBeNull();
    expect(sanitizeAdminRedirectPath('https://evil.example/phish')).toBe(
      '/moderation',
    );
    expect(sanitizeAdminRedirectPath('//evil.example/phish')).toBe(
      '/moderation',
    );
    expect(sanitizeAdminRedirectPath('/moderation?tab=review')).toBe(
      '/moderation?tab=review',
    );

    vi.unstubAllEnvs();
  });

  it('keeps stub auth local-development only unless explicitly allowed', async () => {
    vi.stubEnv('ADMIN_AUTH_MODE', 'stub');
    vi.stubEnv(
      'ADMIN_SESSION_SECRET',
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    );
    vi.stubEnv('ADMIN_PUBLIC_BASE_URL', '');

    expect(isStubAuthEnabled()).toBe(false);

    vi.stubEnv('ADMIN_PUBLIC_BASE_URL', 'https://admin.circle.test');

    expect(isStubAuthEnabled()).toBe(false);
    await expect(
      createAdminSessionCookieValue('moderator@circle.test'),
    ).rejects.toThrow(/local development/);

    vi.stubEnv('ADMIN_ALLOW_PUBLIC_STUB_AUTH', 'true');
    expect(isStubAuthEnabled()).toBe(true);

    vi.stubEnv('NODE_ENV', 'production');
    expect(isStubAuthEnabled()).toBe(true);
    vi.stubEnv('NODE_ENV', 'test');

    vi.stubEnv('ADMIN_ALLOW_PUBLIC_STUB_AUTH', 'false');
    vi.stubEnv('ADMIN_PUBLIC_BASE_URL', 'http://localhost:3000');
    expect(isStubAuthEnabled()).toBe(true);

    vi.stubEnv('NODE_ENV', 'production');
    expect(isStubAuthEnabled()).toBe(false);

    vi.unstubAllEnvs();
  });

  it('normalizes emails and sets secure cookies only on https requests', () => {
    expect(normalizeAdminEmail(' Moderator@Circle.test ')).toBe(
      'moderator@circle.test',
    );
    expect(normalizeAdminEmail('not-an-email')).toBeNull();
    expect(
      shouldUseSecureAdminCookie({
        headers: new Headers(),
        url: 'https://admin.circle.test/sign-in',
      }),
    ).toBe(true);
    expect(
      shouldUseSecureAdminCookie({
        headers: new Headers({
          'x-forwarded-proto': 'https',
        }),
        url: 'http://localhost:3000/sign-in',
      }),
    ).toBe(true);
    expect(
      shouldUseSecureAdminCookie({
        headers: new Headers(),
        url: 'http://localhost:3000/sign-in',
      }),
    ).toBe(false);
  });

  it('prefers the configured public admin origin for redirects', () => {
    vi.stubEnv('ADMIN_PUBLIC_BASE_URL', 'https://circle.nemec.app');

    expect(
      getAdminPublicBaseUrl({
        headers: new Headers({
          'x-forwarded-host': '0.0.0.0:3000',
          'x-forwarded-proto': 'http',
        }),
        url: 'http://0.0.0.0:3000/sign-in',
      }),
    ).toBe('https://circle.nemec.app');
    expect(
      buildAdminRedirectUrl(
        {
          headers: new Headers(),
          url: 'http://0.0.0.0:3000/sign-in',
        },
        '/sign-in',
      ).toString(),
    ).toBe('https://circle.nemec.app/sign-in');

    vi.unstubAllEnvs();
  });

  it('falls back to forwarded proxy headers when no public base url is configured', () => {
    expect(
      getAdminPublicBaseUrl({
        headers: new Headers({
          'x-forwarded-host': 'circle.nemec.app',
          'x-forwarded-proto': 'https',
        }),
        url: 'http://0.0.0.0:3000/sign-in',
      }),
    ).toBe('https://circle.nemec.app');
  });
});
