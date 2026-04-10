import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createAppServices } from '../services/app-services.js';
import { createFeedService } from '../services/feed-service.js';

const seededEnv = loadEnv({
  NODE_ENV: 'test',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SEED_VIDEO_ONE_URL: 'https://example.com/one.m3u8',
  SEED_VIDEO_ONE_POSTER_URL: 'https://example.com/one.jpg',
  SEED_VIDEO_TWO_URL: 'https://example.com/two.m3u8',
  SEED_VIDEO_TWO_POSTER_URL: 'https://example.com/two.jpg',
  SEED_VIDEO_THREE_URL: 'https://example.com/three.m3u8',
  SEED_VIDEO_THREE_POSTER_URL: 'https://example.com/three.jpg',
});

describe('phase 1 API routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('creates anonymous sessions with opaque tokens and hash-only server lookup', async () => {
    app = await buildApp({ env: seededEnv });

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
    app = await buildApp({ env: seededEnv });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/config',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      recording: {
        maxDurationSeconds: seededEnv.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
      },
      feed: {
        prefetchDepth: seededEnv.RUNTIME_PREFETCH_DEPTH,
      },
      features: {
        feedEnabled: true,
        uploadsEnabled: true,
      },
    });
  });

  it('serves seeded feed items without immediate repeats for the same session', async () => {
    app = await buildApp({ env: seededEnv });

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

  it('serves the full seeded feed as a finite list', async () => {
    const services = createAppServices(seededEnv);
    services.feed = createFeedService(seededEnv, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => [],
    });
    app = await buildApp({ env: seededEnv, services });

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
    expect(response.json().items).toHaveLength(3);
  });

  it('returns an intentional empty state when no seed inventory exists', async () => {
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
