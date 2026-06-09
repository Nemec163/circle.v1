import { createDatabasePool } from '../db/client.js';
import { createRedisConnection } from '../queue/connection.js';
import type { Pool } from 'pg';

import { resolveRedisCacheUrl, type ApiEnv } from '@circle/config';
import type {
  FeedItem,
  FeedListResponse,
  FeedResponse,
} from '@circle/contracts';
import { feedItemSchema } from '@circle/contracts';

const FEED_POOL_KEY = 'feed_pool:default';
const FEED_LOOKUP_LIMIT = 12;
const MIN_FEED_BATCH_SIZE = 1;
const SEEN_PREFIX = 'session:seen:';
const LAST_ITEM_PREFIX = 'session:last-item:';
const SEEN_TTL_SECONDS = 24 * 60 * 60;
const FEED_POOL_TTL_SECONDS = 60;
const FEED_POOL_TTL_MS = FEED_POOL_TTL_SECONDS * 1_000;
const FEED_DATABASE_RETRY_MS = 30_000;
const MAX_FALLBACK_SEEN_ITEMS = FEED_LOOKUP_LIMIT * 4;
const MAX_FALLBACK_SESSION_STATES = 1_024;
const SESSION_STATE_TTL_MS = SEEN_TTL_SECONDS * 1_000;
const SEED_CREATOR_ID = 'ad5852d9-f654-4ab4-a098-16e0c1ef73a6';
const STUB_PLAYBACK_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const STUB_POSTER_URL =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';
const SEED_VIDEO_IDS = [
  '4b2d0f0b-71a1-4f1e-9fa8-27b741db0001',
  '4b2d0f0b-71a1-4f1e-9fa8-27b741db0002',
  '4b2d0f0b-71a1-4f1e-9fa8-27b741db0003',
] as const;
type FeedServiceOptions = {
  database?: Pick<Pool, 'query'>;
  now?: () => Date;
  cache?: FeedCacheAdapter;
  hiddenCreators?: FeedHiddenCreatorStore;
  loadDatabaseInventory?: () => Promise<FeedItem[]>;
  countDatabaseInventory?: () => Promise<number>;
  loadFocusedUpload?: (params: FocusedUploadLookup) => Promise<FeedItem | null>;
};

type FeedViewer = {
  sessionId: string;
  userProfileId: string | null;
};

type FeedListOptions = {
  focusUploadId?: string | null;
  viewer?: FeedViewer | null;
};

type FocusedUploadLookup = {
  uploadId: string;
  viewer: FeedViewer;
};

type DatabaseInventoryLoader = {
  close(): Promise<void>;
  count(): Promise<number>;
  load(): Promise<FeedItem[]>;
  loadFocusedUpload(params: FocusedUploadLookup): Promise<FeedItem | null>;
};

export interface FeedHiddenCreatorStore {
  close(): Promise<void>;
  hideCreator(params: {
    creatorId: string;
    viewerSessionId: string;
  }): Promise<void>;
  listHiddenCreatorIds(viewerSessionId: string): Promise<Set<string>>;
}

type FallbackSessionState = {
  expiresAt: number;
  lastServedId: string | null;
  seen: Set<string>;
  updatedAt: number;
};

export interface FeedService {
  getList(
    sessionId: string,
    options?: FeedListOptions,
  ): Promise<FeedListResponse>;
  getLiveInventoryCount(): Promise<number>;
  getLiveInventory(): Promise<FeedItem[]>;
  getNext(sessionId: string): Promise<FeedResponse>;
  hideCreator(viewerSessionId: string, creatorId: string): Promise<void>;
  getInventory(): Promise<FeedItem[]>;
  invalidateInventory(): Promise<void>;
  close(): Promise<void>;
}

export interface FeedCacheAdapter {
  getPool(): Promise<FeedItem[]>;
  invalidatePool(): Promise<void>;
  primePool(items: FeedItem[]): Promise<void>;
  getSeen(sessionId: string): Promise<Set<string>>;
  getLastServedId(sessionId: string): Promise<string | null>;
  markServed(sessionId: string, itemId: string): Promise<void>;
  close(): Promise<void>;
}

