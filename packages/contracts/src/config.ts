import { z } from 'zod';

export const ConfigSchema = z.object({
  recording: z.object({
    minDurationSeconds: z.int().nonnegative(),
    maxDurationSeconds: z.int().positive(),
    countdownSeconds: z.int().nonnegative(),
  }),
  feed: z.object({
    batchSize: z.int().positive(),
    prefetchDepth: z.int().nonnegative(),
    playbackFallbackPolicy: z.string().trim().min(1),
    instrumentation: z.object({
      ttffMetricName: z.string().trim().min(1),
      rebufferMetricName: z.string().trim().min(1),
    }),
  }),
  features: z.object({
    uploadsEnabled: z.boolean(),
    feedEnabled: z.boolean(),
    notificationsEnabled: z.boolean(),
    reportingEnabled: z.boolean(),
    mp4FallbackEnabled: z.boolean(),
  }),
  moderation: z.object({
    autoPublishGreenEnabled: z.boolean(),
    dailySpendGuardUsd: z.number().nonnegative(),
    escalationVendor: z.string().trim().min(1),
    maxFramesPerUpload: z.int().positive().max(16),
    moderationEnabled: z.boolean(),
    preflightEnabled: z.boolean(),
    primaryVendor: z.string().trim().min(1),
    shadowPublishMode: z.string().trim().min(1),
    transcriptEnabled: z.boolean(),
    reportReasons: z.array(z.string().trim().min(1)),
  }),
  copy: z.object({
    moderationNotice: z.string(),
    maintenanceMessage: z.string().nullable(),
  }),
  minimumAppVersion: z.string().trim().min(1),
  updatedAt: z.iso.datetime(),
});

export type Config = z.infer<typeof ConfigSchema>;
