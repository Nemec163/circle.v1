import { z } from 'zod';

export const ReportStatusSchema = z.enum([
  'open',
  'reviewing',
  'resolved',
  'dismissed',
]);

export const ReportSubmissionRequestSchema = z.object({
  videoAssetId: z.uuid(),
  reason: z.string().trim().min(1),
  details: z.string().trim().max(500).optional(),
});

export const ReportSchema = z.object({
  id: z.uuid(),
  videoAssetId: z.uuid(),
  reason: z.string().trim().min(1),
  status: ReportStatusSchema,
  createdAt: z.iso.datetime(),
});

export const ReportSubmissionResponseSchema = ReportSchema;

export const ModerationReportSchema = z.object({
  id: z.uuid(),
  videoAssetId: z.uuid().nullable(),
  uploadId: z.uuid().nullable(),
  reporterSessionId: z.uuid().nullable(),
  reason: z.string().trim().min(1),
  details: z.string().nullable(),
  status: ReportStatusSchema,
  playbackId: z.string().trim().min(1).nullable(),
  playbackUrl: z.url().nullable(),
  posterUrl: z.url().nullable(),
  createdAt: z.iso.datetime(),
});

export const ModerationReportListSchema = z.object({
  items: z.array(ModerationReportSchema),
  nextCursor: z.string().nullable(),
});

export const ReportResolutionRequestSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
});

export type ReportStatus = z.infer<typeof ReportStatusSchema>;
export type ReportSubmissionRequest = z.infer<
  typeof ReportSubmissionRequestSchema
>;
export type Report = z.infer<typeof ReportSchema>;
export type ReportSubmissionResponse = z.infer<
  typeof ReportSubmissionResponseSchema
>;
export type ModerationReport = z.infer<typeof ModerationReportSchema>;
export type ModerationReportList = z.infer<typeof ModerationReportListSchema>;
export type ReportResolutionRequest = z.infer<
  typeof ReportResolutionRequestSchema
>;