export function createFeedService(
  env: ApiEnv,
  options: FeedServiceOptions = {},
): FeedService {
  const now = options.now ?? (() => new Date());
  const cache = options.cache ?? createDefaultFeedCache(env);
  const hiddenCreators =
    options.hiddenCreators ??
    (options.database
      ? createPostgresHiddenCreatorStore(env, options.database)
      : createInMemoryHiddenCreatorStore());
  const loadDatabaseInventory = options.loadDatabaseInventory;
  const databaseInventoryLoader: DatabaseInventoryLoader =
    loadDatabaseInventory === undefined
      ? createDatabaseInventoryLoader(env, now, options.database)
      : {
          close: async () => undefined,
          count:
            options.countDatabaseInventory ??
            (async () => (await loadDatabaseInventory()).length),
          load: loadDatabaseInventory,
          loadFocusedUpload: options.loadFocusedUpload ?? (async () => null),
        };

  return {
    async getList(sessionId, options = {}) {
      const inventory = await getVisibleInventoryForSession(
        sessionId,
        await this.getInventory(),
        hiddenCreators,
      );
      const focusedUpload =
        options.focusUploadId && options.viewer
          ? await databaseInventoryLoader.loadFocusedUpload({
              uploadId: options.focusUploadId,
              viewer: options.viewer,
            })
          : null;

      if (inventory.length === 0 && !focusedUpload) {
        return {
          items: [],
          emptyReason: 'inventory_empty',
        };
      }

      const seen = await cache.getSeen(sessionId);
      const lastServedId = await cache.getLastServedId(sessionId);
      const ordered = orderInventoryForSession(sessionId, inventory, {
        lastServedId,
        seen,
      });
      const focusedOrdered = focusedUpload
        ? prependFocusedUpload(ordered, focusedUpload)
        : ordered;
      const nextBatch = focusedOrdered.slice(0, resolveFeedBatchSize(env));

      for (const item of nextBatch) {
        await cache.markServed(sessionId, item.id);
      }

      return {
        items: nextBatch,
        emptyReason: null,
      };
    },
    async getLiveInventory() {
      return await databaseInventoryLoader.load();
    },
    async getLiveInventoryCount() {
      return await databaseInventoryLoader.count();
    },
    async getInventory() {
      const cachedPool = await cache.getPool();
      if (cachedPool.length > 0) {
        return cachedPool;
      }

      const databaseInventory = await databaseInventoryLoader.load();

      if (databaseInventory.length > 0) {
        await cache.primePool(databaseInventory);
        return databaseInventory;
      }

      const seedInventory = createSeedInventory(env, now);
      if (seedInventory.length > 0) {
        await cache.primePool(seedInventory);
      }

      return seedInventory;
    },
    async invalidateInventory() {
      await cache.invalidatePool();
    },
    async getNext(sessionId) {
      const inventory = await getVisibleInventoryForSession(
        sessionId,
        await this.getInventory(),
        hiddenCreators,
      );

      if (inventory.length === 0) {
        return {
          item: null,
          emptyReason: 'inventory_empty',
        };
      }

      const seen = await cache.getSeen(sessionId);
      const lastServedId = await cache.getLastServedId(sessionId);
      const unseenItems = inventory.filter((item) => !seen.has(item.id));
      const candidatePool = unseenItems.length > 0 ? unseenItems : inventory;
      const nextItem =
        candidatePool.find((item) => item.id !== lastServedId) ??
        candidatePool[0] ??
        null;

      if (!nextItem) {
        return {
          item: null,
          emptyReason: 'session_exhausted',
        };
      }

      await cache.markServed(sessionId, nextItem.id);

      return {
        item: nextItem,
        emptyReason: null,
      };
    },
    async hideCreator(viewerSessionId, creatorId) {
      await hiddenCreators.hideCreator({
        creatorId,
        viewerSessionId,
      });
    },
    async close() {
      await Promise.all([
        cache.close(),
        databaseInventoryLoader.close(),
        hiddenCreators.close(),
      ]);
    },
  };
}

