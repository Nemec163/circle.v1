import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';

import {
  createInMemoryNotificationService,
  createPostgresNotificationService,
  insertNotificationRecord,
} from './notification-service.js';

describe('notification service', () => {
  it('uses conflict-safe inserts for deduped notifications', async () => {
    const executor = {
      query: vi.fn().mockResolvedValue({
        rows: [{ id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f' }],
      }),
    } as unknown as Pick<Pool, 'query'>;

    await expect(
      insertNotificationRecord(
        executor,
        {
          sessionId: 'session-1',
          type: 'upload_update',
          title: 'Your circle is under review',
          body: 'Your upload finished processing and is waiting for moderation.',
          deepLink: 'circle://upload/upload-1',
          dedupeKey: 'upload-ready:upload-1:under-review',
        },
        () => new Date('2026-04-09T00:00:00.000Z'),
      ),
    ).resolves.toBe('0ad0f991-16d5-4c1d-ae68-42d73db1b41f');

    expect(executor.query).toHaveBeenCalledWith(
      expect.stringContaining('on conflict (device_session_id, dedupe_key)'),
      expect.arrayContaining(['upload-ready:upload-1:under-review']),
    );
  });

  it('normalizes legacy persisted kinds into current inbox payloads', async () => {
    const executor = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            kind: 'asset_ready',
            title: 'Your circle is under review',
            body: 'Your upload finished processing and is waiting for moderation.',
            deep_link: 'circle://upload/upload-1',
            created_at: '2026-04-09T00:00:00.000Z',
            read_at: null,
          },
        ],
      }),
    } as unknown as Pick<Pool, 'query'>;
    const service = createPostgresNotificationService(executor);

    await expect(service.listForSession('session-1')).resolves.toMatchObject({
      unreadCount: 1,
      items: [
        {
          type: 'upload_update',
          title: 'Your circle is under review',
        },
      ],
    });
  });

  it('bounds notification queries to the requested page size', async () => {
    const executor = {
      query: vi.fn().mockResolvedValue({
        rows: [],
      }),
    } as unknown as Pick<Pool, 'query'>;
    const service = createPostgresNotificationService(executor);

    await expect(service.listForSession('session-1', 25)).resolves.toEqual({
      items: [],
      unreadCount: 0,
    });

    expect(executor.query).toHaveBeenCalledWith(
      expect.stringContaining('limit $2'),
      ['session-1', 25],
    );
  });

  it('dispatches push notifications only for newly created inbox entries', async () => {
    const pushDispatcher = {
      sendNotification: vi.fn().mockResolvedValue(undefined),
    };
    const pushTokens = {
      listForSession: vi.fn().mockResolvedValue([
        {
          expoPushToken: 'ExponentPushToken[test-device]',
          platform: 'ios',
        },
      ]),
    };
    const service = createInMemoryNotificationService({
      pushDispatcher,
      pushTokens,
    });

    await service.createForSession({
      sessionId: 'session-1',
      type: 'upload_update',
      title: 'Your circle is under review',
      body: 'Your upload finished processing and is waiting for moderation.',
      deepLink: 'circle://upload/upload-1',
      dedupeKey: 'upload-ready:upload-1:under-review',
    });
    await service.createForSession({
      sessionId: 'session-1',
      type: 'upload_update',
      title: 'Your circle is under review',
      body: 'Your upload finished processing and is waiting for moderation.',
      deepLink: 'circle://upload/upload-1',
      dedupeKey: 'upload-ready:upload-1:under-review',
    });

    expect(pushTokens.listForSession).toHaveBeenCalledTimes(1);
    expect(pushDispatcher.sendNotification).toHaveBeenCalledWith({
      body: 'Your upload finished processing and is waiting for moderation.',
      deepLink: 'circle://upload/upload-1',
      notificationId: expect.any(String),
      targets: [
        {
          expoPushToken: 'ExponentPushToken[test-device]',
          platform: 'ios',
        },
      ],
      title: 'Your circle is under review',
      type: 'upload_update',
    });
  });

  it('limits in-memory notification lists to the newest page', async () => {
    const service = createInMemoryNotificationService();

    for (let index = 0; index < 60; index += 1) {
      await service.createForSession({
        sessionId: 'session-1',
        type: 'product_broadcast',
        title: `Broadcast ${index}`,
        body: 'System update',
        deepLink: 'circle://notifications',
        dedupeKey: `broadcast-${index}`,
      });
    }

    await expect(service.listForSession('session-1')).resolves.toMatchObject({
      unreadCount: 50,
    });
    await expect(
      service.listForSession('session-1', 10),
    ).resolves.toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ title: 'Broadcast 59' }),
      ]),
      unreadCount: 10,
    });
  });
});
