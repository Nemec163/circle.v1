import { describe, expect, it } from 'vitest';

import {
  AnonymousSessionResponseSchema,
  ConfigSchema,
  FeedResponseSchema,
  UploadListSchema,
} from '../src/index.js';

describe('contracts', () => {
  it('parses the anonymous session payload', () => {
    const session = AnonymousSessionResponseSchema.parse({
      token: 'x'.repeat(64),
      session: {
        id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
        createdAt: '2026-04-09T00:00:00.000Z',
        expiresAt: null,
      },
    });

    expect(session.session.id).toBe('0ad0f991-16d5-4c1d-ae68-42d73db1b41f');
  });

  it('allows an intentional empty feed response', () => {
    const feed = FeedResponseSchema.parse({
      item: null,
      emptyReason: 'inventory_empty',
    });

    expect(feed.item).toBeNull();
  });

  it('parses runtime config payloads', () => {
    expect(
      ConfigSchema.parse({
        recording: {
          minDurationSeconds: 1,
          maxDurationSeconds: 30,
          countdownSeconds: 3,
        },
        feed: {
          batchSize: 3,
          prefetchDepth: 1,
          playbackFallbackPolicy: 'mp4-first',
          instrumentation: {
            ttffMetricName: 'ttff_ms',
            rebufferMetricName: 'rebuffer_ms',
          },
        },
        features: {
          uploadsEnabled: true,
          feedEnabled: true,
          notificationsEnabled: true,
          reportingEnabled: true,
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
    ).toBeTruthy();
  });

  it('parses upload list payloads', () => {
    expect(
      UploadListSchema.parse({
        items: [
          {
            uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            status: 'processing',
            moderationStatus: 'under_review',
            playbackUrl: null,
            posterUrl: null,
            failureCode: null,
            failureMessage: null,
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    ).toBeTruthy();
  });
});
