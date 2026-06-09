import {
  buildRuntimeConfig,
  resolveRedisQueueUrl,
  type ApiEnv,
} from '@circle/config';
import type { Config } from '@circle/contracts';

import { createDatabase } from '../db/client.js';
import {
  createBullMqUploadLifecycleJobScheduler,
  createNoopUploadLifecycleJobScheduler,
  type UploadLifecycleJobScheduler,
} from '../queue/upload-jobs.js';
import { createFeedService, type FeedService } from './feed-service.js';
import {
  createIdentityVerifier,
  type IdentityVerifier,
} from './identity-verifier.js';
import {
  createInMemoryNotificationService,
  createPostgresNotificationService,
  type NotificationService,
} from './notification-service.js';
import {
  createExpoPushDispatcher,
  createNoopPushDispatcher,
  type PushDispatcher,
} from './push-dispatcher.js';
import {
  createInMemoryPushTokenService,
  createPostgresPushTokenService,
  type PushTokenService,
} from './push-token-service.js';
import {
  createInMemorySessionStore,
  createPostgresSessionStore,
  type SessionStore,
} from './session-store.js';
import {
  createPostgresUploadService,
  createUploadService,
  type UploadService,
} from './upload-service.js';
import {
  createUploadModerationService,
  type UploadModerationService,
} from './upload-moderation-service.js';
import {
  createInMemoryRuntimeConfigService,
  createPostgresRuntimeConfigService,
  type RuntimeConfigService,
} from './runtime-config-service.js';
import {
  createInMemoryReportService,
  createPostgresReportService,
  createSeedReportVideoAssets,
  type ReportService,
} from './report-service.js';

export interface AppServices {
  runtimeConfig: RuntimeConfigService;
  config: Config;
  feed: FeedService;
  identityVerifier: IdentityVerifier;
  notifications: NotificationService;
  pushDispatcher: PushDispatcher;
  pushTokens: PushTokenService;
  reports: ReportService;
  sessions: SessionStore;
  uploadModeration: UploadModerationService;
  uploads: UploadService;
  uploadJobs: UploadLifecycleJobScheduler;
  close(): Promise<void>;
}

export function createAppServices(env: ApiEnv): AppServices {
  if (env.NODE_ENV === 'test') {
    const testEnv: ApiEnv = {
      ...env,
      RUNTIME_MODERATION_PREFLIGHT_ENABLED: false,
    };
    const pushDispatcher = createNoopPushDispatcher();
    const pushTokens = createInMemoryPushTokenService();
    const notifications = createInMemoryNotificationService({
      pushDispatcher,
      pushTokens,
    });
    const runtimeConfig = createInMemoryRuntimeConfigService(testEnv);
    const uploadModeration = createUploadModerationService(
      testEnv,
      runtimeConfig,
    );

    return {
      runtimeConfig,
      config: buildRuntimeConfig(testEnv),
      feed: createFeedService(testEnv),
      identityVerifier: createIdentityVerifier(testEnv),
      notifications,
      pushDispatcher,
      pushTokens,
      reports: createInMemoryReportService({
        runtimeConfig,
        videoAssets: createSeedReportVideoAssets(testEnv),
      }),
      sessions: createInMemorySessionStore(),
      uploadModeration,
      uploads: createUploadService(testEnv, {
        notifications,
        onModerationTrigger: async () => undefined,
        preflightEvaluator: (input) => uploadModeration.preflightUpload(input),
        runtimeConfig,
      }),
      uploadJobs: createNoopUploadLifecycleJobScheduler(),
      close: async () => undefined,
    };
  }

  const database = createDatabase(env.DATABASE_URL, {
    idleTimeoutMillis: env.DATABASE_POOL_IDLE_TIMEOUT_MS,
    max: env.DATABASE_POOL_MAX,
  });
  const uploadJobs = createBullMqUploadLifecycleJobScheduler(
    resolveRedisQueueUrl(env),
  );
  const pushDispatcher = createExpoPushDispatcher();
  const pushTokens = createPostgresPushTokenService(database.pool);
  const notifications = createPostgresNotificationService(database.pool, {
    pushDispatcher,
    pushTokens,
  });
  const runtimeConfig = createPostgresRuntimeConfigService(database.pool, env);
  const feed = createFeedService(env, { database: database.pool });
  const identityVerifier = createIdentityVerifier(env);
  const uploadModeration = createUploadModerationService(env, runtimeConfig);

  return {
    runtimeConfig,
    config: buildRuntimeConfig(env),
    feed,
    identityVerifier,
    notifications,
    pushDispatcher,
    pushTokens,
    reports: createPostgresReportService(database.pool, { runtimeConfig }),
    sessions: createPostgresSessionStore(database.pool),
    uploadModeration,
    uploads: createPostgresUploadService(env, database.pool, {
      notifications,
      onModerationTrigger: async ({ reason, uploadId }) => {
        await uploadJobs.scheduleModerationEnrichment(uploadId, reason);
      },
      preflightEvaluator: (input) => uploadModeration.preflightUpload(input),
      runtimeConfig,
    }),
    uploadJobs,
    close: async () => {
      await Promise.all([
        feed.close(),
        database.pool.end(),
        uploadJobs.close(),
      ]);
    },
  };
}
