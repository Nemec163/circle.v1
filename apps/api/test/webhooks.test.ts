import { createHmac } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadEnv } from '../src/config/env.js';
import { buildApp } from '../src/app.js';
import { createAppServices } from '../src/services/app-services.js';
import { createUploadService } from '../src/services/upload-service.js';

const env = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  MUX_WEBHOOK_SECRET: 'mux-webhook-secret',
  SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
  SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
  SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
});

describe('mux webhook routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('verifies mux signatures and advances upload status from webhook truth', async () => {
    const services = createAppServices(env);
    const invalidateInventory = vi
      .spyOn(services.feed, 'invalidateInventory')
      .mockResolvedValue(undefined);
    services.uploads = createUploadService(env, {
      notifications: services.notifications,
      provider: {
        async createUpload(uploadId) {
          return {
            provider: 'mux',
            providerUploadId: `mux-upload-${uploadId}`,
            uploadUrl: `https://storage.mux.test/${uploadId}`,
            expiresAt: new Date(Date.now() + 300_000).toISOString(),
          };
        },
      },
    });
    app = await buildApp({ env, services });

    const token = await createSessionToken(app);
    const created = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${token}` },
    });
    const { uploadId } = created.json();

    const payload = JSON.stringify({
      type: 'video.asset.ready',
      data: {
        id: 'asset-1',
        upload_id: `mux-upload-${uploadId}`,
        passthrough: uploadId,
        playback_ids: [{ id: 'playback-1', policy: 'public' }],
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/mux',
      headers: {
        'content-type': 'application/json',
        'mux-signature': signMuxPayload(payload, env.MUX_WEBHOOK_SECRET),
      },
      payload,
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      accepted: true,
      received: true,
    });
    expect(invalidateInventory).toHaveBeenCalledTimes(1);

    const status = await app.inject({
      method: 'GET',
      url: `/v1/uploads/${uploadId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({
      uploadId,
      status: 'ready',
      playbackUrl: 'https://stream.mux.com/playback-1.m3u8',
    });
  });

  it('rejects invalid mux signatures', async () => {
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/mux',
      headers: {
        'content-type': 'application/json',
        'mux-signature': 't=1,v1=invalid',
      },
      payload: JSON.stringify({
        type: 'video.asset.ready',
        data: {},
      }),
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: {
        code: 'MUX_WEBHOOK_SIGNATURE_INVALID',
      },
    });
  });

  it('rejects malformed JSON after signature verification succeeds', async () => {
    app = await buildApp({ env });
    const payload = '{"type":"video.asset.ready"';

    const response = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/mux',
      headers: {
        'content-type': 'application/json',
        'mux-signature': signMuxPayload(payload, env.MUX_WEBHOOK_SECRET),
      },
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'MUX_WEBHOOK_BODY_INVALID',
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
      displayName: `Webhook User ${sessionCounter}`,
      email: `webhook-${sessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });

  return session.json().token;
}

function signMuxPayload(payload: string, secret: string) {
  const timestamp = Math.floor(Date.now() / 1_000);
  const digest = createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest('hex');

  return `t=${timestamp},v1=${digest}`;
}
