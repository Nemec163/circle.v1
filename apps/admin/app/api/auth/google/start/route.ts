import { randomBytes } from 'node:crypto';

import { NextResponse } from 'next/server';

import {
  ADMIN_OAUTH_STATE_COOKIE,
  buildGoogleAdminOAuthUrl,
  createAdminOAuthStateCookieValue,
  isOAuthAuthEnabled,
  sanitizeAdminRedirectPath,
  shouldUseSecureAdminCookie,
} from '../../../../../src/auth';

export async function GET(request: Request) {
  if (!isOAuthAuthEnabled()) {
    return NextResponse.json(
      {
        error:
          'OAuth admin auth requires ADMIN_AUTH_MODE=oauth, safe session secret, Google credentials, and an email/domain allowlist.',
      },
      { status: 403 },
    );
  }

  const requestUrl = new URL(request.url);
  const nextPath = sanitizeAdminRedirectPath(
    requestUrl.searchParams.get('next'),
  );
  const state = randomBytes(32).toString('base64url');
  const response = NextResponse.redirect(
    buildGoogleAdminOAuthUrl(request, state),
  );

  response.cookies.set({
    name: ADMIN_OAUTH_STATE_COOKIE,
    value: await createAdminOAuthStateCookieValue({ nextPath, state }),
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureAdminCookie(request),
    path: '/',
    maxAge: 10 * 60,
  });

  return response;
}
