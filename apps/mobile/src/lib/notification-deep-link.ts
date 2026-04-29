import type { Href } from 'expo-router';

export function resolveNotificationHref(
  deepLink: string | null | undefined,
): Href | null {
  if (!deepLink) {
    return null;
  }

  if (deepLink === '/notifications') {
    return '/notifications';
  }

  if (deepLink.startsWith('/upload/')) {
    return {
      pathname: '/upload/[id]',
      params: {
        id: deepLink.slice('/upload/'.length),
      },
    } as unknown as Href;
  }

  try {
    const url = new URL(deepLink);

    if (url.protocol !== 'circle:') {
      return null;
    }

    if (url.hostname === 'notifications') {
      return '/notifications';
    }

    if (url.hostname === 'upload' && url.pathname.length > 1) {
      return {
        pathname: '/upload/[id]',
        params: {
          id: url.pathname.slice(1),
        },
      } as unknown as Href;
    }
  } catch {
    return null;
  }

  return null;
}
