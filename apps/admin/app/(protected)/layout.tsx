import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { getAdminSession } from '../../src/auth';
import { AdminNav, type AdminNavItem } from '../../src/components/admin-nav';

const navItems: AdminNavItem[] = [
  { href: '/moderation', label: 'Moderation', meta: 'queue and launch gate' },
  { href: '/reports', label: 'Reports', meta: 'user flags' },
  { href: '/runtime-config', label: 'Runtime', meta: 'feature controls' },
];

export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  return (
    <div className="shell" data-testid="admin.shell">
      <header className="shell__header">
        <div className="shell__brand" data-testid="admin.shell.brand">
          <Link className="shell__wordmark" href="/moderation">
            circle
          </Link>
          <span className="shell__title">admin</span>
          <span className="shell__subtitle">{session.email}</span>
        </div>
        <form action="/api/auth/sign-out" method="post">
          <button
            className="button button--ghost"
            data-testid="admin.sign-out"
            type="submit"
          >
            Sign out
          </button>
        </form>
      </header>
      <div className="shell__body">
        <AdminNav items={navItems} />
        <main className="shell__content">{children}</main>
      </div>
    </div>
  );
}
