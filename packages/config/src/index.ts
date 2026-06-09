import { Redis } from 'ioredis';
import type { Config } from '@circle/contracts';
import { z } from 'zod';

const booleanish = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((value) => {
      if (!value) {
        return fallback;
      }

      return value === 'true' || value === '1';
    });

const numberish = (fallback: number) =>
  z
    .string()
    .optional()
    .transform((value) => {
      if (!value) {
        return fallback;
      }

      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : fallback;
    });

const nodeEnvSchema = z
  .enum(['development', 'test', 'production'])
  .default('development');

function validateMuxCredentials(
  env: {
    MUX_TOKEN_ID: string;
    MUX_TOKEN_SECRET: string;
    NODE_ENV: 'development' | 'test' | 'production';
  },
  ctx: z.RefinementCtx,
) {
  const hasTokenId = env.MUX_TOKEN_ID.trim().length > 0;
  const hasTokenSecret = env.MUX_TOKEN_SECRET.trim().length > 0;

  if (hasTokenId !== hasTokenSecret) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'MUX_TOKEN_ID and MUX_TOKEN_SECRET must be configured together.',
      path: hasTokenId ? ['MUX_TOKEN_SECRET'] : ['MUX_TOKEN_ID'],
    });
  }

  if (env.NODE_ENV === 'production' && (!hasTokenId || !hasTokenSecret)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Mux credentials are required in production.',
      path: ['MUX_TOKEN_ID'],
    });
  }
}

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    API_HOST: z.string().default('0.0.0.0'),
    API_PORT: numberish(3001),
    API_BASE_URL: z.string().url().default('http://localhost:3001'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000,http://localhost:8081'),
    DATABASE_URL: z
      .string()
      .url()
      .default('postgresql://postgres:postgres@localhost:5432/circle'),
    DATABASE_POOL_IDLE_TIMEOUT_MS: numberish(30_000),
    DATABASE_POOL_MAX: numberish(4),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    REDIS_CACHE_URL: z.string().optional().default(''),
    REDIS_QUEUE_URL: z.string().optional().default(''),
    REDIS_RATE_LIMIT_URL: z.string().optional().default(''),
    MUX_TOKEN_ID: z.string().optional().default(''),
    MUX_TOKEN_SECRET: z.string().optional().default(''),
    MUX_WEBHOOK_SECRET: z.string().optional().default(''),
    OPENAI_API_KEY: z.string().optional().default(''),
    SENTRY_DSN: z.string().optional().default(''),
    ADMIN_SESSION_SECRET: z.string().default(''),
    ADMIN_ALLOWED_GOOGLE_DOMAIN: z.string().optional().default(''),
    ADMIN_ALLOWED_EMAILS: z.string().optional().default(''),
    GOOGLE_CLIENT_ID: z.string().optional().default(''),
    GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
    GOOGLE_AUTH_CLIENT_IDS: z.string().optional().default(''),
    APPLE_AUTH_AUDIENCES: z
      .string()
      .optional()
      .default('com.nmc.circle,com.nmc.circle.qa,com.nmc.circle.dev'),
    RUNTIME_MAX_RECORDING_DURATION_SECONDS: numberish(15),
    RUNTIME_COUNTDOWN_SECONDS: numberish(0),
    RUNTIME_MAX_UPLOAD_SIZE_MB: numberish(200),
    RUNTIME_FEED_BATCH_SIZE: numberish(3),
    RUNTIME_PREFETCH_DEPTH: numberish(1),
    RUNTIME_UPLOADS_ENABLED: booleanish(true),
    RUNTIME_NOTIFICATIONS_ENABLED: booleanish(true),
    RUNTIME_REPORTING_ENABLED: booleanish(true),
    RUNTIME_FEED_ENABLED: booleanish(true),
    RUNTIME_SHADOW_PUBLISH_MODE: z.string().default('manual'),
    RUNTIME_PLAYBACK_FALLBACK_POLICY: z.string().default('hls-only'),
    RUNTIME_MODERATION_NOTICE: z
      .string()
      .default('Uploads may stay visible to you while under review.'),
    RUNTIME_MODERATION_ENABLED: booleanish(true),
    RUNTIME_MODERATION_PREFLIGHT_ENABLED: booleanish(true),
    RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED: booleanish(false),
    RUNTIME_MODERATION_TRANSCRIPT_ENABLED: booleanish(true),
    RUNTIME_MODERATION_PRIMARY_VENDOR: z.string().default('openai'),
    RUNTIME_MODERATION_ESCALATION_VENDOR: z.string().default('rekognition'),
    RUNTIME_MODERATION_MAX_FRAMES_PER_UPLOAD: numberish(8),
    RUNTIME_MODERATION_DAILY_SPEND_GUARD_USD: numberish(25),
    RUNTIME_MAINTENANCE_BANNER_TEXT: z.string().optional().default(''),
    RUNTIME_MINIMUM_APP_VERSION: z.string().default('1.0.0'),
    RUNTIME_FEATURE_FLAGS: z.string().default('videoFallback,shadowUploads'),
    SEED_VIDEO_ONE_URL: z.string().url().optional(),
    SEED_VIDEO_ONE_POSTER_URL: z.string().url().optional(),
    SEED_VIDEO_TWO_URL: z.string().url().optional(),
    SEED_VIDEO_TWO_POSTER_URL: z.string().url().optional(),
    SEED_VIDEO_THREE_URL: z.string().url().optional(),
    SEED_VIDEO_THREE_POSTER_URL: z.string().url().optional(),
  })
  .superRefine((env, ctx) => {
    validateMuxCredentials(env, ctx);
  });

