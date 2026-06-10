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
            autoPublishGreenEnabled: false,
            dailySpendGuardUsd: 25,
            escalationVendor: 'rekognition',
            maxFramesPerUpload: 8,
            moderationEnabled: true,
            preflightEnabled: true,
            primaryVendor: 'openai',
            shadowPublishMode: 'manual',
            transcriptEnabled: true,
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
              message: 'Session token is required',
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

  it('passes a focused upload id to the finite feed endpoint', async () => {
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

    await client.getFeed({
      focusUploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/feed?focusUploadId=0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });

  it('hides feed creators through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          creatorId: '83819690-e7c8-4c9e-89f2-c3c33016f428',
          hidden: true,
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
      client.hideFeedCreator('83819690-e7c8-4c9e-89f2-c3c33016f428'),
    ).resolves.toEqual({
      creatorId: '83819690-e7c8-4c9e-89f2-c3c33016f428',
      hidden: true,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/feed/creators/83819690-e7c8-4c9e-89f2-c3c33016f428/hide',
      expect.objectContaining({
        method: 'POST',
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

  it('submits reports through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
          videoAssetId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
          reason: 'spam',
          status: 'open',
          createdAt: new Date().toISOString(),
        }),
        { status: 201 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.submitReport({
      videoAssetId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      reason: 'spam',
      details: 'Repeated repost.',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/reports',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          videoAssetId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
          reason: 'spam',
          details: 'Repeated repost.',
        }),
      }),
    );
  });

  it('sends upload preflight frames through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          decision: 'manual_allow',
          flaggedFrameCount: 1,
          outcome: 'gray',
          policyVersion: '2026-04-22.phase1',
          reasonCodes: ['visual_review_required:sexual'],
        }),
        { status: 200 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.preflightUpload({
      durationSeconds: 12,
      frames: [
        {
          imageBase64: 'preview-frame',
          mimeType: 'image/jpeg',
          requestedTimeSeconds: 1,
        },
      ],
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/uploads/preflight',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          durationSeconds: 12,
          frames: [
            {
              imageBase64: 'preview-frame',
              mimeType: 'image/jpeg',
              requestedTimeSeconds: 1,
            },
          ],
        }),
      }),
    );
  });

  it('claims a session through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          token: 'y'.repeat(64),
          session: {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            user: {
              id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
              displayName: 'circle user',
              avatarUrl: 'https://example.com/avatar.jpg',
              authProviders: ['google'],
            },
          },
        }),
        { status: 200 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.claimSession({
      provider: 'google',
      idToken: 'provider-id-token',
      profile: {
        displayName: 'circle user',
      },
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/session/claim',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('registers an email session through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          token: 'y'.repeat(64),
          session: {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            user: {
              id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
              displayName: 'circle user',
              avatarUrl: null,
              authProviders: ['password'],
            },
          },
        }),
        { status: 201 },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await client.registerEmailSession({
      displayName: 'circle user',
      email: 'circle@example.com',
      password: 'S3cure passphrase!!',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/session/email/register',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('deletes the current session through the typed client', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await expect(client.deleteSession()).resolves.toBeNull();

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/session',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });

  it('deletes the signed-in account through the typed client', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          accountDeleted: true,
          deletedAt: new Date().toISOString(),
          providerAssetDeletion: 'scheduled',
          reportsDeleted: 1,
          reportsResolved: 2,
          sessionsDeleted: 3,
          uploadsDeleted: 4,
          videosDeleted: 5,
          notificationsDeleted: 6,
          pushTokensDeleted: 7,
        }),
        { status: 200 },
      ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl,
      getSessionToken: () => 'token-123',
    });

    await expect(client.deleteAccount()).resolves.toMatchObject({
      accountDeleted: true,
      providerAssetDeletion: 'scheduled',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3001/v1/account',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      }),
    );
  });
});
