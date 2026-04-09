import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const env = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET: 'change-me',
  SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
  SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
  SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
});

describe('upload routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('creates, lists, fetches, and client-completes session-scoped uploads', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    const created = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(created.statusCode).toBe(201);
    const createdPayload = created.json();
    expect(createdPayload).toMatchObject({
      uploadId: expect.any(String),
      status: 'waiting_for_upload',
    });

    const list = await app.inject({
      method: 'GET',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      items: [
        {
          uploadId: createdPayload.uploadId,
          status: 'waiting_for_upload',
        },
      ],
    });

    const detail = await app.inject({
      method: 'GET',
      url: `/v1/uploads/${createdPayload.uploadId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      uploadId: createdPayload.uploadId,
      status: 'waiting_for_upload',
    });

    const stubUpload = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${createdPayload.uploadId}/stub-upload`,
      payload: Buffer.from('video-bytes'),
      headers: {
        'content-type': 'video/quicktime',
      },
    });

    expect(stubUpload.statusCode).toBe(200);

    const afterStubUpload = await app.inject({
      method: 'GET',
      url: `/v1/uploads/${createdPayload.uploadId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(afterStubUpload.statusCode).toBe(200);
    expect(afterStubUpload.json()).toMatchObject({
      uploadId: createdPayload.uploadId,
      status: 'processing',
    });

    const clientComplete = await app.inject({
      method: 'POST',
      url: `/v1/uploads/${createdPayload.uploadId}/client-complete`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(clientComplete.statusCode).toBe(200);
    expect(clientComplete.json()).toMatchObject({
      uploadId: createdPayload.uploadId,
      status: 'processing',
    });
  });

  it('enforces a simple per-session active-upload quota', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    for (let index = 0; index < 3; index += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/uploads',
        headers: { authorization: `Bearer ${token}` },
      });

      expect(response.statusCode).toBe(201);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({
      error: {
        code: 'UPLOAD_QUOTA_EXCEEDED',
      },
    });
  });
});

async function createSessionToken(
  app: Awaited<ReturnType<typeof buildApp>>,
): Promise<string> {
  const session = await app.inject({
    method: 'POST',
    url: '/v1/session/anonymous',
  });

  return session.json().token;
}
