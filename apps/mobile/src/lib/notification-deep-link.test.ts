import { describe, expect, it } from 'vitest';

import { resolveNotificationHref } from './notification-deep-link';

describe('resolveNotificationHref', () => {
  it('maps upload deep links into the upload detail route', () => {
    expect(
      resolveNotificationHref(
        'circle://upload/0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      ),
    ).toEqual({
      pathname: '/upload/[id]',
      params: {
        id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      },
    });
  });

  it('maps notifications deep links into the inbox route', () => {
    expect(resolveNotificationHref('circle://notifications')).toBe(
      '/notifications',
    );
  });

  it('rejects unsupported deep-link shapes', () => {
    expect(resolveNotificationHref('https://circle.test/notifications')).toBe(
      null,
    );
    expect(resolveNotificationHref('circle://video/123')).toBe(null);
  });
});
