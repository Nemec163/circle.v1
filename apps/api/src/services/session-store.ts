import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { AnonymousSessionResponse, Session } from '@circle/contracts';

export type StoredSession = Session & {
  bannedAt?: string | null;
  tokenHash: string;
};

export interface SessionStore {
  banSession(sessionId: string, reason: string): Promise<boolean>;
  createAnonymousSession(): Promise<AnonymousSessionResponse>;
  findByToken(token: string): Promise<StoredSession | null>;
  listActiveSessionIds(): Promise<string[]>;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createInMemorySessionStore(): SessionStore {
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
      const session: StoredSession = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        expiresAt: null,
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
      return sessionsByHash.get(hashToken(token)) ?? null;
    },
    async listActiveSessionIds() {
      return [...sessionsByHash.values()]
        .filter((session) => !session.bannedAt)
        .map((session) => session.id);
    },
  };
}

export function createPostgresSessionStore(pool: Pool): SessionStore {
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
      const result = await pool.query<{
        id: string;
        created_at: string;
      }>(
        `
          insert into device_session (id, token_hash, install_id)
          values ($1, $2, $3)
          returning id, created_at
        `,
        [sessionId, tokenHash, installId],
      );
      const session = result.rows[0];

      return {
        token,
        session: {
          id: session.id,
          createdAt: session.created_at,
          expiresAt: null,
        },
      };
    },
    async findByToken(token) {
      const tokenHash = hashToken(token);
      const result = await pool.query<{
        banned_at: string | null;
        id: string;
        created_at: string;
      }>(
        `
          select id, created_at, banned_at
          from device_session
          where token_hash = $1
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
        expiresAt: null,
        bannedAt: session.banned_at,
        tokenHash,
      };
    },
    async listActiveSessionIds() {
      const result = await pool.query<{ id: string }>(
        `
          select id
          from device_session
          where banned_at is null
        `,
      );

      return result.rows.map((row) => row.id);
    },
  };
}
