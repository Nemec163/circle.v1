import { createDatabasePool } from '../db/client.js';
import { createRedisConnection } from '../queue/connection.js';
import type { Pool } from 'pg';

import type { ApiEnv } from '@circle/config';
import type {
  FeedItem,
  FeedListResponse,
  FeedResponse,
} from '@circle/contracts';
import { feedItemSchema } from '@circle/contracts';

const FEED_POOL_KEY = 'feed_pool:default';
const FEED_LOOKUP_LIMIT = 12;
const SEEN_PREFIX = 'session:seen:';
const LAST_ITEM_PREFIX = 'session:last-item:';
const SEEN_TTL_SECONDS = 24 * 60 * 60;
const FEED_POOL_TTL_SECONDS = 60;
const FEED_POOL_TTL_MS = FEED_POOL_TTL_SECONDS * 1_000;
const FEED_DATABASE_RETRY_MS = 30_000;
const MAX_FALLBACK_SEEN_ITEMS = FEED_LOOKUP_LIMIT * 4;
const MAX_FALLBACK_SESSION_STATES = 1_024;
const SESSION_STATE_TTL_MS = SEEN_TTL_SECONDS * 1_000;
const STUB_PLAYBACK_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const STUB_POSTER_URL =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';
const DEFAULT_CREATOR = {
  id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
  displayName: 'circle seed',
} as const;

const defaultSeedIds = [
  '3d98d89d-39c1-4341-af43-38c0660db1ce',
  '56205e8a-a0cf-4ae7-94af-2b93ba6fd56f',
  'e615d0fa-3095-48df-a0f9-881e8fba95ca',
] as const;

type FeedServiceOptions = {
  database?: Pick<Pool, 'query'>;
  now?: () => Date;
  cache?: FeedCacheAdapter;
  loadDatabaseInventory?: () => Promise<FeedItem[]>;
};

type FallbackSessionState = {
  expiresAt: number;
  lastServedId: string | null;
  seen: Set<string>;
  updatedAt: number;
};

export interface FeedService {
  getList(sessionId: string): Promise<FeedListResponse>;
  getLiveInventory(): Promise<FeedItem[]>;
  getNext(sessionId: string): Promise<FeedResponse>;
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
  const seedInventory = createSeedInventory(env, now);
  const cache = options.cache ?? createDefaultFeedCache(env);
  const databaseInventoryLoader =
    options.loadDatabaseInventory === undefined
      ? createDatabaseInventoryLoader(env, now, options.database)
      : {
          close: async () => undefined,
          load: options.loadDatabaseInventory,
        };