async function getVisibleInventoryForSession(
  sessionId: string,
  inventory: FeedItem[],
  hiddenCreators: FeedHiddenCreatorStore,
) {
  if (inventory.length === 0) {
    return inventory;
  }

  const hiddenCreatorIds = await hiddenCreators.listHiddenCreatorIds(sessionId);

  if (hiddenCreatorIds.size === 0) {
    return inventory;
  }

  return inventory.filter((item) => !hiddenCreatorIds.has(item.creator.id));
}

function orderInventoryForSession(
  sessionId: string,
  inventory: FeedItem[],
  options: {
    lastServedId?: string | null;
    seen?: Set<string>;
  } = {},
) {
  if (inventory.length < 2) {
    return inventory;
  }

  const offset = hashSessionId(sessionId) % inventory.length;
  const rotated =
    offset === 0
      ? inventory
      : [...inventory.slice(offset), ...inventory.slice(0, offset)];
  const seen = options.seen ?? new Set<string>();
  const unseen = rotated.filter((item) => !seen.has(item.id));
  const ordered =
    unseen.length > 0
      ? [...unseen, ...rotated.filter((item) => seen.has(item.id))]
      : [...rotated];

  if (
    !options.lastServedId ||
    ordered.length < 2 ||
    ordered[0]?.id !== options.lastServedId
  ) {
    return ordered;
  }

  const nextHeadIndex = ordered.findIndex(
    (item) => item.id !== options.lastServedId,
  );

  if (nextHeadIndex <= 0) {
    return ordered;
  }

  return [...ordered.slice(nextHeadIndex), ...ordered.slice(0, nextHeadIndex)];
}

function prependFocusedUpload(items: FeedItem[], focusedUpload: FeedItem) {
  return [
    focusedUpload,
    ...items.filter(
      (item) =>
        item.id !== focusedUpload.id &&
        item.playbackId !== focusedUpload.playbackId,
    ),
  ];
}

function hashSessionId(sessionId: string) {
  let hash = 0;

  for (const character of sessionId) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  return hash;
}

function resolveFeedBatchSize(env: ApiEnv) {
  return Math.max(
    MIN_FEED_BATCH_SIZE,
    Math.min(env.RUNTIME_FEED_BATCH_SIZE, FEED_LOOKUP_LIMIT),
  );
}

function createDatabaseInventoryLoader(
  env: ApiEnv,
  now: () => Date,
  database?: Pick<Pool, 'query'>,
) {
  const ownedPool = database ? null : createDatabasePool(env.DATABASE_URL);
  const executor = database ?? ownedPool;
  let nextRetryAt = 0;

  return {
    async load() {
      if (!executor) {
        return [];
      }

      if (nextRetryAt > Date.now()) {
        return [];
      }

      try {
        const result = await executor.query<{
          creator_device_session_id: string | null;
          id: string;
          local_object_key: string | null;
          mux_playback_id: string | null;
          duration_seconds: number | null;
          published_at: string | null;
        }>(
          `
            select
              va.id,
              coalesce(ui.device_session_id, va.device_session_id) as creator_device_session_id,
              ui.local_object_key,
              va.mux_playback_id,
              va.duration_seconds,
              vv.published_at
            from video_asset va
            inner join upload_intent ui on ui.id = va.upload_intent_id
            inner join video_visibility vv on vv.video_asset_id = va.id
            where va.status = 'ready'
              and vv.state = 'eligible'
              and (va.mux_playback_id is not null or ui.local_object_key is not null)
            order by coalesce(vv.published_at, va.ready_at, va.created_at) desc
            limit $1
          `,
          [FEED_LOOKUP_LIMIT],
        );
        nextRetryAt = 0;

        if (result.rows.length === 0) {
          return createSeedInventory(env, now);
        }

        return result.rows.map((row) => createDatabaseFeedItem(row, now));
      } catch {
        nextRetryAt = Date.now() + FEED_DATABASE_RETRY_MS;
        return [];
      }
    },
    async count() {
      if (!executor) {
        return 0;
      }

      try {
        const result = await executor.query<{ count: string }>(
          `
            select count(*)::text as count
            from video_asset va
            inner join upload_intent ui on ui.id = va.upload_intent_id
            inner join video_visibility vv on vv.video_asset_id = va.id
            where va.status = 'ready'
              and vv.state = 'eligible'
              and (va.mux_playback_id is not null or ui.local_object_key is not null)
          `,
        );
        const count = Number(result.rows[0]?.count ?? '0');

        if (Number.isFinite(count) && count > 0) {
          return count;
        }

        return createSeedInventory(env, now).length;
      } catch {
        return 0;
      }
    },
    async loadFocusedUpload(params: FocusedUploadLookup) {
      if (!executor) {
        return null;
      }

      try {
        const result = await executor.query<{
          duration_seconds: number | null;
          id: string;
          local_object_key: string | null;
          mux_playback_id: string | null;
          published_at: string | null;
          upload_id: string;
          visibility_state: 'shadow' | 'eligible';
        }>(
          `
            select
              va.id,
              ui.id as upload_id,
              ui.local_object_key,
              va.mux_playback_id,
              va.duration_seconds,
              coalesce(vv.published_at, va.ready_at, ui.updated_at) as published_at,
              coalesce(vv.state, 'shadow') as visibility_state
            from upload_intent ui
            inner join video_asset va on va.upload_intent_id = ui.id
            left join video_visibility vv on vv.video_asset_id = va.id
            where ui.id = $1::uuid
              and (
                ($2::uuid is not null and ui.user_profile_id = $2::uuid)
                or ($2::uuid is null and ui.device_session_id = $3::uuid)
              )
              and ui.status = 'ready'
              and va.status = 'ready'
              and (va.mux_playback_id is not null or ui.local_object_key is not null)
              and coalesce(vv.state, 'shadow') in ('shadow', 'eligible')
            limit 1
          `,
          [
            params.uploadId,
            params.viewer.userProfileId,
            params.viewer.sessionId,
          ],
        );
        const row = result.rows[0];

        return row
          ? createFocusedUploadFeedItem(row, params.viewer, now)
          : null;
      } catch {
        return null;
      }
    },
    async close() {
      await ownedPool?.end().catch(() => undefined);
    },
  };
}

