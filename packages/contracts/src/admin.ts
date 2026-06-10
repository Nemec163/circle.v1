import { z } from 'zod';

import { NotificationSchema } from './notification.js';
import {
  AutoModerationOutcomeSchema,
  UploadLifecycleStatusSchema,
  UploadModerationStatusSchema,
} from './upload.js';

export const RuntimeConfigPatchSchema = z.object({
  uploadsEnabled: z.boolean().optional(),
  feedEnabled: z.boolean().optional(),
  shadowPublishMode: z.string().trim().min(1).optional(),
  playbackFallbackPolicy: z.string().trim().min(1).optional(),
  maintenanceMessage: z.string().nullable().optional(),
  moderationEnabled: z.boolean().optional(),
  moderationPreflightEnabled: z.boolean().optional(),
  moderationAutoPublishGreenEnabled: z.boolean().optional(),
  moderationTranscriptEnabled: z.boolean().optional(),
  moderationPrimaryVendor: z.string().trim().min(1).optional(),
  moderationEscalationVendor: z.string().trim().min(1).optional(),
  moderationMaxFramesPerUpload: z.int().positive().max(16).optional(),
  moderationDailySpendGuardUsd: z.number().nonnegative().optional(),
});

export const ModerationActionSchema = z.enum(['approve', 'hide', 'reject']);

export const ModerationRunStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
]);

export const ModerationTranscriptStatusSchema = z.enum([
  'completed',
  'disabled',
  'failed',
  'pending',
  'skipped',
]);

export const ModerationLabelSchema = z.object({
  flagged: z.boolean(),
  key: z.string().trim().min(1),
  score: z.number().min(0).max(1),
});

export const ModerationEvidenceFrameSchema = z.object({
  actualTimeSeconds: z.number().finite().nonnegative().nullable(),
  labels: z.array(ModerationLabelSchema),
  requestedTimeSeconds: z.number().finite().nonnegative(),
  thumbnailUrl: z.url(),
});

export const ModerationTranscriptFlagSchema = z.object({
  excerpt: z.string().trim().min(1).nullable(),
  flagged: z.boolean(),
  key: z.string().trim().min(1),
  score: z.number().min(0).max(1),
});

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
  autoOutcome: AutoModerationOutcomeSchema.nullable(),
  autoOutcomeUpdatedAt: z.iso.datetime().nullable(),
  hasAutomatedEvidence: z.boolean(),
  policyVersion: z.string().trim().min(1).nullable(),
  latestRunStatus: ModerationRunStatusSchema.nullable(),
  riskReasons: z.array(z.string().trim().min(1)),
  transcriptStatus: ModerationTranscriptStatusSchema,
  visualLabels: z.array(ModerationLabelSchema),
});

export const ModerationQueueSchema = z.object({
  items: z.array(ModerationQueueItemSchema),
  nextCursor: z.string().trim().min(1).nullable(),
});

export const ModerationUploadDetailSchema = ModerationQueueItemSchema.extend({
  evidenceFrames: z.array(ModerationEvidenceFrameSchema),
  lastModerationCompletedAt: z.iso.datetime().nullable(),
  policyVersion: z.string().trim().min(1).nullable(),
  primaryVendor: z.string().trim().min(1).nullable(),
  transcriptFlags: z.array(ModerationTranscriptFlagSchema),
});

export const FeedHealthItemSchema = z.object({
  id: z.uuid(),
  playbackId: z.string().min(1),
  publishedAt: z.iso.datetime(),
});

export const FeedHealthSchema = z.object({
  liveInventoryCount: z.int().nonnegative(),
  liveInventory: z.array(FeedHealthItemSchema),
  moderation: z.object({
    processingCount: z.int().nonnegative(),
    queueCount: z.int().nonnegative(),
    readyPublishedCount: z.int().nonnegative(),
    readyRejectedCount: z.int().nonnegative(),
    readyUnderReviewCount: z.int().nonnegative(),
    readyWithoutPlaybackCount: z.int().nonnegative(),
  }),
});

