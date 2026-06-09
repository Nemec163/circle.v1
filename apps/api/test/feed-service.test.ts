import { loadApiEnv } from '@circle/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createFeedService,
  type FeedCacheAdapter,
} from '../src/services/feed-service.js';

describe('createFeedService', () => {
  const env = loadApiEnv({
    API_BASE_URL: 'http://localhost:3001',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
    REDIS_URL: 'redis://localhost:6379',
    ADMIN_SESSION_SECRET:
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
    SEED_VIDEO_ONE_POSTER_URL: 'https://example.com/seed-1.jpg',
    SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
    SEED_VIDEO_TWO_POSTER_URL: 'https://example.com/seed-2.jpg',
    SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
    SEED_VIDEO_THREE_POSTER_URL: 'https://example.com/seed-3.jpg',
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('avoids obvious repeats until inventory is exhausted', async () => {
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => createLiveInventory(3),
    });
    const sessionId = 'session-1';

    const first = (await service.getNext(sessionId)).item;
    const second = (await service.getNext(sessionId)).item;
    const third = (await service.getNext(sessionId)).item;

    expect(first?.id).toBeTruthy();
    expect(second?.id).toBeTruthy();
    expect(third?.id).toBeTruthy();
    expect(new Set([first?.id, second?.id, third?.id]).size).toBe(3);

    await service.close();
  });

  it('resurfaces inventory without immediately repeating the last served item', async () => {
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => createLiveInventory(3),
    });
    const sessionId = 'session-2';

    const first = (await service.getNext(sessionId)).item;
    const second = (await service.getNext(sessionId)).item;
    const third = (await service.getNext(sessionId)).item;
    const fourth = (await service.getNext(sessionId)).item;

    expect(fourth?.id).not.toBe(third?.id);
    expect([first?.id, second?.id]).toContain(fourth?.id);

    await service.close();
  });

  it('returns an honest empty state when inventory is empty', async () => {
    const emptyEnv = loadApiEnv({
      API_BASE_URL: 'http://localhost:3001',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      REDIS_URL: 'redis://localhost:6379',
      ADMIN_SESSION_SECRET:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    });
    const service = createFeedService(emptyEnv, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => [],
    });

    await expect(service.getNext('session-empty')).resolves.toEqual({
      item: null,
      emptyReason: 'inventory_empty',
    });

    await service.close();
  });

  it('uses a cached feed_pool:default before falling back to live inventory', async () => {
    const cache = createInMemoryCache([
      createFeedItem('a3b5fa91-5392-48d2-9c88-1cbf0d4ca001', 'cached-playback'),
    ]);
    const service = createFeedService(env, {
      cache,
      loadDatabaseInventory: async () => [],
    });

    const response = await service.getNext('session-cache');

    expect(response.item?.id).toBe('a3b5fa91-5392-48d2-9c88-1cbf0d4ca001');

    await service.close();
  });

  it('filters hidden creators for the current session without changing the shared pool', async () => {
    const creatorId = '83819690-e7c8-4c9e-89f2-c3c33016f428';
    const cache = createInMemoryCache([
      createFeedItem('a3b5fa91-5392-48d2-9c88-1cbf0d4ca001', 'playback-1', {
        creatorId,
      }),
      createFeedItem('a3b5fa91-5392-48d2-9c88-1cbf0d4ca002', 'playback-2', {
        creatorId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      }),
    ]);
    const service = createFeedService(env, {
      cache,
      loadDatabaseInventory: async () => [],
    });

    await service.hideCreator('viewer-1', creatorId);

    const viewerOneFeed = await service.getList('viewer-1');
    const viewerTwoFeed = await service.getList('viewer-2');

    expect(viewerOneFeed).toMatchObject({
      items: [
        {
          id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca002',
        },
      ],
      emptyReason: null,
    });
    expect(viewerTwoFeed.emptyReason).toBeNull();
    expect(viewerTwoFeed.items.map((item) => item.id).sort()).toEqual([
      'a3b5fa91-5392-48d2-9c88-1cbf0d4ca001',
      'a3b5fa91-5392-48d2-9c88-1cbf0d4ca002',
    ]);
    expect(await cache.getPool()).toHaveLength(2);

    await service.close();
  });

  it('falls back to database inventory when the cache is empty', async () => {
    const cache = createInMemoryCache([]);
    const service = createFeedService(env, {
      cache,
      loadDatabaseInventory: async () => [
        createFeedItem('2fda8537-cbac-4a6f-a71d-6386534d5d11', 'db-playback'),
      ],
    });

    const response = await service.getNext('session-db');

    expect(response.item?.id).toBe('2fda8537-cbac-4a6f-a71d-6386534d5d11');
    expect(await cache.getPool()).toHaveLength(1);

    await service.close();
  });

  it('returns only the configured first batch from live inventory', async () => {
    const cache = createInMemoryCache([]);
    const service = createFeedService(env, {
      cache,
      loadDatabaseInventory: async () => createLiveInventory(4),
    });

    const response = await service.getList('session-live-batch');

    expect(response.items).toHaveLength(env.RUNTIME_FEED_BATCH_SIZE);
    expect(response.emptyReason).toBeNull();

    await service.close();
  });

  it('prepends a focused viewer-owned upload to the feed list', async () => {
    const focusedItem = {
      ...createFeedItem(
        'a3b5fa91-5392-48d2-9c88-1cbf0d4ca123',
        'focused-playback',
      ),
      caption: 'Your circle is live.',
      creator: {
        id: 'f18f08e6-409e-4d58-8c51-68887c3b1f10',
        displayName: 'You',
      },
      viewerContext: {
        moderationStatus: 'published' as const,
        relation: 'own_upload' as const,
        uploadId: '44ecf6f4-6db4-4f47-aefa-fc2745788c31',
      },
    };
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => createLiveInventory(4),
      loadFocusedUpload: async ({ uploadId, viewer }) =>
        uploadId === focusedItem.viewerContext.uploadId &&
        viewer.sessionId === 'session-focused'
          ? focusedItem
          : null,
    });

    const response = await service.getList('session-focused', {
      focusUploadId: focusedItem.viewerContext.uploadId,
      viewer: {
        sessionId: 'session-focused',
        userProfileId: null,
      },
    });

    expect(response.items[0]).toMatchObject({
      id: focusedItem.id,
      viewerContext: {
        moderationStatus: 'published',
        relation: 'own_upload',
        uploadId: focusedItem.viewerContext.uploadId,
      },
    });
    expect(new Set(response.items.map((item) => item.id)).size).toBe(
      response.items.length,
    );

    await service.close();
  });

  it('marks the bootstrap batch as served so /next can extend the queue', async () => {
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => createLiveInventory(4),
    });
    const sessionId = 'session-list';

    const firstList = await service.getList(sessionId);
    const nextItem = await service.getNext(sessionId);

    expect(firstList.items).toHaveLength(env.RUNTIME_FEED_BATCH_SIZE);
    expect(nextItem.item?.id).toBeTruthy();
    expect(firstList.items.map((item) => item.id)).not.toContain(
      nextItem.item?.id,
    );

    await service.close();
  });

  it('retries database inventory after a transient query failure', async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error('temporary database outage'))
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca099',
            mux_playback_id: 'playback-99',
            duration_seconds: 18,
            published_at: '2026-04-09T00:00:00.000Z',
          },
        ],
      });
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      database: { query },
    });

    await expect(service.getLiveInventory()).resolves.toEqual([]);
    await expect(service.getLiveInventory()).resolves.toEqual([]);

    vi.advanceTimersByTime(30_000);

    await expect(service.getLiveInventory()).resolves.toMatchObject([
      {
        id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca099',
        playbackId: 'playback-99',
      },
    ]);
    expect(query).toHaveBeenCalledTimes(2);

    await service.close();
  });

  it('serves local stub-backed eligible uploads from persisted inventory', async () => {
    const creatorDeviceSessionId = '0ad0f991-16d5-4c1d-ae68-42d73db1b41f';
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          creator_device_session_id: creatorDeviceSessionId,
          id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca155',
          local_object_key: 'stub:a3b5fa91-5392-48d2-9c88-1cbf0d4ca155',
          mux_playback_id: null,
          duration_seconds: 12,
          published_at: '2026-04-09T00:00:00.000Z',
        },
      ],
    });
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      database: { query },
    });

    await expect(service.getLiveInventory()).resolves.toMatchObject([
      {
        id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca155',
        playbackId: 'stub-a3b5fa91-5392-48d2-9c88-1cbf0d4ca155',
        playbackUrl:
          'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        fallbackPlaybackUrl:
          'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        creator: {
          id: creatorDeviceSessionId,
        },
      },
    ]);

    await service.close();
  });

  it('reports full live inventory count independently from the bounded feed sample', async () => {
    const sampleRows = createLiveInventory(12).map((item) => ({
      creator_device_session_id: item.creator.id,
      id: item.id,
      local_object_key: null,
      mux_playback_id: item.playbackId,
      duration_seconds: item.durationSeconds,
      published_at: item.publishedAt,
    }));
    const query = vi.fn(async (statement: string) => {
      if (statement.includes('count(*)::text as count')) {
        return { rows: [{ count: '40' }] };
      }

      return { rows: sampleRows };
    });
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      database: { query },
    });

    await expect(service.getLiveInventory()).resolves.toHaveLength(12);
    await expect(service.getLiveInventoryCount()).resolves.toBe(40);

    await service.close();
  });

  it('serves configured seeds to the feed when live inventory is temporarily unavailable', async () => {
    const query = vi
      .fn()
      .mockRejectedValue(new Error('temporary database outage'));
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      database: { query },
    });

    await expect(service.getLiveInventory()).resolves.toEqual([]);

    const response = await service.getList('session-seed-fallback');

    expect(response.emptyReason).toBeNull();
    expect(response.items).toMatchObject([
      {
        id: '4b2d0f0b-71a1-4f1e-9fa8-27b741db0001',
        playbackId: 'seed-1',
        playbackUrl: env.SEED_VIDEO_ONE_URL,
      },
      {
        id: '4b2d0f0b-71a1-4f1e-9fa8-27b741db0002',
        playbackId: 'seed-2',
        playbackUrl: env.SEED_VIDEO_TWO_URL,
      },
      {
        id: '4b2d0f0b-71a1-4f1e-9fa8-27b741db0003',
        playbackId: 'seed-3',
        playbackUrl: env.SEED_VIDEO_THREE_URL,
      },
    ]);

    await service.close();
  });

  it('falls back to configured seed videos when live inventory is empty', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      database: { query },
    });

    await expect(service.getLiveInventory()).resolves.toMatchObject([
      {
        id: '4b2d0f0b-71a1-4f1e-9fa8-27b741db0001',
        playbackId: 'seed-1',
        playbackUrl: env.SEED_VIDEO_ONE_URL,
        fallbackPlaybackUrl: env.SEED_VIDEO_ONE_URL,
        posterUrl: env.SEED_VIDEO_ONE_POSTER_URL,
      },
      {
        id: '4b2d0f0b-71a1-4f1e-9fa8-27b741db0002',
        playbackId: 'seed-2',
        playbackUrl: env.SEED_VIDEO_TWO_URL,
        fallbackPlaybackUrl: env.SEED_VIDEO_TWO_URL,
        posterUrl: env.SEED_VIDEO_TWO_POSTER_URL,
      },
      {
        id: '4b2d0f0b-71a1-4f1e-9fa8-27b741db0003',
        playbackId: 'seed-3',
        playbackUrl: env.SEED_VIDEO_THREE_URL,
        fallbackPlaybackUrl: env.SEED_VIDEO_THREE_URL,
        posterUrl: env.SEED_VIDEO_THREE_POSTER_URL,
      },
    ]);

    await service.close();
  });
});

