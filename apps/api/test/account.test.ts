import { describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';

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

describe('account deletion', () => {
  it('deletes the signed-in account and invalidates its credentials', async () => {
    const app = await buildApp({ env: baseEnv });
    const email = 'delete-me@example.com';
    const password = 'S3cure passphrase!!';

    const register = await app.inject({
      method: 'POST',
      url: '/v1/session/email/register',
      payload: {
        displayName: 'delete me',
        email,
        password,
      },
    });
    const token = register.json<{ token: string }>().token;

    const deleted = await app.inject({
      method: 'DELETE',
      url: '/v1/account',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toMatchObject({
      accountDeleted: true,
      providerAssetDeletion: 'not_applicable',
      sessionsDeleted: 1,
    });
    expect(deleted.json()).not.toHaveProperty('cleanupUploadIds');

    const uploads = await app.inject({
      method: 'GET',
      url: '/v1/uploads',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(uploads.statusCode).toBe(401);

    const login = await app.inject({
      method: 'POST',
      url: '/v1/session/email/login',
      payload: {
        email,
        password,
      },
    });

    expect(login.statusCode).toBe(401);
    expect(login.json()).toMatchObject({
      error: {
        code: 'AUTH_INVALID_CREDENTIALS',
      },
    });

    await app.close();
  });

  it('keeps anonymous session revocation separate from account deletion', async () => {
    const app = await buildApp({ env: baseEnv });
    const session = await app.inject({
      method: 'POST',
      url: '/v1/session',
    });
    const token = session.json<{ token: string }>().token;

    const deleted = await app.inject({
      method: 'DELETE',
      url: '/v1/account',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(deleted.statusCode).toBe(409);
    expect(deleted.json()).toMatchObject({
      error: {
        code: 'ACCOUNT_DELETE_REQUIRES_ACCOUNT',
      },
    });

    await app.close();
  });
});
