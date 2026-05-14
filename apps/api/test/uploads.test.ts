import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createAppServices } from '../src/services/app-services.js';
import { createInMemoryRuntimeConfigService } from '../src/services/runtime-config-service.js';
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
        authorization: `Bearer ${token}`,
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

  it('requires session auth for stub uploads and rejects cross-session access', async () => {
    app = await buildApp({ env });
    const ownerToken = await createSessionToken(app);
    const strangerToken = await createSessionToken(app);

    const created = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const { uploadId } = created.json();

    const anonymousStubUpload = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${uploadId}/stub-upload`,
      payload: Buffer.from('video-bytes'),
      headers: {
        'content-type': 'video/quicktime',
      },
    });

    expect(anonymousStubUpload.statusCode).toBe(401);
    expect(anonymousStubUpload.json()).toMatchObject({
      error: {
        code: 'SESSION_REQUIRED',
      },
    });

    const crossSessionStubUpload = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${uploadId}/stub-upload`,
      payload: Buffer.from('video-bytes'),
      headers: {
        authorization: `Bearer ${strangerToken}`,
        'content-type': 'video/quicktime',
      },
    });

    expect(crossSessionStubUpload.statusCode).toBe(404);
    expect(crossSessionStubUpload.json()).toMatchObject({
      error: {
        code: 'UPLOAD_NOT_FOUND',
      },
    });
  });

  it('accepts dev stub uploads up to the configured upload size limit', async () => {
    app = await buildApp({ env });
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
      payload: Buffer.alloc(2 * 1024 * 1024, 1),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/octet-stream',
      },
    });

    expect(stubUpload.statusCode).toBe(200);
    expect(stubUpload.json()).toEqual({ accepted: true });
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

  it('supports explicit preflight allow and block decisions before upload creation', async () => {
    const preflightEnv = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      API_BASE_URL: 'http://localhost:3001',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      REDIS_URL: 'redis://localhost:6379',
      ADMIN_SESSION_SECRET:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      RUNTIME_MODERATION_PREFLIGHT_ENABLED: 'true',
      SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
      SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
      SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
    });
    const services = createAppServices(preflightEnv);
    const runtimeConfig = createInMemoryRuntimeConfigService(preflightEnv);

    services.runtimeConfig = runtimeConfig;
    services.uploads = createUploadService(preflightEnv, {
      notifications: services.notifications,
      preflightEvaluator: async (input) => ({
        decision:
          input.frames[0]?.imageBase64 === 'blocked' ? 'block' : 'allow',
        flaggedFrameCount: input.frames[0]?.imageBase64 === 'blocked' ? 1 : 0,
        outcome: input.frames[0]?.imageBase64 === 'blocked' ? 'red' : 'green',
        policyVersion: 'test-policy',
        reasonCodes:
          input.frames[0]?.imageBase64 === 'blocked'
            ? ['visual_high_severity_multi_frame_candidate']
            : ['visual_clear'],
      }),
      runtimeConfig,
    });
    app = await buildApp({ env: preflightEnv, services });
    const token = await createSessionToken(app);

    const preflight = await app.inject({
      method: 'POST',
      url: '/v1/uploads/preflight',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        durationSeconds: 12,
        frames: [
          {
            imageBase64: 'safe',
            mimeType: 'image/jpeg',
            requestedTimeSeconds: 1,
          },
        ],
      },
    });

    expect(preflight.statusCode).toBe(200);
    expect(preflight.json()).toMatchObject({
      decision: 'allow',
      outcome: 'green',
      policyVersion: 'test-policy',
    });

    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        preflight: {
          durationSeconds: 12,
          frames: [
            {
              imageBase64: 'blocked',
              mimeType: 'image/jpeg',
              requestedTimeSeconds: 1,
            },
          ],
        },
      },
    });

    expect(blocked.statusCode).toBe(422);
    expect(blocked.json()).toMatchObject({
      error: {
        code: 'UPLOAD_PREFLIGHT_BLOCKED',
      },
    });

    const allowed = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        preflight: {
          durationSeconds: 12,
          frames: [
            {
              imageBase64: 'safe',
              mimeType: 'image/jpeg',
              requestedTimeSeconds: 1,
            },
          ],
        },
      },
    });

    expect(allowed.statusCode).toBe(201);
  });

  it('rejects malformed upload ids before touching the service layer', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    const detail = await app.inject({
      method: 'GET',
      url: '/v1/uploads/not-a-uuid',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(detail.statusCode).toBe(400);
    expect(detail.json()).toMatchObject({
      error: {
        code: 'UPLOAD_ID_INVALID',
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
      displayName: `Upload User ${sessionCounter}`,
      email: `upload-${sessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });

  return session.json().token;
}
