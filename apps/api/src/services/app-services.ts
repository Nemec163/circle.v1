import { buildRuntimeConfig, type ApiEnv } from '@circle/config';
import type { Config } from '@circle/contracts';

import { createDatabase } from '../db/client.js';
import {
  createBullMqUploadLifecycleJobScheduler,
  createNoopUploadLifecycleJobScheduler,
  type UploadLifecycleJobScheduler,
} from '../queue/upload-jobs.js';
import { createFeedService, type FeedService } from './feed-service.js';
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
  createInMemoryRuntimeConfigService,
  createPostgresRuntimeConfigService,
  type RuntimeConfigService,
} from './runtime-config-service.js';

export interface AppServices {
  runtimeConfig: RuntimeConfigService;
  config: Config;
  feed: FeedService;
  notifications: NotificationService;
  pushDispatcher: PushDispatcher;
  pushTokens: PushTokenService;
  sessions: SessionStore;
  uploads: UploadService;
  uploadJobs: UploadLifecycleJobScheduler;
  close(): Promise<void>;
}

export function createAppServices(env: ApiEnv): AppServices {
  if (env.NODE_ENV === 'test') {
    const pushDispatcher = createNoopPushDispatcher();
    const pushTokens = createInMemoryPushTokenService();
    const notifications = createInMemoryNotificationService({
      pushDispatcher,
      pushTokens,
    });
    const runtimeConfig = createInMemoryRuntimeConfigService(env);

    return {
      runtimeConfig,
      config: buildRuntimeConfig(env),
      feed: createFeedService(env),
      notifications,
      pushDispatcher,
      pushTokens,
      sessions: createInMemorySessionStore(),
      uploads: createUploadService(env, { notifications }),
      uploadJobs: createNoopUploadLifecycleJobScheduler(),
      close: async () => undefined,
    };
  }

  const database = createDatabase(env.DATABASE_URL, {
    idleTimeoutMillis: env.DATABASE_POOL_IDLE_TIMEOUT_MS,
    max: env.DATABASE_POOL_MAX,
  });
  const uploadJobs = createBullMqUploadLifecycleJobScheduler(env.REDIS_URL);
  const pushDispatcher = createExpoPushDispatcher();
  const pushTokens = createPostgresPushTokenService(database.pool);
  const notifications = createPostgresNotificationService(database.pool, {
    pushDispatcher,
    pushTokens,
  });
  const runtimeConfig = createPostgresRuntimeConfigService(database.pool, env);
  const feed = createFeedService(env, { database: database.pool });

  return {
    runtimeConfig,
    config: buildRuntimeConfig(env),
    feed,
    notifications,
    pushDispatcher,
    pushTokens,
    sessions: createPostgresSessionStore(database.pool),
    uploads: createPostgresUploadService(env, database.pool, { notifications }),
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
