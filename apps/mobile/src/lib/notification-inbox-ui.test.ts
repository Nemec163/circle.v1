import { describe, expect, it } from 'vitest';

import type { Notification } from '@circle/contracts';

import {
  buildNotificationTabAccessibilityLabel,
  formatNotificationBadgeCount,
  getNotificationActionLabel,
  getNotificationInboxSummary,
  buildNotificationInboxGroups,
  formatNotificationRelativeTime,
} from './notification-inbox-ui';

function makeNotification(
  overrides: Partial<Notification> & Pick<Notification, 'id' | 'createdAt'>,
): Notification {
  return {
    id: overrides.id,
    type: overrides.type ?? 'upload_update',
    title: overrides.title ?? 'Title',
    body: overrides.body ?? 'Body',
    deepLink: overrides.deepLink ?? null,
    createdAt: overrides.createdAt,
    readAt: overrides.readAt ?? null,
  };
}

describe('notification inbox ui helpers', () => {
  it('groups notifications into today, yesterday, and earlier buckets', () => {
    const now = new Date('2026-04-24T12:00:00.000Z');
    const groups = buildNotificationInboxGroups(
      [
        makeNotification({
          id: '11111111-1111-4111-8111-111111111111',
          createdAt: '2026-04-24T11:45:00.000Z',
        }),
        makeNotification({
          id: '22222222-2222-4222-8222-222222222222',
          createdAt: '2026-04-23T07:00:00.000Z',
          type: 'moderation_action',
        }),
        makeNotification({
          id: '33333333-3333-4333-8333-333333333333',
          createdAt: '2026-04-20T07:00:00.000Z',
          type: 'product_broadcast',
        }),
      ],
      now,
    );

    expect(groups.map((group) => group.label)).toEqual([
      'Today',
      'Yesterday',
      'Earlier',
    ]);
    expect(groups[0]?.items).toHaveLength(1);
    expect(groups[1]?.items[0]?.typeLabel).toBe('Moderation update');
    expect(groups[2]?.items[0]?.typeLabel).toBe('Circle update');
  });

  it('formats recent notification times with short labels', () => {
    const now = new Date('2026-04-24T12:00:00.000Z');

    expect(
      formatNotificationRelativeTime('2026-04-24T11:59:40.000Z', now),
    ).toBe('now');
    expect(
      formatNotificationRelativeTime('2026-04-24T11:15:00.000Z', now),
    ).toBe('45m');
    expect(
      formatNotificationRelativeTime('2026-04-24T09:00:00.000Z', now),
    ).toBe('3h');
    expect(
      formatNotificationRelativeTime('2026-04-23T09:00:00.000Z', now),
    ).toBe('Yesterday');
    expect(
      formatNotificationRelativeTime('2026-04-20T09:00:00.000Z', now),
    ).toBe('Apr 20');
  });

  it('summarizes unread counts and action labels for the inbox shell', () => {
    const notifications = [
      makeNotification({
        id: '11111111-1111-4111-8111-111111111111',
        createdAt: '2026-04-24T11:45:00.000Z',
      }),
      makeNotification({
        id: '22222222-2222-4222-8222-222222222222',
        createdAt: '2026-04-23T07:00:00.000Z',
        readAt: '2026-04-23T08:00:00.000Z',
        deepLink: '/upload/1',
      }),
    ];

    expect(getNotificationInboxSummary(notifications)).toEqual({
      totalCount: 2,
      unreadCount: 1,
    });
    expect(getNotificationActionLabel(notifications[0]!)).toBe(
      'No linked destination',
    );
    expect(getNotificationActionLabel(notifications[1]!)).toBe('Open update');
  });

  it('formats compact notification badges without hiding the exact accessibility count', () => {
    expect(formatNotificationBadgeCount(null)).toBeNull();
    expect(formatNotificationBadgeCount(0)).toBeNull();
    expect(formatNotificationBadgeCount(1)).toBe('1');
    expect(formatNotificationBadgeCount(9)).toBe('9');
    expect(formatNotificationBadgeCount(10)).toBe('9+');

    expect(buildNotificationTabAccessibilityLabel('Notifications', null)).toBe(
      'Notifications',
    );
    expect(buildNotificationTabAccessibilityLabel('Notifications', 3)).toBe(
      'Notifications, 3 unread',
    );
    expect(buildNotificationTabAccessibilityLabel('Notifications', 10)).toBe(
      'Notifications, 10 unread',
    );
  });
});
