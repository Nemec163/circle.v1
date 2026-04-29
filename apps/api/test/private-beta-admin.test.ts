import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createAppServices } from '../src/services/app-services.js';
import { createFeedService } from '../src/services/feed-service.js';
import { createUploadService } from '../src/services/upload-service.js';

const env = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
  SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
  SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
});

describe('private beta admin controls', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('promotes a ready shadow upload to published and emits a video_live notification', async () => {
    let currentTime = Date.parse('2026-04-10T00:00:00.000Z');
    const services = createAppServices(env);
    services.feed = createFeedService(env, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => [],
    });
    services.uploads = createUploadService(env, {
      notifications: services.notifications,
      now: () => new Date(currentTime),
    });
    app = await buildApp({ env, services });

    const token = await createSessionToken(app);
    const created = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
    });
    const { uploadId } = created.json();

    const stubUpload = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${uploadId}/stub-upload`,
      payload: Buffer.from('video-bytes'),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'video/quicktime',
      },
    });

    expect(stubUpload.statusCode).toBe(200);
    currentTime += 2_500;

    const beforePublish = await app.inject({
      method: 'GET',
      url: `/v1/uploads/${uploadId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(beforePublish.statusCode).toBe(200);
    expect(beforePublish.json()).toMatchObject({
      moderationStatus: 'under_review',
      status: 'ready',
    });

    const publish = await app.inject({
      method: 'POST',
      url: `/v1/moderation/uploads/${uploadId}/action`,
      headers: adminHeaders(),
      payload: {
        action: 'approve',
      },
    });

    expect(publish.statusCode).toBe(200);
    expect(publish.json()).toMatchObject({
      moderationStatus: 'published',
      visibilityState: 'eligible',
    });

    const afterPublish = await app.inject({
      method: 'GET',
      url: `/v1/uploads/${uploadId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(afterPublish.statusCode).toBe(200);
    expect(afterPublish.json()).toMatchObject({
      moderationStatus: 'published',
    });

    const notifications = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(notifications.statusCode).toBe(200);
    expect(notifications.json()).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          type: 'video_live',
          title: 'Your circle is live',
          deepLink: `circle://upload/${uploadId}`,
        }),
      ]),
    });
  });

  it('broadcasts product updates to active sessions and lets admins patch runtime config', async () => {
    app = await buildApp({ env });
    const tokenOne = await createSessionToken(app);
    const tokenTwo = await createSessionToken(app);

    const patchConfig = await app.inject({
      method: 'PATCH',
      url: '/v1/config',
      headers: adminHeaders(),
      payload: {
        uploadsEnabled: false,
        feedEnabled: false,
        shadowPublishMode: 'reviewer_allowlist',
        playbackFallbackPolicy: 'poster-only',
        maintenanceMessage: 'Circle is pausing uploads for tonight.',
      },
    });

    expect(patchConfig.statusCode).toBe(200);
    expect(patchConfig.json()).toMatchObject({
      features: {
        uploadsEnabled: false,
        feedEnabled: false,
      },
      moderation: {
        shadowPublishMode: 'reviewer_allowlist',
      },
      feed: {
        playbackFallbackPolicy: 'poster-only',
      },
      copy: {
        maintenanceMessage: 'Circle is pausing uploads for tonight.',
      },
    });

    const broadcast = await app.inject({
      method: 'POST',
      url: '/v1/notifications/broadcast',
      headers: adminHeaders(),
      payload: {
        title: 'Circle update',
        body: 'Uploads are paused for the next hour while we investigate.',
      },
    });

    expect(broadcast.statusCode).toBe(202);
    expect(broadcast.json()).toMatchObject({
      deliveredCount: 2,
      example: {
        type: 'product_broadcast',
      },
    });

    for (const token of [tokenOne, tokenTwo]) {
      const notifications = await app.inject({
        method: 'GET',
        url: '/v1/notifications',
        headers: { authorization: `Bearer ${token}` },
      });

      expect(notifications.statusCode).toBe(200);
      expect(notifications.json()).toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({
            type: 'product_broadcast',
            title: 'Circle update',
            deepLink: 'circle://notifications',
          }),
        ]),
      });
    }
  });

  it('rejects admin route access when the configured secret is too weak', async () => {
    const weakEnv = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      API_BASE_URL: 'http://localhost:3001',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      REDIS_URL: 'redis://localhost:6379',
      ADMIN_SESSION_SECRET: 'short-admin-secret',
      SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
      SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
      SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
    });
    app = await buildApp({ env: weakEnv });

    const patchConfig = await app.inject({
      method: 'PATCH',
      url: '/v1/config',
      headers: {
        'x-circle-admin-actor': 'moderator@circle.test',
        'x-circle-admin-secret': 'short-admin-secret',
      },
      payload: {
        uploadsEnabled: false,
      },
    });

    expect(patchConfig.statusCode).toBe(401);
    expect(patchConfig.json()).toMatchObject({
      error: {
        code: 'ADMIN_AUTH_REQUIRED',
      },
    });
  });

  it('reports feed health separately from moderation queue state', async () => {
    let currentTime = Date.parse('2026-04-10T00:00:00.000Z');
    const services = createAppServices(env);
    services.feed = createFeedService(env, {
      cache: createIsolatedFeedCache(),
      loadDatabaseInventory: async () => [],
    });
    services.uploads = createUploadService(env, {
      notifications: services.notifications,
      now: () => new Date(currentTime),
    });
    app = await buildApp({ env, services });

    const token = await createSessionToken(app);
    const created = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
    });
    const { uploadId } = created.json();

    const stubUpload = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${uploadId}/stub-upload`,
      payload: Buffer.from('video-bytes'),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'video/quicktime',
      },
    });

    expect(stubUpload.statusCode).toBe(200);
    currentTime += 2_500;

    const feedHealth = await app.inject({
      method: 'GET',
      url: '/v1/moderation/feed-health',
      headers: adminHeaders(),
    });

    expect(feedHealth.statusCode).toBe(200);
    expect(feedHealth.json()).toMatchObject({
      liveInventoryCount: 0,
      moderation: {
        queueCount: 1,
        readyPublishedCount: 0,
        readyUnderReviewCount: 1,
        readyWithoutPlaybackCount: 0,
      },
    });
  });

  it('bans a session and blocks future authenticated requests', async () => {
    app = await buildApp({ env });
    const sessionResponse = await createSession(app);
    const bannedSessionId = sessionResponse.json().session.id as string;
    const bannedToken = sessionResponse.json().token as string;

    const ban = await app.inject({
      method: 'POST',
      url: `/v1/moderation/sessions/${bannedSessionId}/ban`,
      headers: adminHeaders(),
    });

    expect(ban.statusCode).toBe(202);
    expect(ban.json()).toEqual({
      banned: true,
      sessionId: bannedSessionId,
    });

    const afterBan = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${bannedToken}` },
    });

    expect(afterBan.statusCode).toBe(403);
    expect(afterBan.json()).toMatchObject({
      error: {
        code: 'SESSION_BANNED',
      },
    });
  });
});

function adminHeaders() {
  return {
    'x-circle-admin-actor': 'moderator@circle.test',
    'x-circle-admin-secret': env.ADMIN_SESSION_SECRET,
  };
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

let sessionCounter = 0;

async function createSession(app: Awaited<ReturnType<typeof buildApp>>) {
  sessionCounter += 1;
  return app.inject({
    method: 'POST',
    url: '/v1/session/email/register',
    payload: {
      displayName: `Admin User ${sessionCounter}`,
      email: `admin-user-${sessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });
}

async function createSessionToken(
  app: Awaited<ReturnType<typeof buildApp>>,
): Promise<string> {
  const session = await createSession(app);

  return session.json().token;
}