function createPostgresHiddenCreatorStore(
  env: ApiEnv,
  database?: Pick<Pool, 'query'>,
): FeedHiddenCreatorStore {
  const ownedPool = database ? null : createDatabasePool(env.DATABASE_URL);
  const executor = database ?? ownedPool;

  return {
    async close() {
      await ownedPool?.end().catch(() => undefined);
    },
    async hideCreator({ creatorId, viewerSessionId }) {
      if (!executor) {
        return;
      }

      await executor.query(
        `
          insert into viewer_hidden_creator (
            viewer_device_session_id,
            hidden_creator_id
          )
          values ($1::uuid, $2::uuid)
          on conflict (viewer_device_session_id, hidden_creator_id)
          do update set updated_at = now()
        `,
        [viewerSessionId, creatorId],
      );
    },
    async listHiddenCreatorIds(viewerSessionId) {
      if (!executor) {
        return new Set<string>();
      }

      try {
        const result = await executor.query<{ hidden_creator_id: string }>(
          `
            select hidden_creator_id
            from viewer_hidden_creator
            where viewer_device_session_id = $1::uuid
          `,
          [viewerSessionId],
        );

        return new Set(result.rows.map((row) => row.hidden_creator_id));
      } catch {
        return new Set<string>();
      }
    },
  };
}

function createInMemoryHiddenCreatorStore(): FeedHiddenCreatorStore {
  const hiddenCreatorIdsByViewer = new Map<string, Set<string>>();

  return {
    async close() {},
    async hideCreator({ creatorId, viewerSessionId }) {
      const hidden =
        hiddenCreatorIdsByViewer.get(viewerSessionId) ?? new Set<string>();
      hidden.add(creatorId);
      hiddenCreatorIdsByViewer.set(viewerSessionId, hidden);
    },
    async listHiddenCreatorIds(viewerSessionId) {
      return new Set(hiddenCreatorIdsByViewer.get(viewerSessionId) ?? []);
    },
  };
}