  return {
    async getList(sessionId) {
      const inventory = await this.getInventory();

      if (inventory.length === 0) {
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

      if (ordered[0]) {
        await cache.markServed(sessionId, ordered[0].id);
      }

      return {
        items: ordered,
        emptyReason: null,
      };
    },
    async getLiveInventory() {
      return await databaseInventoryLoader.load();
    },
    async getInventory() {
      const cachedPool = await cache.getPool();
      if (cachedPool.length > 0) {
        return cachedPool;
      }

      const databaseInventory = await databaseInventoryLoader.load();
      const inventory = mergeInventory(databaseInventory, seedInventory);

      if (inventory.length > 0) {
        await cache.primePool(inventory);
      }

      return inventory;
    },
    async invalidateInventory() {
      await cache.invalidatePool();
    },
    async getNext(sessionId) {
      const inventory = await this.getInventory();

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
    async close() {
      await Promise.all([cache.close(), databaseInventoryLoader.close()]);
    },
  };
}

function createSeedInventory(env: ApiEnv, now: () => Date): FeedItem[] {
  const publishedAt = now().toISOString();
  const seeds = [
    {
      id: defaultSeedIds[0],
      playbackId: 'seed-playback-1',
      playbackUrl: env.SEED_VIDEO_ONE_URL,
      posterUrl: env.SEED_VIDEO_ONE_POSTER_URL ?? null,
      caption: 'A calm seeded circle to wake up the feed.',
    },
    {
      id: defaultSeedIds[1],
      playbackId: 'seed-playback-2',
      playbackUrl: env.SEED_VIDEO_TWO_URL,
      posterUrl: env.SEED_VIDEO_TWO_POSTER_URL ?? null,
      caption: 'Another seeded clip so the feed never feels dead.',
    },
    {
      id: defaultSeedIds[2],
      playbackId: 'seed-playback-3',
      playbackUrl: env.SEED_VIDEO_THREE_URL,
      posterUrl: env.SEED_VIDEO_THREE_POSTER_URL ?? null,
      caption: 'A third seeded clip to avoid obvious repeats.',
    },
  ];

  return seeds
    .filter((seed): seed is typeof seed & { playbackUrl: string } =>
      Boolean(seed.playbackUrl),
    )
    .map((seed) => ({
      id: seed.id,
      playbackId: seed.playbackId,
      playbackUrl: seed.playbackUrl,
      fallbackPlaybackUrl: seed.playbackUrl,
      posterUrl: seed.posterUrl,
      caption: seed.caption,
      durationSeconds: 15,
      creator: DEFAULT_CREATOR,
      publishedAt,
    }));
}

function mergeInventory(primary: FeedItem[], fallback: FeedItem[]) {
  if (primary.length === 0) {
    return fallback;
  }

  if (fallback.length === 0 || primary.length >= FEED_LOOKUP_LIMIT) {
    return primary;
  }

  const merged = [...primary];
  const seenIds = new Set(primary.map((item) => item.id));

  for (const item of fallback) {
    if (seenIds.has(item.id)) {
      continue;
    }

    merged.push(item);
    seenIds.add(item.id);

    if (merged.length >= FEED_LOOKUP_LIMIT) {
      break;
    }
  }

  return merged;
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

function hashSessionId(sessionId: string) {
  let hash = 0;

  for (const character of sessionId) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  return hash;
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
          id: string;
          local_object_key: string | null;
          mux_playback_id: string | null;
          duration_seconds: number | null;
          published_at: string | null;
        }>(
          `
            select
              va.id,
              ui.local_object_key,
              va.mux_playback_id,
              va.duration_seconds,
              vv.published_at
            from video_asset va
            inner join upload_intent ui on ui.id = va.upload_intent_id
            inner join video_visibility vv on vv.video_asset_id = va.id
            where va.status = 'ready'
              and vv.state = 'eligible'
              and (
                va.mux_playback_id is not null
                or ui.local_object_key is not null
              )
            order by coalesce(vv.published_at, va.ready_at, va.created_at) desc
            limit $1
          `,
          [FEED_LOOKUP_LIMIT],
        );
        nextRetryAt = 0;

        return result.rows.map((row) => {
          const playbackId = row.mux_playback_id ?? `local:${row.id}`;
          const playbackUrl = row.mux_playback_id
            ? `https://stream.mux.com/${row.mux_playback_id}.m3u8`
            : STUB_PLAYBACK_URL;
          const fallbackPlaybackUrl = row.mux_playback_id
            ? `https://stream.mux.com/${row.mux_playback_id}/high.mp4`
            : STUB_PLAYBACK_URL;
          const posterUrl = row.mux_playback_id
            ? `https://image.mux.com/${row.mux_playback_id}/thumbnail.jpg?time=1`
            : STUB_POSTER_URL;

          return {
            id: row.id,
            playbackId,
            playbackUrl,
            fallbackPlaybackUrl,
            posterUrl,
            caption: 'Fresh from the circle.',
            durationSeconds: row.duration_seconds ?? 15,
            creator: {
              id: 'ad5852d9-f654-4ab4-a098-16e0c1ef73a6',
              displayName: 'circle',
            },
            publishedAt: row.published_at ?? now().toISOString(),
          };
        });
      } catch {
        nextRetryAt = Date.now() + FEED_DATABASE_RETRY_MS;
        return [];
      }
    },
    async close() {
      await ownedPool?.end().catch(() => undefined);
    },
  };
}

function createDefaultFeedCache(env: ApiEnv): FeedCacheAdapter {
  const redis = createRedisConnection(env.REDIS_URL);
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
