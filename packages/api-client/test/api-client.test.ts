import { describe, expect, it } from 'vitest';

import { ApiClientError, createApiClient } from '../src/index.js';

describe('createApiClient', () => {
  it('validates a successful session response', async () => {
    const client = createApiClient({
      baseUrl: 'https://circle.test',
      transport: async (_request, schema) =>
        schema.parse({
          token: 'x'.repeat(64),
          session: {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: '2026-04-09T00:00:00.000Z',
            expiresAt: null,
          },
        }),
    });

    await expect(client.createAnonymousSession()).resolves.toMatchObject({
      session: {
        id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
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
});
