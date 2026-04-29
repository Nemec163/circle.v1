import type { Href } from 'expo-router';

export type MobileTabItem = {
  center?: boolean;
  href: Href;
  icon: string;
  key: 'feed' | 'search' | 'record' | 'notifications' | 'profile';
  label: string;
};

export const mobileTabItems = [
  { href: '/', icon: 'home', key: 'feed', label: 'Feed' },
  { href: '/search', icon: 'search', key: 'search', label: 'Search' },
  {
    href: '/record',
    icon: 'add',
    key: 'record',
    label: 'Record',
    center: true,
  },
  {
    href: '/notifications',
    icon: 'notifications',
    key: 'notifications',
    label: 'Notifications',
  },
  { href: '/profile', icon: 'profile', key: 'profile', label: 'Profile' },
] satisfies MobileTabItem[];

export function resolveActiveMobileTab(
  pathname: string | null | undefined,
): MobileTabItem['key'] {
  if (!pathname || pathname === '/') {
    return 'feed';
  }

  if (pathname.startsWith('/search')) {
    return 'search';
  }

  if (pathname.startsWith('/record') || pathname.startsWith('/upload/')) {
    return 'record';
  }

  if (pathname.startsWith('/notifications')) {
    return 'notifications';
  }

  if (
    pathname.startsWith('/profile') ||
    pathname.startsWith('/settings') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/uploads')
  ) {
    return 'profile';
  }

  return 'feed';
}
