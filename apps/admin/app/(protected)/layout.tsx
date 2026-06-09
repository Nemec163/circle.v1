import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { getAdminSession } from '../../src/auth';

const navItems = [
  { href: '/moderation', label: 'Moderation queue' },
  { href: '/reports', label: 'Reports' },
  { href: '/runtime-config', label: 'Runtime config' },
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
          <span className="shell__title">Circle Admin</span>
          <span className="shell__subtitle">Moderator: {session.email}</span>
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
        <nav
          className="shell__nav"
          aria-label="Admin sections"
          data-testid="admin.nav"
        >
          {navItems.map((item) => (
            <Link
              className="shell__navLink"
              data-testid={`admin.nav.${item.href.slice(1)}`}
              href={item.href}
              key={item.href}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <main className="shell__content">{children}</main>
      </div>
    </div>
  );
}
