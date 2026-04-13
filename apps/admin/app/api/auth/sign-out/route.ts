import { NextResponse } from 'next/server';

import {
  ADMIN_SESSION_COOKIE,
  buildAdminRedirectUrl,
  shouldUseSecureAdminCookie,
} from '../../../../src/auth';

export async function POST(request: Request) {
  const response = NextResponse.redirect(
    buildAdminRedirectUrl(request, '/sign-in'),
  );

  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureAdminCookie(request),
    path: '/',
    maxAge: 0,
  });

  return response;
}
