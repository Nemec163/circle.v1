import { describe, expect, it, vi } from 'vitest';

import { ApiClientError, createApiClient } from '../src/index.js';

describe('api client transport', () => {
  it('adds bearer auth when a session token is available', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          recording: {
            minDurationSeconds: 3,
            maxDurationSeconds: 30,
            countdownSeconds: 3,
          },
          feed: {
            batchSize: 3,
            prefetchDepth: 1,
            playbackFallbackPolicy: 'mp4-first',
            instrumentation: {
              ttffMetricName: 'time_to_first_frame',
              rebufferMetricName: 'rebuffer_rate',
            },
          },
          features: {
            uploadsEnabled: true,
            notificationsEnabled: true,
            reportingEnabled: true,
            feedEnabled: true,
            mp4FallbackEnabled: true,
          },
          moderation: {
            shadowPublishMode: 'manual',
            reportReasons: ['spam'],
          },
          copy: {
            moderationNotice:
              'Uploads may stay visible to you while under review.',
            maintenanceMessage: null,
          },
          minimumAppVersion: '1.0.0',
          updatedAt: new Date().toISOString(),
        }),
        { status: 200 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001/',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.getConfig();

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/config',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });

  it('throws ApiClientError for structured error envelopes', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'missing_session',
              message: 'Anonymous session token is required',
              retryable: false,
            },
          }),
          { status: 401 },
        ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
    });

    const error = await client.getNextFeed().catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({
      name: 'ApiClientError',
      status: 401,
    });
  });

  it('requests the finite feed endpoint through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          emptyReason: 'inventory_empty',
        }),
        { status: 200 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.getFeed();

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/feed',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });

  it('marks notifications as read through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
          type: 'upload_update',
          title: 'Your circle is under review',
          body: 'Your upload finished processing and is waiting for moderation.',
          deepLink: 'circle://upload/0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
          createdAt: new Date().toISOString(),
          readAt: new Date().toISOString(),
        }),
        { status: 200 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.markNotificationRead('0ad0f991-16d5-4c1d-ae68-42d73db1b41f');

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/notifications/0ad0f991-16d5-4c1d-ae68-42d73db1b41f/read',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });

  it('deletes uploads through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
          deleted: true,
        }),
        { status: 200 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await expect(
      client.deleteUpload('0ad0f991-16d5-4c1d-ae68-42d73db1b41f'),
    ).resolves.toMatchObject({
      deleted: true,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/uploads/0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });

  it('registers push tokens through the typed client', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ registered: true }), { status: 201 }),
      );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.registerPushToken({
      expoPushToken: 'ExponentPushToken[test-device]',
      platform: 'ios',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/push-tokens',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          expoPushToken: 'ExponentPushToken[test-device]',
          platform: 'ios',
        }),
      }),
    );
  });
});
