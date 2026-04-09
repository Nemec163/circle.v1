import { buildRuntimeConfig, type ApiEnv } from '@circle/config';
import type { Config } from '@circle/contracts';

import { createFeedService, type FeedService } from './feed-service.js';
import {
  createInMemorySessionStore,
  type SessionStore,
} from './session-store.js';
import { createUploadService, type UploadService } from './upload-service.js';

export interface AppServices {
  config: Config;
  feed: FeedService;
  sessions: SessionStore;
  uploads: UploadService;
}

export function createAppServices(env: ApiEnv): AppServices {
  return {
    config: buildRuntimeConfig(env),
    feed: createFeedService(env),
    sessions: createInMemorySessionStore(),
    uploads: createUploadService(env),
  };
}
