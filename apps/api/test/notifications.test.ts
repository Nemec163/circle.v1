import { createHmac } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createAppServices } from '../src/services/app-services.js';
import { createInMemoryNotificationService } from '../src/services/notification-service.js';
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

describe('notification routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('lists upload-ready inbox items and marks them as read', async () => {
    const services = createAppServices(env);
    const pushDispatcher = {
      sendNotification: vi.fn().mockResolvedValue(undefined),
    };
    services.notifications = createInMemoryNotificationService({
      pushDispatcher,
      pushTokens: services.pushTokens,
    });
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
    const registerPushToken = await app.inject({
      method: 'POST',
      url: '/v1/push-tokens',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        expoPushToken: 'ExponentPushToken[test-device]',
        platform: 'ios',
      },
    });

    expect(registerPushToken.statusCode).toBe(201);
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

    const webhook = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/mux',
      headers: {
        'content-type': 'application/json',
        'mux-signature': signMuxPayload(payload, env.MUX_WEBHOOK_SECRET),
      },
      payload,
    });

    expect(webhook.statusCode).toBe(202);

    const notifications = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(notifications.statusCode).toBe(200);
    expect(notifications.json()).toMatchObject({
      unreadCount: 1,
      items: [
        {
          type: 'upload_update',
          title: 'Your circle is under review',
          deepLink: `circle://upload/${uploadId}`,
          readAt: null,
        },
      ],
    });

    const notificationId = notifications.json().items[0].id as string;
    const markRead = await app.inject({
      method: 'POST',
      url: `/v1/notifications/${notificationId}/read`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(markRead.statusCode).toBe(200);
    expect(markRead.json()).toMatchObject({
      id: notificationId,
      readAt: expect.any(String),
    });

    const afterRead = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(afterRead.statusCode).toBe(200);
    expect(afterRead.json()).toMatchObject({
      unreadCount: 0,
      items: [
        {
          id: notificationId,
          readAt: expect.any(String),
        },
      ],
    });
    expect(pushDispatcher.sendNotification).toHaveBeenCalledWith({
      body: 'Your upload finished processing and is waiting for moderation.',
      deepLink: `circle://upload/${uploadId}`,
      notificationId: expect.any(String),
      targets: [
        {
          expoPushToken: 'ExponentPushToken[test-device]',
          platform: 'ios',
        },
      ],
      title: 'Your circle is under review',
      type: 'upload_update',
    });
  });

  it('creates the same inbox event when a stub upload becomes ready', async () => {
    let currentTime = Date.parse('2026-04-09T00:00:00.000Z');
    const services = createAppServices(env);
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

    const status = await app.inject({
      method: 'GET',
      url: `/v1/uploads/${uploadId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({
      uploadId,
      status: 'ready',
    });

    const notifications = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(notifications.statusCode).toBe(200);
    expect(notifications.json()).toMatchObject({
      unreadCount: 1,
      items: [
        {
          type: 'upload_update',
          deepLink: `circle://upload/${uploadId}`,
        },
      ],
    });
  });

  it('does not let another session mark a notification as read', async () => {
    const services = createAppServices(env);
    const pushDispatcher = {
      sendNotification: vi.fn().mockResolvedValue(undefined),
    };
    services.notifications = createInMemoryNotificationService({
      pushDispatcher,
      pushTokens: services.pushTokens,
    });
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

    const ownerToken = await createSessionToken(app);
    const attackerToken = await createSessionToken(app);
    const created = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: { authorization: `Bearer ${ownerToken}` },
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

    const webhook = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/mux',
      headers: {
        'content-type': 'application/json',
        'mux-signature': signMuxPayload(payload, env.MUX_WEBHOOK_SECRET),
      },
      payload,
    });

    expect(webhook.statusCode).toBe(202);

    const ownerNotifications = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const notificationId = ownerNotifications.json().items[0].id as string;
    const attack = await app.inject({
      method: 'POST',
      url: `/v1/notifications/${notificationId}/read`,
      headers: { authorization: `Bearer ${attackerToken}` },
    });

    expect(attack.statusCode).toBe(404);
    expect(attack.json()).toMatchObject({
      error: {
        code: 'NOTIFICATION_NOT_FOUND',
      },
    });
  });

  it('creates a failure inbox event when processing errors', async () => {
    const services = createAppServices(env);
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
      type: 'video.asset.errored',
      data: {
        id: 'asset-1',
        upload_id: `mux-upload-${uploadId}`,
        passthrough: uploadId,
        errors: {
          type: 'processing_failed',
          messages: ['Mux could not finish processing the uploaded asset.'],
        },
      },
    });

    const webhook = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/mux',
      headers: {
        'content-type': 'application/json',
        'mux-signature': signMuxPayload(payload, env.MUX_WEBHOOK_SECRET),
      },
      payload,
    });

    expect(webhook.statusCode).toBe(202);

    const notifications = await app.inject({
      method: 'GET',
      url: '/v1/notifications',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(notifications.statusCode).toBe(200);
    expect(notifications.json()).toMatchObject({
      unreadCount: 1,
      items: [
        {
          type: 'upload_update',
          title: 'Your circle needs attention',
          deepLink: `circle://upload/${uploadId}`,
        },
      ],
    });
  });

  it('rejects malformed notification query params and ids', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);

    const invalidList = await app.inject({
      method: 'GET',
      url: '/v1/notifications?limit=0',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(invalidList.statusCode).toBe(400);
    expect(invalidList.json()).toMatchObject({
      error: {
        code: 'NOTIFICATION_LIMIT_INVALID',
      },
    });

    const invalidRead = await app.inject({
      method: 'POST',
      url: '/v1/notifications/not-a-uuid/read',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(invalidRead.statusCode).toBe(400);
    expect(invalidRead.json()).toMatchObject({
      error: {
        code: 'NOTIFICATION_ID_INVALID',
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
      displayName: `Notification User ${sessionCounter}`,
      email: `notification-${sessionCounter}@example.com`,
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
