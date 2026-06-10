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

export const UploadDeleteResponseSchema = z.object({
  uploadId: z.uuid(),
  deleted: z.literal(true),
});

export type UploadIntent = z.infer<typeof UploadIntentSchema>;
export type UploadStatus = z.infer<typeof UploadStatusSchema>;
export type UploadList = z.infer<typeof UploadListSchema>;
export type UploadDeleteResponse = z.infer<typeof UploadDeleteResponseSchema>;
export type UploadLifecycleStatus = z.infer<typeof UploadLifecycleStatusSchema>;
export type UploadModerationStatus = z.infer<
  typeof UploadModerationStatusSchema
>;
