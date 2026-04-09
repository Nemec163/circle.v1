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
  createInMemorySessionStore,
  createPostgresSessionStore,
  type SessionStore,
} from './session-store.js';
import {
  createPostgresUploadService,
  createUploadService,
  type UploadService,
} from './upload-service.js';

export interface AppServices {
  config: Config;
  feed: FeedService;
  sessions: SessionStore;
  uploads: UploadService;
  uploadJobs: UploadLifecycleJobScheduler;
  close(): Promise<void>;
}

export function createAppServices(env: ApiEnv): AppServices {
  if (env.NODE_ENV === 'test') {
    return {
      config: buildRuntimeConfig(env),
      feed: createFeedService(env),
      sessions: createInMemorySessionStore(),
      uploads: createUploadService(env),
      uploadJobs: createNoopUploadLifecycleJobScheduler(),
      close: async () => undefined,
    };
  }

  const database = createDatabase(env.DATABASE_URL);
  const uploadJobs = createBullMqUploadLifecycleJobScheduler(env.REDIS_URL);

  return {
    config: buildRuntimeConfig(env),
    feed: createFeedService(env),
    sessions: createPostgresSessionStore(database.pool),
    uploads: createPostgresUploadService(env, database.pool),
    uploadJobs,
    close: async () => {
      await Promise.all([database.pool.end(), uploadJobs.close()]);
    },
  };
}
