import { NextResponse } from 'next/server';

import { ADMIN_SESSION_COOKIE, isStubAuthEnabled } from '../../../../src/auth';

export async function POST(request: Request) {
  if (!isStubAuthEnabled()) {
    return NextResponse.json(
      { error: 'Stub auth is disabled.' },
      { status: 403 },
    );
  }

  const formData = await request.formData();
  const email = String(formData.get('email') ?? 'moderator@circle.test').trim();
  const redirectTarget = String(formData.get('next') ?? '/moderation');
  const response = NextResponse.redirect(new URL(redirectTarget, request.url));

  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: email,
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    path: '/',
    maxAge: 60 * 60 * 8,
  });

  return response;
}
