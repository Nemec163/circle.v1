import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { AnonymousSessionResponse, Session } from '@circle/contracts';

export type StoredSession = Session & {
  tokenHash: string;
};

export interface SessionStore {
  createAnonymousSession(): AnonymousSessionResponse;
  findByToken(token: string): StoredSession | null;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createInMemorySessionStore(): SessionStore {
  const sessionsByHash = new Map<string, StoredSession>();

  return {
    createAnonymousSession() {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);
      const session: StoredSession = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        expiresAt: null,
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
    findByToken(token) {
      return sessionsByHash.get(hashToken(token)) ?? null;
    },
  };
}
