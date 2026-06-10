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
    SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
    SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('avoids obvious repeats until inventory is exhausted', async () => {
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => [],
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
      loadDatabaseInventory: async () => [],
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

  it('uses a cached feed_pool:default before falling back to seeds', async () => {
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
    expect(await cache.getPool()).toHaveLength(4);

    await service.close();
  });

  it('tops up a partial database inventory with seed clips', async () => {
    const cache = createInMemoryCache([]);
    const service = createFeedService(env, {
      cache,
      loadDatabaseInventory: async () => [
        createFeedItem('2fda8537-cbac-4a6f-a71d-6386534d5d11', 'db-playback-1'),
        createFeedItem('4b96cf3e-a127-4868-9af7-b2bf63a7435a', 'db-playback-2'),
      ],
    });
    const sessionId = 'session-top-up';
    const servedIds = new Set<string>();

    for (let index = 0; index < 5; index += 1) {
      const response = await service.getNext(sessionId);
      expect(response.item?.id).toBeTruthy();
      servedIds.add(response.item!.id);
    }

    expect(servedIds.size).toBe(5);

    await service.close();
  });

  it('uses seen and last-served state when returning the finite feed list', async () => {
    const service = createFeedService(env, {
      cache: createInMemoryCache([]),
      loadDatabaseInventory: async () => [],
    });
    const sessionId = 'session-list';

    const firstList = await service.getList(sessionId);
    const secondList = await service.getList(sessionId);

    expect(firstList.items[0]?.id).toBeTruthy();
    expect(secondList.items[0]?.id).toBeTruthy();
    expect(secondList.items[0]?.id).not.toBe(firstList.items[0]?.id);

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

  it('serves published local stub uploads from database inventory', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca099',
          local_object_key: 'stub:a3b5fa91-5392-48d2-9c88-1cbf0d4ca099',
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
        id: 'a3b5fa91-5392-48d2-9c88-1cbf0d4ca099',
        playbackId: 'local:a3b5fa91-5392-48d2-9c88-1cbf0d4ca099',
        playbackUrl: expect.stringContaining('interactive-examples'),
      },
    ]);

    await service.close();
  });
});

function createFeedItem(id: string, playbackId: string) {
  return {
    id,
    playbackId,
    playbackUrl: `https://example.com/${playbackId}.m3u8`,
    fallbackPlaybackUrl: `https://example.com/${playbackId}.mp4`,
    posterUrl: `https://example.com/${playbackId}.jpg`,
    caption: 'Cached feed item',
    durationSeconds: 15,
    creator: {
      id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
      displayName: 'cache',
    },
    publishedAt: new Date().toISOString(),
  } as const;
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