export const ModerationStatsSchema = z.object({
  totalRuns: z.int().nonnegative(),
  runsByOutcome: z.object({
    green: z.int().nonnegative(),
    gray: z.int().nonnegative(),
    red: z.int().nonnegative(),
  }),
  decidedByModerator: z.int().nonnegative(),
  greenDecisions: z.int().nonnegative(),
  greenOverturns: z.int().nonnegative(),
  greenOverturnRate: z.number().nonnegative().max(1).nullable(),
  grayApprovals: z.int().nonnegative(),
  autoPublished: z.int().nonnegative(),
});

export const ModerationCalibrationDecisionSchema = z.object({
  action: ModerationActionSchema,
  actorId: z.string().trim().min(1),
  decidedAt: z.iso.datetime(),
});

export const ModerationCalibrationRunSchema = z.object({
  runId: z.uuid(),
  uploadId: z.uuid(),
  videoAssetId: z.uuid().nullable(),
  completedAt: z.iso.datetime(),
  outcome: AutoModerationOutcomeSchema,
  policyVersion: z.string().trim().min(1).nullable(),
  moderatorDecision: ModerationCalibrationDecisionSchema.nullable(),
  greenOverturned: z.boolean().nullable(),
  riskReasons: z.array(z.string().trim().min(1)),
  transcriptStatus: ModerationTranscriptStatusSchema,
});

export const ModerationCalibrationRunListSchema = z.object({
  items: z.array(ModerationCalibrationRunSchema),
  nextCursor: z.string().trim().min(1).nullable(),
});

export const ModerationReadinessSchema = z.object({
  status: z.enum(['ready', 'degraded', 'disabled']),
  uploadProvider: z.enum(['mux', 'stub']),
  checks: z.object({
    autoPublishGreenEnabled: z.boolean(),
    moderationEnabled: z.boolean(),
    muxCredentialsConfigured: z.boolean(),
    muxWebhookConfigured: z.boolean(),
    openaiConfigured: z.boolean(),
    preflightEnabled: z.boolean(),
    transcriptEnabled: z.boolean(),
  }),
  capabilities: z.object({
    asyncEvidenceEnrichment: z.boolean(),
    muxDirectUploads: z.boolean(),
    muxWebhookIngestion: z.boolean(),
    preflightImageModeration: z.boolean(),
    transcriptModeration: z.boolean(),
  }),
  blockers: z.array(z.string().trim().min(1)),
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
export type ModerationRunStatus = z.infer<typeof ModerationRunStatusSchema>;
export type ModerationTranscriptStatus = z.infer<
  typeof ModerationTranscriptStatusSchema
>;
export type ModerationLabel = z.infer<typeof ModerationLabelSchema>;
export type ModerationEvidenceFrame = z.infer<
  typeof ModerationEvidenceFrameSchema
>;
export type ModerationTranscriptFlag = z.infer<
  typeof ModerationTranscriptFlagSchema
>;
export type ModerationQueueItem = z.infer<typeof ModerationQueueItemSchema>;
export type ModerationQueue = z.infer<typeof ModerationQueueSchema>;
export type ModerationUploadDetail = z.infer<
  typeof ModerationUploadDetailSchema
>;
export type FeedHealthItem = z.infer<typeof FeedHealthItemSchema>;
export type FeedHealth = z.infer<typeof FeedHealthSchema>;
export type ModerationStats = z.infer<typeof ModerationStatsSchema>;
export type ModerationCalibrationDecision = z.infer<
  typeof ModerationCalibrationDecisionSchema
>;
export type ModerationCalibrationRun = z.infer<
  typeof ModerationCalibrationRunSchema
>;
export type ModerationCalibrationRunList = z.infer<
  typeof ModerationCalibrationRunListSchema
>;
export type ModerationReadiness = z.infer<typeof ModerationReadinessSchema>;
export type ModerationActionRequest = z.infer<
  typeof ModerationActionRequestSchema
>;
export type BroadcastNotificationRequest = z.infer<
  typeof BroadcastNotificationRequestSchema
>;
export type BroadcastNotificationResponse = z.infer<
  typeof BroadcastNotificationResponseSchema
>;
