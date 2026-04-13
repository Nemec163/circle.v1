import { NextResponse } from 'next/server';

import {
  ADMIN_SESSION_COOKIE,
  buildAdminRedirectUrl,
  createAdminSessionCookieValue,
  isStubAuthEnabled,
  normalizeAdminEmail,
  sanitizeAdminRedirectPath,
  shouldUseSecureAdminCookie,
} from '../../../../src/auth';

export async function POST(request: Request) {
  if (!isStubAuthEnabled()) {
    return NextResponse.json(
      {
        error:
          'Stub auth is disabled or ADMIN_SESSION_SECRET is not configured safely.',
      },
      { status: 403 },
    );
  }

  const formData = await request.formData();
  const submittedEmail = String(formData.get('email') ?? '').trim();
  const email = normalizeAdminEmail(
    submittedEmail.length > 0 ? submittedEmail : 'moderator@circle.test',
  );

  if (!email) {
    return NextResponse.json(
      { error: 'A valid moderator email is required.' },
      { status: 400 },
    );
  }

  const redirectTarget = sanitizeAdminRedirectPath(
    String(formData.get('next') ?? ''),
  );
  const response = NextResponse.redirect(
    buildAdminRedirectUrl(request, redirectTarget),
  );

  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: await createAdminSessionCookieValue(email),
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureAdminCookie(request),
    path: '/',
    maxAge: 60 * 60 * 8,
  });

  return response;
}