function createFeedItem(
  id: string,
  playbackId: string,
  options: {
    creatorId?: string;
  } = {},
) {
  return {
    id,
    playbackId,
    playbackUrl: `https://example.com/${playbackId}.m3u8`,
    fallbackPlaybackUrl: `https://example.com/${playbackId}.mp4`,
    posterUrl: `https://example.com/${playbackId}.jpg`,
    caption: 'Cached feed item',
    durationSeconds: 15,
    creator: {
      id: options.creatorId ?? '83819690-e7c8-4c9e-89f2-c3c33016f428',
      displayName: 'cache',
    },
    publishedAt: new Date().toISOString(),
  } as const;
}

function createLiveInventory(count: number) {
  return Array.from({ length: count }, (_, index) =>
    createFeedItem(
      `00000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}`,
      `playback-${index + 1}`,
    ),
  );
}

function createInMemoryCache(seedPool: ReturnType<typeof createFeedItem>[]) {
  const pool = [...seedPool];
  const seen = new Map<string, Set<string>>();
  const last = new Map<string, string>();

  return {
    async close() {},
    async getLastServedId(sessionId) {
      return last.get(sessionId) ?? null;
    },
    async getPool() {
      return [...pool];
    },
    async getSeen(sessionId) {
      return new Set(seen.get(sessionId) ?? []);
    },
    async invalidatePool() {
      pool.splice(0, pool.length);
    },
    async markServed(sessionId, itemId) {
      const nextSeen = new Set(seen.get(sessionId) ?? []);
      nextSeen.add(itemId);
      seen.set(sessionId, nextSeen);
      last.set(sessionId, itemId);
    },
    async primePool(items) {
      pool.splice(0, pool.length, ...items);
    },
  } satisfies FeedCacheAdapter;
}
