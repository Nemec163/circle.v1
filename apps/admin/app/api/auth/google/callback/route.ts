import { createRemoteJWKSet, jwtVerify } from 'jose';
import { NextRequest, NextResponse } from 'next/server';

import {
  ADMIN_OAUTH_STATE_COOKIE,
  ADMIN_SESSION_COOKIE,
  buildAdminRedirectUrl,
  createOAuthAdminSessionCookieValue,
  getGoogleClientId,
  getGoogleOAuthTokenRequestBody,
  isAdminGoogleIdentityAllowed,
  isOAuthAuthEnabled,
  readAdminOAuthStateCookie,
  shouldUseSecureAdminCookie,
} from '../../../../../src/auth';

const googleJwks = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);

type GoogleTokenResponse = {
  error?: string;
  id_token?: string;
};

export async function GET(request: NextRequest) {
  if (!isOAuthAuthEnabled()) {
    return NextResponse.json(
      { error: 'OAuth admin auth is not configured.' },
      { status: 403 },
    );
  }

  const code = request.nextUrl.searchParams.get('code')?.trim();
  const state = request.nextUrl.searchParams.get('state')?.trim();
  const savedState = await readAdminOAuthStateCookie(
    request.cookies.get(ADMIN_OAUTH_STATE_COOKIE)?.value,
  );

  if (!code || !state || !savedState || savedState.state !== state) {
    return NextResponse.json(
      { error: 'Invalid OAuth callback state.' },
      { status: 400 },
    );
  }

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: getGoogleOAuthTokenRequestBody(request, code),
  }).catch(() => null);

  if (!tokenResponse) {
    return NextResponse.json(
      { error: 'Google OAuth token exchange is unavailable.' },
      { status: 502 },
    );
  }

  const tokenPayload = (await tokenResponse
    .json()
    .catch(() => ({}))) as GoogleTokenResponse;

  if (!tokenResponse.ok || tokenPayload.error || !tokenPayload.id_token) {
    return NextResponse.json(
      { error: 'Google OAuth token exchange failed.' },
      { status: 401 },
    );
  }

  const verifiedToken = await jwtVerify(tokenPayload.id_token, googleJwks, {
    audience: getGoogleClientId(),
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
  }).catch(() => null);

  if (!verifiedToken) {
    return NextResponse.json(
      { error: 'Google identity token verification failed.' },
      { status: 401 },
    );
  }

  const { payload } = verifiedToken;
  const email = typeof payload.email === 'string' ? payload.email : null;

  if (
    !isAdminGoogleIdentityAllowed({
      email,
      emailVerified: payload.email_verified === true,
      hostedDomain: typeof payload.hd === 'string' ? payload.hd : null,
    })
  ) {
    return NextResponse.json(
      { error: 'Google identity is not approved for Circle Admin.' },
      { status: 403 },
    );
  }

  const response = NextResponse.redirect(
    buildAdminRedirectUrl(request, savedState.nextPath),
  );

  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: await createOAuthAdminSessionCookieValue(email ?? ''),
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureAdminCookie(request),
    path: '/',
    maxAge: 60 * 60 * 8,
  });
  response.cookies.set({
    name: ADMIN_OAUTH_STATE_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureAdminCookie(request),
    path: '/',
    maxAge: 0,
  });

  return response;
}
