import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createAppServices } from '../services/app-services.js';
import { createFeedService } from '../services/feed-service.js';

const baseEnv = loadEnv({
  NODE_ENV: 'test',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
});

describe('phase 1 API routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('creates anonymous sessions with opaque tokens and hash-only server lookup', async () => {
    app = await buildApp({ env: baseEnv });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });

    expect(response.statusCode).toBe(201);
    const payload = response.json();

    expect(payload.token).toHaveLength(64);
    const storedSession = await app.services.sessions.findByToken(
      payload.token,
    );
    expect(storedSession).not.toBeNull();
    expect(storedSession?.tokenHash).not.toBe(payload.token);
  });

  it('returns runtime config from env defaults', async () => {
    app = await buildApp({ env: baseEnv });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/config',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      recording: {
        maxDurationSeconds: baseEnv.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
      },
      feed: {
        batchSize: baseEnv.RUNTIME_FEED_BATCH_SIZE,
        prefetchDepth: baseEnv.RUNTIME_PREFETCH_DEPTH,
      },
      features: {
        feedEnabled: true,
        uploadsEnabled: true,
      },
    });
  });

  it('serves live feed items without immediate repeats for the same session', async () => {
    const services = createAppServices(baseEnv);
    services.feed = createFeedService(baseEnv, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => createLiveInventory(3),
    });
    app = await buildApp({ env: baseEnv, services });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });
    const { token } = sessionResponse.json();

    const first = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    const second = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json().item.id).not.toBe(second.json().item.id);
  });

  it('serves the first live feed batch as a finite list', async () => {
    const services = createAppServices(baseEnv);
    services.feed = createFeedService(baseEnv, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => createLiveInventory(4),
    });
    app = await buildApp({ env: baseEnv, services });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });
    const { token } = sessionResponse.json();

    const response = await app.inject({
      method: 'GET',
      url: '/v1/feed',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      emptyReason: null,
    });
    expect(response.json().items).toHaveLength(baseEnv.RUNTIME_FEED_BATCH_SIZE);
  });

  it('returns an intentional empty state when no live inventory exists', async () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      API_BASE_URL: 'http://localhost:3001',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      REDIS_URL: 'redis://localhost:6391',
      ADMIN_SESSION_SECRET:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    });
    const services = createAppServices(env);
    services.feed = createFeedService(env, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => [],
    });
    app = await buildApp({ env, services });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });
    const { token } = sessionResponse.json();

    const response = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      item: null,
      emptyReason: 'inventory_empty',
    });
  });
});

function createLiveInventory(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const suffix = String(index + 1).padStart(12, '0');

    return {
      id: `00000000-0000-0000-0000-${suffix}`,
      playbackId: `playback-${index + 1}`,
      playbackUrl: `https://example.com/${index + 1}.m3u8`,
      fallbackPlaybackUrl: `https://example.com/${index + 1}.mp4`,
      posterUrl: `https://example.com/${index + 1}.jpg`,
      caption: `caption-${index + 1}`,
      durationSeconds: 15,
      creator: {
        id: `10000000-0000-0000-0000-${suffix}`,
        displayName: `creator-${index + 1}`,
      },
      publishedAt: '2026-04-14T00:00:00.000Z',
    };
  });
}

function createIsolatedFeedCache() {
  const pool: Awaited<
    ReturnType<ReturnType<typeof createFeedService>['getInventory']>
  > = [];
  const seen = new Map<string, Set<string>>();
  const last = new Map<string, string>();

  return {
    async close() {},
    async getLastServedId(sessionId: string) {
      return last.get(sessionId) ?? null;
    },
    async getPool() {
      return [...pool];
    },
    async getSeen(sessionId: string) {
      return new Set(seen.get(sessionId) ?? []);
    },
    async invalidatePool() {
      pool.splice(0, pool.length);
    },
    async markServed(sessionId: string, itemId: string) {
      const nextSeen = new Set(seen.get(sessionId) ?? []);
      nextSeen.add(itemId);
      seen.set(sessionId, nextSeen);
      last.set(sessionId, itemId);
    },
    async primePool(items: typeof pool) {
      pool.splice(0, pool.length, ...items);
    },
  };
}
