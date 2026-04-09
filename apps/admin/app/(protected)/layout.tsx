import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { getAdminSession } from '../../src/auth';

const navItems = [
  { href: '/moderation', label: 'Moderation queue' },
  { href: '/reports', label: 'Reports' },
  { href: '/uploads/upload-demo', label: 'Upload detail' },
  { href: '/videos/video-demo', label: 'Video detail' },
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
    <div className="shell">
      <header className="shell__header">
        <div className="shell__brand">
          <span className="shell__title">Circle Admin</span>
          <span className="shell__subtitle">Moderator: {session.email}</span>
        </div>
        <form action="/api/auth/sign-out" method="post">
          <button className="button button--ghost" type="submit">
            Sign out
          </button>
        </form>
      </header>
      <div className="shell__body">
        <nav className="shell__nav" aria-label="Admin sections">
          {navItems.map((item) => (
            <Link className="shell__navLink" href={item.href} key={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>
        <main className="shell__content">{children}</main>
      </div>
    </div>
  );
}
