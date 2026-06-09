import { describe, expect, it } from 'vitest';

import {
  ConfigSchema,
  FeedListResponseSchema,
  FeedResponseSchema,
  HideFeedCreatorResponseSchema,
  ModerationReadinessSchema,
  RegisterEmailSessionRequestSchema,
  SessionTokenResponseSchema,
  UploadListSchema,
} from '../src/index.js';

describe('contracts', () => {
  it('parses the authenticated session token payload', () => {
    const session = SessionTokenResponseSchema.parse({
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

  it('parses finite feed list payloads', () => {
    expect(
      FeedListResponseSchema.parse({
        items: [
          {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            playbackId: 'playback-1',
            playbackUrl: 'https://example.com/video-1.m3u8',
            fallbackPlaybackUrl: 'https://example.com/video-1.mp4',
            posterUrl: 'https://example.com/poster-1.jpg',
            caption: 'A circle clip',
            durationSeconds: 15,
            creator: {
              id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
              displayName: 'circle',
            },
            publishedAt: new Date().toISOString(),
          },
        ],
        emptyReason: null,
      }),
    ).toBeTruthy();
  });

  it('parses hidden creator responses', () => {
    expect(
      HideFeedCreatorResponseSchema.parse({
        creatorId: '83819690-e7c8-4c9e-89f2-c3c33016f428',
        hidden: true,
      }),
    ).toEqual({
      creatorId: '83819690-e7c8-4c9e-89f2-c3c33016f428',
      hidden: true,
    });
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

  it('parses moderation readiness payloads', () => {
    expect(
      ModerationReadinessSchema.parse({
        status: 'degraded',
        uploadProvider: 'stub',
        checks: {
          autoPublishGreenEnabled: false,
          moderationEnabled: true,
          muxCredentialsConfigured: false,
          muxWebhookConfigured: false,
          openaiConfigured: false,
          preflightEnabled: true,
          transcriptEnabled: true,
        },
        capabilities: {
          asyncEvidenceEnrichment: false,
          muxDirectUploads: false,
          muxWebhookIngestion: false,
          preflightImageModeration: false,
          transcriptModeration: false,
        },
        blockers: [
          'openai_api_key_missing',
          'mux_credentials_missing',
          'mux_webhook_secret_missing',
        ],
      }),
    ).toBeTruthy();
  });

  it('parses email registration payloads', () => {
    expect(
      RegisterEmailSessionRequestSchema.parse({
        displayName: 'circle user',
        email: 'circle@example.com',
        password: 'S3cure passphrase!!',
      }),
    ).toBeTruthy();
  });
});