export const workerEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    REDIS_QUEUE_URL: z.string().optional().default(''),
    DATABASE_URL: z
      .string()
      .url()
      .default('postgresql://postgres:postgres@localhost:5432/circle'),
    DATABASE_POOL_IDLE_TIMEOUT_MS: numberish(30_000),
    DATABASE_POOL_MAX: numberish(4),
    MUX_TOKEN_ID: z.string().optional().default(''),
    MUX_TOKEN_SECRET: z.string().optional().default(''),
    OPENAI_API_KEY: z.string().optional().default(''),
    SENTRY_DSN: z.string().optional().default(''),
    WORKER_CONCURRENCY: numberish(4),
    WORKER_LOCK_DURATION_MS: numberish(120_000),
    WORKER_MAX_STALLED_COUNT: numberish(1),
    WORKER_MODERATION_JOB_TIMEOUT_MS: numberish(300_000),
    WORKER_MODERATION_REQUEST_TIMEOUT_MS: numberish(60_000),
    WORKER_MODERATION_TRANSCRIPTION_COST_ESTIMATE_USD: numberish(0.003),
    WORKER_RETENTION_CLEANUP_INTERVAL_MS: numberish(6 * 60 * 60 * 1_000),
    WORKER_RETENTION_CLEANUP_LIMIT: numberish(500),
    WORKER_HARD_DELETE_RETENTION_DAYS: numberish(30),
    WORKER_RECOVERY_SCAN_LIMIT: numberish(250),
    RUNTIME_MODERATION_ENABLED: booleanish(true),
    RUNTIME_MODERATION_PREFLIGHT_ENABLED: booleanish(true),
    RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED: booleanish(false),
    RUNTIME_MODERATION_TRANSCRIPT_ENABLED: booleanish(true),
    RUNTIME_MODERATION_PRIMARY_VENDOR: z.string().default('openai'),
    RUNTIME_MODERATION_ESCALATION_VENDOR: z.string().default('rekognition'),
    RUNTIME_MODERATION_MAX_FRAMES_PER_UPLOAD: numberish(8),
    RUNTIME_MODERATION_DAILY_SPEND_GUARD_USD: numberish(25),
  })
  .superRefine((env, ctx) => {
    validateMuxCredentials(env, ctx);
  });

export const adminEnvSchema = z.object({
  NEXT_PUBLIC_API_BASE_URL: z.string().url().default('http://localhost:3001'),
  ADMIN_API_BASE_URL: z
    .string()
    .url()
    .optional()
    .default('http://localhost:3001'),
  ADMIN_AUTH_MODE: z.enum(['stub', 'oauth']).default('stub'),
  ADMIN_ALLOW_PUBLIC_STUB_AUTH: booleanish(false),
  ADMIN_PUBLIC_BASE_URL: z
    .string()
    .url()
    .optional()
    .default('http://localhost:3000'),
});

