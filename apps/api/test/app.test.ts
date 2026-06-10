import { describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { createAppServices } from '../src/services/app-services.js';
import { createFeedService } from '../src/services/feed-service.js';

const baseEnv = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'silent' as const,
  API_HOST: '127.0.0.1',
  API_PORT: 3001,
  API_BASE_URL: 'http://localhost:3001',
  CORS_ORIGINS: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  DATABASE_POOL_IDLE_TIMEOUT_MS: 30_000,
  DATABASE_POOL_MAX: 4,
  REDIS_URL: 'redis://localhost:6379',
  MUX_TOKEN_ID: '',
  MUX_TOKEN_SECRET: '',
  MUX_WEBHOOK_SECRET: '',
  SENTRY_DSN: '',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  ADMIN_ALLOWED_GOOGLE_DOMAIN: '',
  ADMIN_ALLOWED_EMAILS: '',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  GOOGLE_AUTH_CLIENT_IDS: '',
  APPLE_AUTH_AUDIENCES: 'com.nmc.circle,com.nmc.circle.qa,com.nmc.circle.dev',
  RUNTIME_MAX_RECORDING_DURATION_SECONDS: 15,
  RUNTIME_COUNTDOWN_SECONDS: 0,
  RUNTIME_MAX_UPLOAD_SIZE_MB: 200,
  RUNTIME_FEED_BATCH_SIZE: 3,
  RUNTIME_PREFETCH_DEPTH: 1,
  RUNTIME_UPLOADS_ENABLED: true,
  RUNTIME_FEED_ENABLED: true,
  RUNTIME_NOTIFICATIONS_ENABLED: true,
  RUNTIME_REPORTING_ENABLED: true,
  RUNTIME_SHADOW_PUBLISH_MODE: 'manual',
  RUNTIME_PLAYBACK_FALLBACK_POLICY: 'mp4-first',
  RUNTIME_MODERATION_NOTICE:
    'Uploads may stay visible to you while under review.',
  RUNTIME_MAINTENANCE_BANNER_TEXT: '',
  RUNTIME_MINIMUM_APP_VERSION: '1.0.0',
  RUNTIME_FEATURE_FLAGS: 'videoFallback',
  SEED_VIDEO_ONE_URL: 'https://example.com/video-1.mp4',
  SEED_VIDEO_ONE_POSTER_URL: 'https://example.com/poster-1.jpg',
  SEED_VIDEO_TWO_URL: 'https://example.com/video-2.mp4',
  SEED_VIDEO_TWO_POSTER_URL: 'https://example.com/poster-2.jpg',
  SEED_VIDEO_THREE_URL: 'https://example.com/video-3.mp4',
  SEED_VIDEO_THREE_POSTER_URL: 'https://example.com/poster-3.jpg',
};

const productionStartupEnv = {
  ...baseEnv,
  NODE_ENV: 'production' as const,
  REDIS_URL: '',
  MUX_TOKEN_ID: 'test-mux-token-id',
  MUX_TOKEN_SECRET: 'test-mux-token-secret',
  MUX_WEBHOOK_SECRET: 'test-mux-webhook-secret',
};

