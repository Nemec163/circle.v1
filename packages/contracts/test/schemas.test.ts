import { describe, expect, it } from 'vitest';

import {
  BroadcastNotificationResponseSchema,
  FeedItemSchema,
  ModerationQueueSchema,
  NotificationListSchema,
  PushTokenRegistrationResponseSchema,
  RuntimeConfigPatchSchema,
  UploadStatusSchema,
} from '../src/index.js';

describe('schema modules', () => {
  it('parses feed items', () => {
    expect(
      FeedItemSchema.parse({
        id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
        playbackId: 'playback_1',
        playbackUrl: 'https://example.com/video.mp4',
        fallbackPlaybackUrl: 'https://example.com/video.mp4',
        posterUrl: 'https://example.com/poster.jpg',
        caption: 'A seeded clip',
        durationSeconds: 15,
        creator: {
          id: '0ad0f991-16d5-4c1d-ae68-42d73db1b420',
          displayName: 'seed',
        },
        publishedAt: new Date().toISOString(),
      }),
    ).toBeTruthy();
  });

  it('parses upload status payloads', () => {
    expect(
      UploadStatusSchema.parse({
        uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
        status: 'processing',
        moderationStatus: 'under_review',
        playbackUrl: null,
        posterUrl: null,
        failureCode: null,
        failureMessage: null,
        updatedAt: new Date().toISOString(),
      }),
    ).toBeTruthy();
  });

  it('parses notification list payloads', () => {
    expect(
      NotificationListSchema.parse({
        items: [
          {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            type: 'upload_update',
            title: 'Your circle is under review',
            body: 'Your upload finished processing and is waiting for moderation.',
            deepLink: 'circle://upload/0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            createdAt: new Date().toISOString(),
            readAt: null,
          },
        ],
        unreadCount: 1,
      }),
    ).toBeTruthy();
  });

  it('parses push token registration responses', () => {
    expect(
      PushTokenRegistrationResponseSchema.parse({
        registered: true,
      }),
    ).toBeTruthy();
  });

  it('parses moderation queue payloads', () => {
    expect(
      ModerationQueueSchema.parse({
        items: [
          {
            uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            sessionId: '0ad0f991-16d5-4c1d-ae68-42d73db1b420',
            status: 'ready',
            moderationStatus: 'under_review',
            visibilityState: 'shadow',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            lastReportAt: null,
            reportCount: 0,
            latestReportReason: null,
            playbackUrl: null,
            posterUrl: null,
          },
        ],
      }),
    ).toBeTruthy();
  });

  it('parses runtime config patch payloads', () => {
    expect(
      RuntimeConfigPatchSchema.parse({
        uploadsEnabled: false,
        playbackFallbackPolicy: 'poster-only',
      }),
    ).toEqual({
      uploadsEnabled: false,
      playbackFallbackPolicy: 'poster-only',
    });
  });

  it('parses product broadcast responses', () => {
    expect(
      BroadcastNotificationResponseSchema.parse({
        deliveredCount: 2,
        example: {
          id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
          type: 'product_broadcast',
          title: 'Circle update',
          body: 'We paused uploads for maintenance.',
          deepLink: 'circle://notifications',
          createdAt: new Date().toISOString(),
          readAt: null,
        },
      }),
    ).toBeTruthy();
  });
});
