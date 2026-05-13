import type { Config } from '@circle/contracts';

export const defaultRuntimeConfig: Config = {
  recording: {
    minDurationSeconds: 3,
    maxDurationSeconds: 15,
    countdownSeconds: 0,
  },
  feed: {
    batchSize: 3,
    prefetchDepth: 1,
    playbackFallbackPolicy: 'hls-only',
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
    mp4FallbackEnabled: false,
  },
  moderation: {
    autoPublishGreenEnabled: false,
    dailySpendGuardUsd: 25,
    escalationVendor: 'rekognition',
    maxFramesPerUpload: 8,
    moderationEnabled: true,
    preflightEnabled: true,
    primaryVendor: 'openai',
    shadowPublishMode: 'manual',
    transcriptEnabled: true,
    reportReasons: ['nudity', 'violence', 'spam', 'harassment'],
  },
  copy: {
    moderationNotice: 'Uploads may stay visible to you while under review.',
    maintenanceMessage: null,
  },
  minimumAppVersion: '1.0.0',
  updatedAt: new Date(0).toISOString(),
};
