import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import {
  ADMIN_SESSION_COOKIE,
  buildAdminRedirectUrl,
  readAdminSessionCookie,
  sanitizeAdminRedirectPath,
} from './src/auth';

const PUBLIC_PATH_PREFIXES = [
  '/sign-in',
  '/api/auth',
  '/_next',
  '/favicon.ico',
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const session = await readAdminSessionCookie(sessionCookie);

  if (session) {
    return NextResponse.next();
  }

  const signInUrl = buildAdminRedirectUrl(request, '/sign-in');
  signInUrl.searchParams.set(
    'next',
    sanitizeAdminRedirectPath(`${pathname}${request.nextUrl.search}`),
  );
  return NextResponse.redirect(signInUrl);
}

export const config = {
  matcher: ['/:path*'],
};