function createDatabaseFeedItem(
  row: {
    creator_device_session_id?: string | null;
    id: string;
    local_object_key: string | null;
    mux_playback_id: string | null;
    duration_seconds: number | null;
    published_at: string | null;
  },
  now: () => Date,
): FeedItem {
  const playback = resolvePlayback(row);

  return {
    id: row.id,
    playbackId: playback.playbackId,
    playbackUrl: playback.playbackUrl,
    fallbackPlaybackUrl: playback.fallbackPlaybackUrl,
    posterUrl: playback.posterUrl,
    caption: 'Fresh from the circle.',
    durationSeconds: row.duration_seconds ?? 15,
    creator: {
      id: row.creator_device_session_id ?? SEED_CREATOR_ID,
      displayName: 'circle',
    },
    publishedAt: row.published_at ?? now().toISOString(),
  };
}

function createFocusedUploadFeedItem(
  row: {
    duration_seconds: number | null;
    id: string;
    local_object_key: string | null;
    mux_playback_id: string | null;
    published_at: string | null;
    upload_id: string;
    visibility_state: 'shadow' | 'eligible';
  },
  viewer: FeedViewer,
  now: () => Date,
): FeedItem {
  const playback = resolvePlayback(row);
  const moderationStatus =
    row.visibility_state === 'eligible' ? 'published' : 'under_review';

  return {
    id: row.id,
    playbackId: playback.playbackId,
    playbackUrl: playback.playbackUrl,
    fallbackPlaybackUrl: playback.fallbackPlaybackUrl,
    posterUrl: playback.posterUrl,
    caption:
      moderationStatus === 'published'
        ? 'Your circle is live.'
        : 'Visible to you while under review.',
    durationSeconds: row.duration_seconds ?? 15,
    creator: {
      id: viewer.userProfileId ?? viewer.sessionId,
      displayName: 'You',
    },
    publishedAt: row.published_at ?? now().toISOString(),
    viewerContext: {
      moderationStatus,
      relation: 'own_upload',
      uploadId: row.upload_id,
    },
  };
}

function resolvePlayback(row: {
  id: string;
  local_object_key: string | null;
  mux_playback_id: string | null;
}) {
  if (row.mux_playback_id) {
    return {
      playbackId: row.mux_playback_id,
      playbackUrl: `https://stream.mux.com/${row.mux_playback_id}.m3u8`,
      fallbackPlaybackUrl: `https://stream.mux.com/${row.mux_playback_id}/high.mp4`,
      posterUrl: `https://image.mux.com/${row.mux_playback_id}/thumbnail.jpg?time=1`,
    };
  }

  return {
    playbackId: `stub-${row.id}`,
    playbackUrl: STUB_PLAYBACK_URL,
    fallbackPlaybackUrl: STUB_PLAYBACK_URL,
    posterUrl: STUB_POSTER_URL,
  };
}

function createSeedInventory(env: ApiEnv, now: () => Date): FeedItem[] {
  const seeds = [
    {
      playbackUrl: env.SEED_VIDEO_ONE_URL,
      posterUrl: env.SEED_VIDEO_ONE_POSTER_URL ?? null,
    },
    {
      playbackUrl: env.SEED_VIDEO_TWO_URL,
      posterUrl: env.SEED_VIDEO_TWO_POSTER_URL ?? null,
    },
    {
      playbackUrl: env.SEED_VIDEO_THREE_URL,
      posterUrl: env.SEED_VIDEO_THREE_POSTER_URL ?? null,
    },
  ];

  return seeds.flatMap((seed, index) => {
    if (!seed.playbackUrl) {
      return [];
    }

    return {
      id: SEED_VIDEO_IDS[index],
      playbackId: `seed-${index + 1}`,
      playbackUrl: seed.playbackUrl,
      fallbackPlaybackUrl: seed.playbackUrl,
      posterUrl: seed.posterUrl,
      caption: 'Seeded for the circle.',
      durationSeconds: 15,
      creator: {
        id: SEED_CREATOR_ID,
        displayName: 'circle',
      },
      publishedAt: now().toISOString(),
    };
  });
}

