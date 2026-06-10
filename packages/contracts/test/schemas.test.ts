import { describe, expect, it } from 'vitest';

import {
  BroadcastNotificationResponseSchema,
  FeedHealthSchema,
  ModerationActionRequestSchema,
  ModerationCalibrationRunListSchema,
  ModerationStatsSchema,
  FeedItemSchema,
  ModerationQueueSchema,
  ModerationUploadDetailSchema,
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
        viewerContext: {
          moderationStatus: 'published',
          relation: 'own_upload',
          uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b430',
        },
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

  it('parses moderation stats with green decision denominator', () => {
    expect(
      ModerationStatsSchema.parse({
        totalRuns: 120,
        runsByOutcome: {
          green: 80,
          gray: 30,
          red: 10,
        },
        decidedByModerator: 70,
        greenDecisions: 50,
        greenOverturns: 2,
        greenOverturnRate: 0.04,
        grayApprovals: 12,
        autoPublished: 0,
      }),
    ).toBeTruthy();
  });

  it('parses moderation calibration run lists', () => {
    expect(
      ModerationCalibrationRunListSchema.parse({
        items: [
          {
            runId: '0ad0f991-16d5-4c1d-ae68-42d73db1b440',
            uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            videoAssetId: '0ad0f991-16d5-4c1d-ae68-42d73db1b450',
            completedAt: new Date().toISOString(),
            outcome: 'green',
            policyVersion: 'mvp-2026-06',
            moderatorDecision: {
              action: 'hide',
              actorId: 'moderator@circle.test',
              decidedAt: new Date().toISOString(),
            },
            greenOverturned: true,
            riskReasons: ['manual_review'],
            transcriptStatus: 'completed',
          },
        ],
        nextCursor: null,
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
            autoOutcome: null,
            autoOutcomeUpdatedAt: null,
            hasAutomatedEvidence: false,
            policyVersion: null,
            latestRunStatus: null,
            riskReasons: [],
            transcriptStatus: 'skipped',
            visualLabels: [],
          },
        ],
        nextCursor: null,
      }),
    ).toBeTruthy();
  });

  it('parses moderation upload detail payloads', () => {
    expect(
      ModerationUploadDetailSchema.parse({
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
        playbackUrl: 'https://example.com/video.m3u8',
        posterUrl: 'https://example.com/poster.jpg',
        autoOutcome: 'gray',
        autoOutcomeUpdatedAt: new Date().toISOString(),
        hasAutomatedEvidence: true,
        policyVersion: '2026-04-22.phase1',
        latestRunStatus: 'completed',
        riskReasons: ['visual_review_required:sexual'],
        transcriptStatus: 'pending',
        visualLabels: [
          {
            flagged: true,
            key: 'sexual',
            score: 0.76,
          },
        ],
        evidenceFrames: [
          {
            actualTimeSeconds: 1,
            labels: [
              {
                flagged: true,
                key: 'sexual',
                score: 0.76,
              },
            ],
            requestedTimeSeconds: 1,
            thumbnailUrl: 'https://example.com/frame.jpg',
          },
        ],
        lastModerationCompletedAt: new Date().toISOString(),
        primaryVendor: 'openai',
        transcriptFlags: [],
      }),
    ).toBeTruthy();
  });

  it('parses moderation feed health payloads', () => {
    expect(
      FeedHealthSchema.parse({
        liveInventoryCount: 1,
        liveInventory: [
          {
            id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
            playbackId: 'playback-1',
            publishedAt: new Date().toISOString(),
          },
        ],
        moderation: {
          processingCount: 1,
          queueCount: 2,
          readyPublishedCount: 1,
          readyRejectedCount: 0,
          readyUnderReviewCount: 1,
          readyWithoutPlaybackCount: 0,
        },
      }),
    ).toBeTruthy();
  });

  it('parses moderation action requests', () => {
    expect(
      ModerationActionRequestSchema.parse({
        action: 'approve',
      }),
    ).toEqual({
      action: 'approve',
    });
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
