import { describe, expect, it } from 'vitest';

import {
  FeedItemSchema,
  NotificationListSchema,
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
        items: [],
        unreadCount: 0,
      }),
    ).toBeTruthy();
  });
});
