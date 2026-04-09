import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';

import { createPostgresSessionStore, hashToken } from './session-store.js';

describe('createPostgresSessionStore', () => {
  it('creates and looks up anonymous sessions through the database pool', async () => {
    const query = vi
      .fn<Pool['query']>()
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1',
            created_at: '2026-04-09T00:00:00.000Z',
          },
        ],
      } as never)
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1',
            created_at: '2026-04-09T00:00:00.000Z',
          },
        ],
      } as never);
    const pool = { query } as unknown as Pool;
    const store = createPostgresSessionStore(pool);

    const created = await store.createAnonymousSession();
    const found = await store.findByToken(created.token);

    expect(query).toHaveBeenCalledTimes(2);
    expect(created.session.id).toBe('a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1');
    expect(found).toMatchObject({
      id: 'a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1',
      tokenHash: hashToken(created.token),
    });
  });
});
