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
});