function createDefaultFeedCache(env: ApiEnv): FeedCacheAdapter {
  if (env.NODE_ENV === 'test') {
    return createInMemoryFeedCache();
  }

  const redis = createRedisConnection(resolveRedisCacheUrl(env));
  const memoryPool: FeedItem[] = [];
  const sessionStateBySessionId = new Map<string, FallbackSessionState>();
  let memoryPoolPrimedAt = 0;
  let redisState: 'unknown' | 'ready' | 'unavailable' = 'unknown';

  const clearMemoryPool = () => {
    memoryPool.splice(0, memoryPool.length);
    memoryPoolPrimedAt = 0;
  };

  const getFreshMemoryPool = () => {
    if (
      memoryPoolPrimedAt > 0 &&
      Date.now() - memoryPoolPrimedAt >= FEED_POOL_TTL_MS
    ) {
      clearMemoryPool();
    }

    return [...memoryPool];
  };

  const getRedis = async () => {
    if (redisState === 'unavailable') {
      return null;
    }

    if (redisState === 'unknown') {
      try {
        if (redis.status === 'wait') {
          await redis.connect();
        }
        redisState = 'ready';
      } catch {
        redisState = 'unavailable';
        return null;
      }
    }

    return redis;
  };

  const pruneSessionState = (currentTime = Date.now()) => {
    for (const [sessionId, state] of sessionStateBySessionId.entries()) {
      if (state.expiresAt <= currentTime) {
        sessionStateBySessionId.delete(sessionId);
      }
    }

    while (sessionStateBySessionId.size > MAX_FALLBACK_SESSION_STATES) {
      const oldestEntry = [...sessionStateBySessionId.entries()].reduce(
        (oldest, entry) =>
          oldest === null || entry[1].updatedAt < oldest[1].updatedAt
            ? entry
            : oldest,
        null as [string, FallbackSessionState] | null,
      );

      if (!oldestEntry) {
        break;
      }

      sessionStateBySessionId.delete(oldestEntry[0]);
    }
  };

  const getSessionState = (sessionId: string) => {
    const currentTime = Date.now();
    pruneSessionState(currentTime);

    const existingState = sessionStateBySessionId.get(sessionId);
    if (existingState) {
      existingState.updatedAt = currentTime;
      existingState.expiresAt = currentTime + SESSION_STATE_TTL_MS;
      return existingState;
    }

    const nextState = {
      expiresAt: currentTime + SESSION_STATE_TTL_MS,
      lastServedId: null,
      seen: new Set<string>(),
      updatedAt: currentTime,
    };
    sessionStateBySessionId.set(sessionId, nextState);
    pruneSessionState(currentTime);
    return nextState;
  };

  return {
    async getPool() {
      const redisClient = await getRedis();
      if (redisClient) {
        const cachedEntries = await redisClient.lrange(
          FEED_POOL_KEY,
          0,
          FEED_LOOKUP_LIMIT - 1,
        );
        const parsedItems = cachedEntries
          .map((entry) =>
            feedItemSchema.safeParse(JSON.parse(entry) as unknown),
          )
          .filter((result) => result.success)
          .map((result) => result.data);

        if (parsedItems.length > 0) {
          return parsedItems;
        }
      }

      return getFreshMemoryPool();
    },
    async invalidatePool() {
      clearMemoryPool();

      const redisClient = await getRedis();
      if (!redisClient) {
        return;
      }

      await redisClient.del(FEED_POOL_KEY);
    },
    async primePool(items) {
      memoryPool.splice(0, memoryPool.length, ...items);
      memoryPoolPrimedAt = Date.now();

      const redisClient = await getRedis();
      if (!redisClient) {
        return;
      }

      await redisClient.del(FEED_POOL_KEY);
      await redisClient.rpush(
        FEED_POOL_KEY,
        ...items.map((item) => JSON.stringify(item)),
      );
      await redisClient.expire(FEED_POOL_KEY, FEED_POOL_TTL_SECONDS);
    },
    async getSeen(sessionId) {
      const redisClient = await getRedis();
      if (redisClient) {
        return new Set(
          await redisClient.smembers(`${SEEN_PREFIX}${sessionId}`),
        );
      }

      return new Set(getSessionState(sessionId).seen);
    },
    async getLastServedId(sessionId) {
      const redisClient = await getRedis();
      if (redisClient) {
        return await redisClient.get(`${LAST_ITEM_PREFIX}${sessionId}`);
      }

      return getSessionState(sessionId).lastServedId;
    },
    async markServed(sessionId, itemId) {
      const redisClient = await getRedis();
      if (redisClient) {
        await redisClient.sadd(`${SEEN_PREFIX}${sessionId}`, itemId);
        await redisClient.expire(
          `${SEEN_PREFIX}${sessionId}`,
          SEEN_TTL_SECONDS,
        );
        await redisClient.set(
          `${LAST_ITEM_PREFIX}${sessionId}`,
          itemId,
          'EX',
          SEEN_TTL_SECONDS,
        );
        return;
      }

      const sessionState = getSessionState(sessionId);
      sessionState.seen.delete(itemId);
      sessionState.seen.add(itemId);
      sessionState.lastServedId = itemId;

      while (sessionState.seen.size > MAX_FALLBACK_SEEN_ITEMS) {
        const oldestSeenItem = sessionState.seen.values().next().value;

        if (!oldestSeenItem) {
          break;
        }

        sessionState.seen.delete(oldestSeenItem);
      }
    },
    async close() {
      if (redisState === 'ready') {
        redis.disconnect();
      }
    },
  };
}

