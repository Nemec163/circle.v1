import { cookies } from 'next/headers';

export const ADMIN_SESSION_COOKIE = 'circle_admin_session';

export function isStubAuthEnabled(): boolean {
  return process.env.ADMIN_AUTH_MODE !== 'oauth';
}

export async function getAdminSession() {
  const cookieStore = await cookies();
  const session = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;

  return session
    ? {
        email: session,
      }
    : null;
}
