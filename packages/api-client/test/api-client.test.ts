import { describe, expect, it } from 'vitest';

import { ApiClientError, createApiClient } from '../src/index.js';

describe('createApiClient', () => {
  it('validates a successful email registration session response', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          token: 'x'.repeat(64),
          session: {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: '2026-04-09T00:00:00.000Z',
            expiresAt: null,
            user: {
              id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
              displayName: 'circle user',
              avatarUrl: null,
              authProviders: ['password'],
            },
          },
        }),
    });

    await expect(
      client.registerEmailSession({
        displayName: 'circle user',
        email: 'circle@example.com',
        password: 'S3cure passphrase!!',
      }),
    ).resolves.toMatchObject({
      session: {
        id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      },
    });
  });

  it('validates claim session responses', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          token: 'z'.repeat(64),
          session: {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: '2026-04-09T00:00:00.000Z',
            expiresAt: '2026-05-09T00:00:00.000Z',
            user: {
              id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
              displayName: 'circle user',
              avatarUrl: 'https://example.com/avatar.jpg',
              authProviders: ['apple', 'google'],
            },
          },
        }),
    });

    await expect(
      client.claimSession({
        provider: 'apple',
        authorizationCode: 'apple-auth-code',
        idToken: 'apple-id-token',
        nonce: 'nonce-123',
      }),
    ).resolves.toMatchObject({
      session: {
        user: {
          authProviders: ['apple', 'google'],
        },
      },
    });
  });

  it('validates email session auth responses', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          token: 'q'.repeat(64),
          session: {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: '2026-04-09T00:00:00.000Z',
            expiresAt: '2026-05-09T00:00:00.000Z',
            user: {
              id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
              displayName: 'circle user',
              avatarUrl: null,
              authProviders: ['password'],
            },
          },
        }),
    });

    await expect(
      client.registerEmailSession({
        displayName: 'circle user',
        email: 'circle@example.com',
        password: 'S3cure passphrase!!',
      }),
    ).resolves.toMatchObject({
      session: {
        user: {
          authProviders: ['password'],
        },
      },
    });
  });

  it('surfaces typed API errors from the default transport contract', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async () => {
        throw new ApiClientError('Upload failed', 422, {
          error: {
            code: 'upload_invalid',
            message: 'Upload failed',
            retryable: false,
          },
        });
      },
    });

    await expect(client.createUploadIntent()).rejects.toMatchObject({
      status: 422,
      envelope: {
        error: {
          code: 'upload_invalid',
        },
      },
    });
  });

  it('validates upload list responses', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          items: [
            {
              uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
              status: 'waiting_for_upload',
              moderationStatus: 'under_review',
              playbackUrl: null,
              posterUrl: null,
              failureCode: null,
              failureMessage: null,
              updatedAt: '2026-04-09T00:00:00.000Z',
            },
          ],
        }),
    });

    await expect(client.listUploads()).resolves.toMatchObject({
      items: [
        {
          status: 'waiting_for_upload',
        },
      ],
    });
  });

  it('validates finite feed list responses', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          items: [
            {
              id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
              playbackId: 'playback-1',
              playbackUrl: 'https://example.com/video-1.m3u8',
              fallbackPlaybackUrl: 'https://example.com/video-1.mp4',
              posterUrl: 'https://example.com/poster-1.jpg',
              caption: 'Finite feed item',
              durationSeconds: 15,
              creator: {
                id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
                displayName: 'circle',
              },
              publishedAt: '2026-04-09T00:00:00.000Z',
            },
          ],
          emptyReason: null,
        }),
    });

    await expect(client.getFeed()).resolves.toMatchObject({
      items: [expect.objectContaining({ playbackId: 'playback-1' })],
    });
  });

  it('validates upload preflight responses', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          decision: 'manual_allow',
          flaggedFrameCount: 1,
          outcome: 'gray',
          policyVersion: '2026-04-22.phase1',
          reasonCodes: ['visual_review_required:sexual'],
        }),
    });

    await expect(
      client.preflightUpload({
        durationSeconds: 12,
        frames: [
          {
            imageBase64: 'preview-frame',
            mimeType: 'image/jpeg',
            requestedTimeSeconds: 1,
          },
        ],
      }),
    ).resolves.toMatchObject({
      decision: 'manual_allow',
      outcome: 'gray',
    });
  });
});