function createInMemoryFeedCache(): FeedCacheAdapter {
  const memoryPool: FeedItem[] = [];
  const sessionStateBySessionId = new Map<string, FallbackSessionState>();
  let memoryPoolPrimedAt = 0;

  const clearMemoryPool = () => {
    memoryPool.splice(0, memoryPool.length);
    memoryPoolPrimedAt = 0;
  };

  const getFreshMemoryPool = () => {
    if (
      memoryPoolPrimedAt > 0 &&
      Date.now() - memoryPoolPrimedAt >= FEED_POOL_TTL_MS
    ) {
      clearMemoryPool();
    }

    return [...memoryPool];
  };

  const pruneSessionState = (currentTime = Date.now()) => {
    for (const [sessionId, state] of sessionStateBySessionId.entries()) {
      if (state.expiresAt <= currentTime) {
        sessionStateBySessionId.delete(sessionId);
      }
    }

    while (sessionStateBySessionId.size > MAX_FALLBACK_SESSION_STATES) {
      const oldestEntry = [...sessionStateBySessionId.entries()].reduce(
        (oldest, entry) =>
          oldest === null || entry[1].updatedAt < oldest[1].updatedAt
            ? entry
            : oldest,
        null as [string, FallbackSessionState] | null,
      );

      if (!oldestEntry) {
        break;
      }

      sessionStateBySessionId.delete(oldestEntry[0]);
    }
  };

  const getSessionState = (sessionId: string) => {
    const currentTime = Date.now();
    pruneSessionState(currentTime);

    const existingState = sessionStateBySessionId.get(sessionId);
    if (existingState) {
      existingState.updatedAt = currentTime;
      existingState.expiresAt = currentTime + SESSION_STATE_TTL_MS;
      return existingState;
    }

    const nextState = {
      expiresAt: currentTime + SESSION_STATE_TTL_MS,
      lastServedId: null,
      seen: new Set<string>(),
      updatedAt: currentTime,
    };
    sessionStateBySessionId.set(sessionId, nextState);
    pruneSessionState(currentTime);
    return nextState;
  };

  return {
    async getPool() {
      return getFreshMemoryPool();
    },
    async invalidatePool() {
      clearMemoryPool();
    },
    async primePool(items) {
      memoryPool.splice(0, memoryPool.length, ...items);
      memoryPoolPrimedAt = Date.now();
    },
    async getSeen(sessionId) {
      return new Set(getSessionState(sessionId).seen);
    },
    async getLastServedId(sessionId) {
      return getSessionState(sessionId).lastServedId;
    },
    async markServed(sessionId, itemId) {
      const sessionState = getSessionState(sessionId);
      sessionState.seen.delete(itemId);
      sessionState.seen.add(itemId);
      sessionState.lastServedId = itemId;

      while (sessionState.seen.size > MAX_FALLBACK_SEEN_ITEMS) {
        const oldestSeenItem = sessionState.seen.values().next().value;

        if (!oldestSeenItem) {
          break;
        }

        sessionState.seen.delete(oldestSeenItem);
      }
    },
    async close() {},
  };
}
