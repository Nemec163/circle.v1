import { z } from 'zod';

import { NotificationSchema } from './notification.js';
import {
  UploadLifecycleStatusSchema,
  UploadModerationStatusSchema,
} from './upload.js';

export const RuntimeConfigPatchSchema = z.object({
  uploadsEnabled: z.boolean().optional(),
  feedEnabled: z.boolean().optional(),
  shadowPublishMode: z.string().trim().min(1).optional(),
  playbackFallbackPolicy: z.string().trim().min(1).optional(),
  maintenanceMessage: z.string().nullable().optional(),
});

export const ModerationActionSchema = z.enum(['approve', 'hide', 'reject']);

export const ModerationQueueItemSchema = z.object({
  uploadId: z.uuid(),
  sessionId: z.uuid().nullable(),
  status: UploadLifecycleStatusSchema,
  moderationStatus: UploadModerationStatusSchema,
  visibilityState: z.enum([
    'shadow',
    'eligible',
    'hidden',
    'banned',
    'deleted',
  ]),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  lastReportAt: z.iso.datetime().nullable(),
  reportCount: z.int().nonnegative(),
  latestReportReason: z.string().trim().min(1).nullable(),
  playbackUrl: z.url().nullable(),
  posterUrl: z.url().nullable(),
});

export const ModerationQueueSchema = z.object({
  items: z.array(ModerationQueueItemSchema),
});

export const FeedHealthItemSchema = z.object({
  id: z.uuid(),
  playbackId: z.string().min(1),
  publishedAt: z.iso.datetime(),
});

export const FeedHealthSchema = z.object({
  effectiveInventoryCount: z.int().nonnegative(),
  effectiveInventory: z.array(FeedHealthItemSchema),
  liveInventoryCount: z.int().nonnegative(),
  liveInventory: z.array(FeedHealthItemSchema),
  seedTopUpCount: z.int().nonnegative(),
  seedTopUp: z.array(FeedHealthItemSchema),
  moderation: z.object({
    processingCount: z.int().nonnegative(),
    queueCount: z.int().nonnegative(),
    readyPublishedCount: z.int().nonnegative(),
    readyRejectedCount: z.int().nonnegative(),
    readyUnderReviewCount: z.int().nonnegative(),
    readyWithoutPlaybackCount: z.int().nonnegative(),
  }),
});

export const ModerationActionRequestSchema = z.object({
  action: ModerationActionSchema,
});

export const BroadcastNotificationRequestSchema = z.object({
  title: z.string().trim().min(1),
  body: z.string().trim().min(1),
  deepLink: z.string().trim().min(1).nullable().optional(),
});

export const BroadcastNotificationResponseSchema = z.object({
  deliveredCount: z.int().nonnegative(),
  example: NotificationSchema.nullable(),
});

export type RuntimeConfigPatch = z.infer<typeof RuntimeConfigPatchSchema>;
export type ModerationAction = z.infer<typeof ModerationActionSchema>;
export type ModerationQueueItem = z.infer<typeof ModerationQueueItemSchema>;
export type ModerationQueue = z.infer<typeof ModerationQueueSchema>;
export type FeedHealthItem = z.infer<typeof FeedHealthItemSchema>;
export type FeedHealth = z.infer<typeof FeedHealthSchema>;
export type ModerationActionRequest = z.infer<
  typeof ModerationActionRequestSchema
>;
export type BroadcastNotificationRequest = z.infer<
  typeof BroadcastNotificationRequestSchema
>;
export type BroadcastNotificationResponse = z.infer<
  typeof BroadcastNotificationResponseSchema
>;
