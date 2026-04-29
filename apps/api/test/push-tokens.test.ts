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
});

describe('push token routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('registers the current session device token', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/push-tokens',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        expoPushToken: 'ExponentPushToken[test-device]',
        platform: 'ios',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ registered: true });
  });

  it('rejects invalid payloads', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/push-tokens',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        expoPushToken: '',
        platform: 'desktop',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'PUSH_TOKEN_INVALID',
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
      displayName: `Push User ${sessionCounter}`,
      email: `push-${sessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });

  return session.json().token;
}
