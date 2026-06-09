import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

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

describe('feed creator hiding route', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('hides a creator for the current viewer and removes them from future feed responses', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);
    const firstFeed = await app.inject({
      method: 'GET',
      url: '/v1/feed',
      headers: { authorization: `Bearer ${token}` },
    });
    const creatorId = firstFeed.json().items[0].creator.id as string;

    const hidden = await app.inject({
      method: 'POST',
      url: `/v1/feed/creators/${creatorId}/hide`,
      headers: { authorization: `Bearer ${token}` },
    });
    const afterHideList = await app.inject({
      method: 'GET',
      url: '/v1/feed',
      headers: { authorization: `Bearer ${token}` },
    });
    const afterHideNext = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(firstFeed.statusCode).toBe(200);
    expect(firstFeed.json().items).toHaveLength(3);
    expect(hidden.statusCode).toBe(200);
    expect(hidden.json()).toEqual({
      creatorId,
      hidden: true,
    });
    expect(afterHideList.statusCode).toBe(200);
    expect(afterHideList.json()).toEqual({
      items: [],
      emptyReason: 'inventory_empty',
    });
    expect(afterHideNext.statusCode).toBe(200);
    expect(afterHideNext.json()).toEqual({
      item: null,
      emptyReason: 'inventory_empty',
    });
  });

  it('requires a session before hiding a creator', async () => {
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/feed/creators/83819690-e7c8-4c9e-89f2-c3c33016f428/hide',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: {
        code: 'SESSION_REQUIRED',
      },
    });
  });

  it('rejects malformed creator ids', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/feed/creators/not-a-uuid/hide',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'CREATOR_ID_INVALID',
      },
    });
  });

  it('respects the runtime reporting feature flag', async () => {
    const disabledEnv = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      API_BASE_URL: 'http://localhost:3001',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      REDIS_URL: 'redis://localhost:6379',
      ADMIN_SESSION_SECRET: env.ADMIN_SESSION_SECRET,
      RUNTIME_REPORTING_ENABLED: 'false',
      SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
    });
    app = await buildApp({ env: disabledEnv });
    const token = await createSessionToken(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/feed/creators/83819690-e7c8-4c9e-89f2-c3c33016f428/hide',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({
      error: {
        code: 'FEATURE_DISABLED',
      },
    });
  });
});

let sessionCounter = 0;

async function createSessionToken(
  app: Awaited<ReturnType<typeof buildApp>>,
): Promise<string> {
  sessionCounter += 1;
  const session = await app.inject({
    method: 'POST',
    url: '/v1/session/email/register',
    payload: {
      displayName: `Hide User ${sessionCounter}`,
      email: `feed-hide-${sessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });

  return session.json().token;
}