export const mobileEnvSchema = z.object({
  APP_VARIANT: z
    .enum(['development', 'qa', 'production'])
    .default('development'),
  EXPO_PUBLIC_API_BASE_URL: z.string().url().default('http://localhost:3001'),
  EXPO_PUBLIC_EAS_PROJECT_ID: z.string().optional().default(''),
  EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS: booleanish(false),
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: z.string().optional().default(''),
  EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME: z.string().optional().default(''),
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: z.string().optional().default(''),
  EXPO_PUBLIC_SENTRY_DSN: z.string().optional().default(''),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;
export type WorkerEnv = z.infer<typeof workerEnvSchema>;
export type AdminEnv = z.infer<typeof adminEnvSchema>;
export type MobileEnv = z.infer<typeof mobileEnvSchema>;

export function loadApiEnv(
  source: Record<string, string | undefined> = process.env,
): ApiEnv {
  return apiEnvSchema.parse(source);
}

export function loadWorkerEnv(
  source: Record<string, string | undefined> = process.env,
): WorkerEnv {
  return workerEnvSchema.parse(source);
}

export function loadAdminEnv(
  source: Record<string, string | undefined> = process.env,
): AdminEnv {
  return adminEnvSchema.parse(source);
}

export function loadMobileEnv(
  source: Record<string, string | undefined> = process.env,
): MobileEnv {
  return mobileEnvSchema.parse(source);
}

export function buildRuntimeConfig(env: ApiEnv): Config {
  return {
    recording: {
      minDurationSeconds: 1,
      maxDurationSeconds: env.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
      countdownSeconds: env.RUNTIME_COUNTDOWN_SECONDS,
    },
    feed: {
      batchSize: env.RUNTIME_FEED_BATCH_SIZE,
      prefetchDepth: env.RUNTIME_PREFETCH_DEPTH,
      playbackFallbackPolicy: env.RUNTIME_PLAYBACK_FALLBACK_POLICY,
      instrumentation: {
        ttffMetricName: 'time_to_first_frame',
        rebufferMetricName: 'rebuffer_rate',
      },
    },
    features: {
      uploadsEnabled: env.RUNTIME_UPLOADS_ENABLED,
      notificationsEnabled: env.RUNTIME_NOTIFICATIONS_ENABLED,
      reportingEnabled: env.RUNTIME_REPORTING_ENABLED,
      feedEnabled: env.RUNTIME_FEED_ENABLED,
      mp4FallbackEnabled: env.RUNTIME_PLAYBACK_FALLBACK_POLICY.includes('mp4'),
    },
    moderation: {
      autoPublishGreenEnabled:
        env.RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED,
      dailySpendGuardUsd: env.RUNTIME_MODERATION_DAILY_SPEND_GUARD_USD,
      escalationVendor: env.RUNTIME_MODERATION_ESCALATION_VENDOR,
      maxFramesPerUpload: Math.max(
        1,
        Math.min(env.RUNTIME_MODERATION_MAX_FRAMES_PER_UPLOAD, 16),
      ),
      moderationEnabled: env.RUNTIME_MODERATION_ENABLED,
      preflightEnabled: env.RUNTIME_MODERATION_PREFLIGHT_ENABLED,
      primaryVendor: env.RUNTIME_MODERATION_PRIMARY_VENDOR,
      shadowPublishMode: env.RUNTIME_SHADOW_PUBLISH_MODE,
      transcriptEnabled: env.RUNTIME_MODERATION_TRANSCRIPT_ENABLED,
      reportReasons: ['nudity', 'violence', 'spam', 'harassment'],
    },
    copy: {
      moderationNotice: env.RUNTIME_MODERATION_NOTICE,
      maintenanceMessage: env.RUNTIME_MAINTENANCE_BANNER_TEXT || null,
    },
    minimumAppVersion: env.RUNTIME_MINIMUM_APP_VERSION,
    updatedAt: new Date().toISOString(),
  };
}

type RedisBaseEnv = {
  REDIS_URL: string;
};

type RedisCacheEnv = RedisBaseEnv & {
  REDIS_CACHE_URL?: string;
};

type RedisQueueEnv = RedisBaseEnv & {
  REDIS_QUEUE_URL?: string;
};

type RedisRateLimitEnv = RedisBaseEnv & {
  REDIS_RATE_LIMIT_URL?: string;
};

export function resolveRedisCacheUrl(env: RedisCacheEnv) {
  return getConfiguredRedisUrl(env.REDIS_CACHE_URL) ?? env.REDIS_URL;
}

export function resolveRedisQueueUrl(env: RedisQueueEnv) {
  return getConfiguredRedisUrl(env.REDIS_QUEUE_URL) ?? env.REDIS_URL;
}

export function resolveRedisRateLimitUrl(env: RedisRateLimitEnv) {
  return getConfiguredRedisUrl(env.REDIS_RATE_LIMIT_URL) ?? env.REDIS_URL;
}

function getConfiguredRedisUrl(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export const queueNames = {
  deadLetter: 'dead-letter',
  uploadReconciliation: 'upload-reconciliation',
  staleUploadCleanup: 'stale-upload-cleanup',
  moderationEnrichment: 'moderation-enrichment',
} as const;

export const uploadLifecycleJobNames = {
  reconcile: 'reconcile-upload',
  cleanup: 'cleanup-stale-upload',
} as const;

export type UploadReconciliationJobData = {
  uploadId: string;
};

export type StaleUploadCleanupJobData = {
  uploadId: string;
};

export const moderationJobNames = {
  enrich: 'enrich-upload-moderation',
} as const;

export type ModerationEnrichmentJobData = {
  reason?: 'asset_ready' | 'audio_static_rendition_ready' | 'bootstrap';
  uploadId: string;
};

type RedisConnectionOptions = {
  label?: string;
  onError?: (error: Error) => void;
};

export function createRedisConnection(
  redisUrl: string,
  options: RedisConnectionOptions = {},
) {
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });

  redis.on('error', (error) => {
    if (options.onError) {
      options.onError(error);
      return;
    }

    if (options.label) {
      console.error(`[redis:${options.label}] connection error`, error);
      return;
    }

    console.error('Redis connection error', error);
  });

  return redis;
}
