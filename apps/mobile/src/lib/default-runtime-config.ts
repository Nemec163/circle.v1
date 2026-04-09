import type { Config } from '@circle/contracts';

export const defaultRuntimeConfig: Config = {
  recording: {
    minDurationSeconds: 3,
    maxDurationSeconds: 30,
    countdownSeconds: 3,
  },
  feed: {
    batchSize: 3,
    prefetchDepth: 1,
    playbackFallbackPolicy: 'mp4-first',
    instrumentation: {
      ttffMetricName: 'time_to_first_frame',
      rebufferMetricName: 'rebuffer_rate',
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
    shadowPublishMode: 'manual',
    reportReasons: ['nudity', 'violence', 'spam', 'harassment'],
  },
  copy: {
    moderationNotice: 'Uploads may stay visible to you while under review.',
    maintenanceMessage: null,
  },
  minimumAppVersion: '1.0.0',
  updatedAt: new Date(0).toISOString(),
};
