'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type AdminNavItem = {
  href: string;
  label: string;
  meta: string;
};

export function AdminNav({ items }: { items: AdminNavItem[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Admin sections"
      className="shell__nav"
      data-testid="admin.nav"
    >
      {items.map((item) => {
        const active = isActivePath(pathname, item.href);

        return (
          <Link
            aria-current={active ? 'page' : undefined}
            className={`shell__navLink${active ? ' shell__navLink--active' : ''}`}
            data-testid={`admin.nav.${item.href.slice(1)}`}
            href={item.href}
            key={item.href}
          >
            <span className="shell__navMark" aria-hidden="true" />
            <span>
              <span className="shell__navLabel">{item.label}</span>
              <span className="shell__navMeta">{item.meta}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function isActivePath(pathname: string, href: string) {
  if (pathname === href || pathname.startsWith(`${href}/`)) {
    return true;
  }

  return href === '/moderation' && pathname.startsWith('/uploads/');
}
