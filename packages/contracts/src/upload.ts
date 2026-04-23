import { z } from 'zod';

export const UploadLifecycleStatusSchema = z.enum([
  'waiting_for_upload',
  'uploading',
  'processing',
  'ready',
  'failed',
]);

export const UploadModerationStatusSchema = z.enum([
  'under_review',
  'published',
  'rejected',
]);

export const AutoModerationOutcomeSchema = z.enum(['green', 'gray', 'red']);

export const UploadPreflightFrameSchema = z.object({
  imageBase64: z.string().trim().min(1),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  requestedTimeSeconds: z.number().finite().nonnegative(),
});

export const UploadPreflightRequestSchema = z.object({
  durationSeconds: z.number().finite().positive().optional(),
  frames: z.array(UploadPreflightFrameSchema).min(1).max(8),
});

export const UploadPreflightDecisionSchema = z.enum([
  'allow',
  'manual_allow',
  'block',
]);

export const UploadPreflightResultSchema = z.object({
  decision: UploadPreflightDecisionSchema,
  flaggedFrameCount: z.int().nonnegative(),
  outcome: AutoModerationOutcomeSchema,
  policyVersion: z.string().trim().min(1),
  reasonCodes: z.array(z.string().trim().min(1)),
});

export const UploadIntentCreateRequestSchema = z.object({
  preflight: UploadPreflightRequestSchema.optional(),
});

export const UploadIntentSchema = z.object({
  uploadId: z.uuid(),
  uploadUrl: z.url(),
  status: UploadLifecycleStatusSchema,
  maxDurationSeconds: z.int().positive(),
  expiresAt: z.iso.datetime(),
});

export const UploadStatusSchema = z.object({
  uploadId: z.uuid(),
  status: UploadLifecycleStatusSchema,
  moderationStatus: UploadModerationStatusSchema,
  playbackUrl: z.url().nullable(),
  posterUrl: z.url().nullable(),
  failureCode: z.string().trim().min(1).nullable(),
  failureMessage: z.string().trim().min(1).nullable(),
  updatedAt: z.iso.datetime(),
});

export const UploadListSchema = z.object({
  items: z.array(UploadStatusSchema),
});

export type UploadIntent = z.infer<typeof UploadIntentSchema>;
export type UploadStatus = z.infer<typeof UploadStatusSchema>;
export type UploadList = z.infer<typeof UploadListSchema>;
export type UploadLifecycleStatus = z.infer<typeof UploadLifecycleStatusSchema>;
export type UploadModerationStatus = z.infer<
  typeof UploadModerationStatusSchema
>;
export type AutoModerationOutcome = z.infer<typeof AutoModerationOutcomeSchema>;
export type UploadPreflightFrame = z.infer<typeof UploadPreflightFrameSchema>;
export type UploadPreflightRequest = z.infer<
  typeof UploadPreflightRequestSchema
>;
export type UploadPreflightDecision = z.infer<
  typeof UploadPreflightDecisionSchema
>;
export type UploadPreflightResult = z.infer<typeof UploadPreflightResultSchema>;
export type UploadIntentCreateRequest = z.infer<
  typeof UploadIntentCreateRequestSchema
>;
