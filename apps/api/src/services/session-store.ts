import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { AnonymousSessionResponse, Session } from '@circle/contracts';

const DEFAULT_ACTIVE_SESSION_PAGE_SIZE = 500;
const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

export type StoredSession = Session & {
  bannedAt?: string | null;
  tokenHash: string;
};

export type ListActiveSessionIdsOptions = {
  afterId?: string;
  limit?: number;
};

export interface SessionStore {
  banSession(sessionId: string, reason: string): Promise<boolean>;
  createAnonymousSession(): Promise<AnonymousSessionResponse>;
  findByToken(token: string): Promise<StoredSession | null>;
  listActiveSessionIds(
    options?: ListActiveSessionIdsOptions,
  ): Promise<string[]>;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

type SessionStoreOptions = {
  now?: () => Date;
  pageSize?: number;
  sessionTtlMs?: number;
};

export function createInMemorySessionStore(
  options: SessionStoreOptions = {},
): SessionStore {
  const now = options.now ?? (() => new Date());
  const pageSize = normalizePageSize(options.pageSize);
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  const sessionsByHash = new Map<string, StoredSession>();

  return {
    async banSession(sessionId, reason) {
      for (const session of sessionsByHash.values()) {
        if (session.id === sessionId) {
          session.bannedAt = new Date().toISOString();
          return true;
        }
      }

      void reason;
      return false;
    },
    async createAnonymousSession() {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);
      const createdAt = now();
      const session: StoredSession = {
        id: randomUUID(),
        createdAt: createdAt.toISOString(),
        expiresAt: getSessionExpiresAt(createdAt, sessionTtlMs),
        bannedAt: null,
        tokenHash,
      };

      sessionsByHash.set(tokenHash, session);

      return {
        token,
        session: {
          id: session.id,
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
        },
      };
    },
    async findByToken(token) {
      const session = sessionsByHash.get(hashToken(token)) ?? null;

      if (!session) {
        return null;
      }

      if (isExpiredSession(session, now())) {
        sessionsByHash.delete(session.tokenHash);
        return null;
      }

      return session;
    },
    async listActiveSessionIds(queryOptions = {}) {
      const currentTime = now();
      const afterId = queryOptions.afterId ?? null;
      const limit = normalizePageSize(queryOptions.limit ?? pageSize);
      const activeSessions = [...sessionsByHash.values()]
        .filter((session) => {
          if (isExpiredSession(session, currentTime)) {
            sessionsByHash.delete(session.tokenHash);
            return false;
          }

          return !session.bannedAt;
        })
        .map((session) => session.id)
        .sort();

      return activeSessions
        .filter((sessionId) => (afterId ? sessionId > afterId : true))
        .slice(0, limit);
    },
  };
}

export function createPostgresSessionStore(
  pool: Pool,
  options: SessionStoreOptions = {},
): SessionStore {
  const pageSize = normalizePageSize(options.pageSize);
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;

  return {
    async banSession(sessionId, reason) {
      const result = await pool.query<{ id: string }>(
        `
          update device_session
          set
            ban_reason = $2,
            banned_at = coalesce(banned_at, now()),
            updated_at = now()
          where id = $1
          returning id
        `,
        [sessionId, reason],
      );

      return Boolean(result.rows[0]);
    },
    async createAnonymousSession() {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);
      const sessionId = randomUUID();
      const installId = randomUUID();
      const createdAt = options.now?.() ?? new Date();
      const expiresAt = getSessionExpiresAt(createdAt, sessionTtlMs);
      const result = await pool.query<{
        id: string;
        created_at: string;
        expires_at: string;
      }>(
        `
          insert into device_session (id, token_hash, install_id, expires_at)
          values ($1, $2, $3, $4::timestamptz)
          returning id, created_at, expires_at
        `,
        [sessionId, tokenHash, installId, expiresAt],
      );
      const session = result.rows[0];

      return {
        token,
        session: {
          id: session.id,
          createdAt: session.created_at,
          expiresAt: session.expires_at,
        },
      };
    },
    async findByToken(token) {
      const tokenHash = hashToken(token);
      const result = await pool.query<{
        banned_at: string | null;
        id: string;
        created_at: string;
        expires_at: string;
      }>(
        `
          select id, created_at, expires_at, banned_at
          from device_session
          where token_hash = $1
            and expires_at > now()
          limit 1
        `,
        [tokenHash],
      );
      const session = result.rows[0];

      if (!session) {
        return null;
      }

      return {
        id: session.id,
        createdAt: session.created_at,
        expiresAt: session.expires_at,
        bannedAt: session.banned_at,
        tokenHash,
      };
    },
    async listActiveSessionIds(queryOptions = {}) {
      const limit = normalizePageSize(queryOptions.limit ?? pageSize);
      const result = await pool.query<{ id: string }>(
        `
          select id
          from device_session
          where banned_at is null
            and expires_at > now()
            and ($1::uuid is null or id > $1::uuid)
          order by id asc
          limit $2
        `,
        [queryOptions.afterId ?? null, limit],
      );

      return result.rows.map((row) => row.id);
    },
  };
}

function getSessionExpiresAt(createdAt: Date, sessionTtlMs: number): string {
  return new Date(createdAt.getTime() + sessionTtlMs).toISOString();
}

function isExpiredSession(session: Pick<Session, 'expiresAt'>, now: Date) {
  return session.expiresAt !== null && new Date(session.expiresAt) <= now;
}

function normalizePageSize(value?: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return DEFAULT_ACTIVE_SESSION_PAGE_SIZE;
  }

  return Math.min(Math.trunc(value), DEFAULT_ACTIVE_SESSION_PAGE_SIZE);
}