describe('circle api', () => {
  it('creates authenticated sessions and returns health/config payloads', async () => {
    const app = await buildApp({ env: baseEnv });

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({
      ok: true,
      service: 'circle-api',
    });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/email/register',
      payload: {
        displayName: 'circle user',
        email: 'circle@example.com',
        password: 'S3cure passphrase!!',
      },
    });

    expect(sessionResponse.statusCode).toBe(201);
    expect(sessionResponse.json()).toMatchObject({
      token: expect.any(String),
      session: {
        id: expect.any(String),
        user: {
          authProviders: ['password'],
        },
      },
    });

    const config = await app.inject({ method: 'GET', url: '/v1/config' });
    expect(config.statusCode).toBe(200);
    expect(config.json()).toMatchObject({
      recording: {
        maxDurationSeconds: 15,
      },
      feed: {
        batchSize: 3,
      },
      features: {
        feedEnabled: true,
        uploadsEnabled: true,
      },
    });

    await app.close();
  });

  it('serves public legal and support pages without session auth', async () => {
    const app = await buildApp({ env: baseEnv });

    for (const path of [
      '/privacy',
      '/terms',
      '/community-guidelines',
      '/support',
    ]) {
      const response = await app.inject({ method: 'GET', url: path });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.headers['cache-control']).toBe('public, max-age=300');
      expect(response.headers['content-security-policy']).toContain(
        "default-src 'none'",
      );
      expect(response.body).toContain('<main>');
      expect(response.body).toContain('support@circle.app');
    }

    await app.close();
  });

  it('adds CORS headers for configured web origins and answers preflight requests', async () => {
    const app = await buildApp({
      env: {
        ...baseEnv,
        CORS_ORIGINS: 'http://localhost:8081,http://localhost:3000',
      },
    });

    const config = await app.inject({
      method: 'GET',
      url: '/v1/config',
      headers: {
        origin: 'http://localhost:8081',
      },
    });

    expect(config.statusCode).toBe(200);
    expect(config.headers['access-control-allow-origin']).toBe(
      'http://localhost:8081',
    );
    expect(config.headers.vary).toBe('Origin');
    expect(config.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
    expect(config.headers['x-content-type-options']).toBe('nosniff');
    expect(config.headers['x-frame-options']).toBe('DENY');

    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/v1/session/email/register',
      headers: {
        origin: 'http://localhost:8081',
      },
    });

    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(
      'http://localhost:8081',
    );
    expect(preflight.headers['access-control-max-age']).toBe('600');
    expect(preflight.headers['access-control-allow-methods']).toContain(
      'OPTIONS',
    );
    expect(preflight.headers['access-control-allow-methods']).toContain('PUT');

    await app.close();
  });

  it('limits email registration bursts per client ip', async () => {
    const app = await buildApp({ env: baseEnv });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/session/email/register',
        payload: {
          email: `burst-${attempt}@example.com`,
          password: 'S3cure passphrase!!',
        },
      });

      expect(response.statusCode).toBe(201);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/session/email/register',
      payload: {
        email: 'burst-blocked@example.com',
        password: 'S3cure passphrase!!',
      },
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
        retryable: true,
      },
    });
    expect(blocked.headers['retry-after']).toBeDefined();

    await app.close();
  });

  it('limits anonymous session creation bursts per client ip', async () => {
    const app = await buildApp({ env: baseEnv });

    for (let attempt = 0; attempt < 30; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/session',
      });

      expect(response.statusCode).toBe(201);
      expect(response.headers['x-ratelimit-limit']).toBe('30');
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/session',
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['x-ratelimit-limit']).toBe('30');
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
    expect(blocked.headers['x-ratelimit-reset']).toBeDefined();
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(blocked.json()).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
        retryable: true,
      },
    });

    const claimResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/claim',
      payload: {},
    });
    expect(claimResponse.headers['x-ratelimit-limit']).toBe('20');

    await app.close();
  });

  it('does not trust spoofed x-forwarded-for headers for rate limiting', async () => {
    const app = await buildApp({ env: baseEnv });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/session/email/register',
        headers: {
          'x-forwarded-for': `203.0.113.${attempt + 1}`,
        },
        payload: {
          email: `spoof-${attempt}@example.com`,
          password: 'S3cure passphrase!!',
        },
      });

      expect(response.statusCode).toBe(201);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/session/email/register',
      headers: {
        'x-forwarded-for': '198.51.100.99',
      },
      payload: {
        email: 'spoof-blocked@example.com',
        password: 'S3cure passphrase!!',
      },
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
      },
    });

    await app.close();
  });

  it('routes default and auth-specific rate-limit buckets correctly', async () => {
    const app = await buildApp({ env: baseEnv });

    const configResponse = await app.inject({
      method: 'GET',
      url: '/v1/config',
    });
    expect(configResponse.headers['x-ratelimit-limit']).toBe('240');

    await app.inject({
      method: 'POST',
      url: '/v1/session/email/register',
      payload: {
        email: 'circle@example.com',
        password: 'S3cure passphrase!!',
      },
    });

    const loginResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/email/login',
      payload: {
        email: 'circle@example.com',
        password: 'wrong-password',
      },
    });

    expect(loginResponse.headers['x-ratelimit-limit']).toBe('12');

    await app.close();
  });

  it('does not leak internal error details to clients', async () => {
    const app = await buildApp({ env: baseEnv });
    app.get('/boom', async () => {
      throw new Error('database exploded');
    });

    const response = await app.inject({
      method: 'GET',
      url: '/boom',
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Unexpected server error.',
        requestId: expect.any(String),
        retryable: false,
      },
    });

    await app.close();
  });

  it('rejects production startup with an empty admin session secret', async () => {
    await expect(
      buildApp({
        env: {
          ...productionStartupEnv,
          ADMIN_SESSION_SECRET: '',
        },
      }),
    ).rejects.toThrow(
      'ADMIN_SESSION_SECRET must be configured with a non-default value in production.',
    );
  });

  it('rejects production startup with a short admin session secret', async () => {
    await expect(
      buildApp({
        env: {
          ...productionStartupEnv,
          ADMIN_SESSION_SECRET: 'admin',
        },
      }),
    ).rejects.toThrow(
      'ADMIN_SESSION_SECRET must be configured with a non-default value in production.',
    );
  });

  it('starts in production with a safe admin session secret', async () => {
    const services = createAppServices(baseEnv);
    const app = await buildApp({
      env: {
        ...productionStartupEnv,
        ADMIN_SESSION_SECRET: 'qa-production-admin-secret-0123456789abcdef',
      },
      services,
    });

    const health = await app.inject({ method: 'GET', url: '/health' });

    expect(health.statusCode).toBe(200);

    await app.close();
  });

  it('serves feed items without immediate repeats for a session', async () => {
    const services = createAppServices(baseEnv);
    services.feed = createFeedService(baseEnv, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => createLiveInventory(3),
    });
    const app = await buildApp({ env: baseEnv, services });
    const token = await createSessionToken(app);

    const first = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: { Authorization: `Bearer ${token}` },
    });
    const second = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json().item.id).not.toBe(second.json().item.id);

    await app.close();
  });

  it('serves a finite feed list for a session', async () => {
    const services = createAppServices(baseEnv);
    services.feed = createFeedService(baseEnv, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => createLiveInventory(4),
    });
    const app = await buildApp({ env: baseEnv, services });
    const token = await createSessionToken(app);

    const feed = await app.inject({
      method: 'GET',
      url: '/v1/feed',
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(feed.statusCode).toBe(200);
    expect(feed.json()).toMatchObject({
      emptyReason: null,
    });
    expect(feed.json().items).toHaveLength(baseEnv.RUNTIME_FEED_BATCH_SIZE);

    await app.close();
  });

  it('returns an intentional empty state when inventory is missing', async () => {
    const env = {
      ...baseEnv,
      REDIS_URL: 'redis://localhost:6391',
      SEED_VIDEO_ONE_URL: undefined,
      SEED_VIDEO_TWO_URL: undefined,
      SEED_VIDEO_THREE_URL: undefined,
    };
    const services = createAppServices(env);
    services.feed = createFeedService(env, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => [],
    });
    const app = await buildApp({ env, services });
    const token = await createSessionToken(app);

    const feed = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(feed.statusCode).toBe(200);
    expect(feed.json()).toMatchObject({
      item: null,
      emptyReason: 'inventory_empty',
    });

    await app.close();
  });
});

let appSessionCounter = 0;

async function createSessionToken(
  app: Awaited<ReturnType<typeof buildApp>>,
): Promise<string> {
  appSessionCounter += 1;
  const response = await app.inject({
    method: 'POST',
    url: '/v1/session/email/register',
    payload: {
      displayName: `Feed User ${appSessionCounter}`,
      email: `feed-${appSessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });

  return response.json().token;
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
