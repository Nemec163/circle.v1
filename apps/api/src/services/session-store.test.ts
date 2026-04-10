import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';

import {
  createInMemorySessionStore,
  createPostgresSessionStore,
  hashToken,
} from './session-store.js';

describe('createPostgresSessionStore', () => {
  it('creates and looks up anonymous sessions through the database pool', async () => {
    const query = vi
      .fn<Pool['query']>()
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1',
            created_at: '2026-04-09T00:00:00.000Z',
            expires_at: '2026-05-09T00:00:00.000Z',
          },
        ],
      } as never)
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1',
            created_at: '2026-04-09T00:00:00.000Z',
            expires_at: '2026-05-09T00:00:00.000Z',
          },
        ],
      } as never);
    const pool = { query } as unknown as Pool;
    const store = createPostgresSessionStore(pool);

    const created = await store.createAnonymousSession();
    const found = await store.findByToken(created.token);

    expect(query).toHaveBeenCalledTimes(2);
    expect(created.session.id).toBe('a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1');
    expect(created.session.expiresAt).toBe('2026-05-09T00:00:00.000Z');
    expect(found).toMatchObject({
      id: 'a0f8b1a1-fdb6-45c8-9509-1bb988fef3b1',
      expiresAt: '2026-05-09T00:00:00.000Z',
      tokenHash: hashToken(created.token),
    });
    expect(query.mock.calls[1]?.[0]).toContain('expires_at > now()');
  });

  it('pages active session ids through a bounded query', async () => {
    const query = vi.fn<Pool['query']>().mockResolvedValue({
      rows: [
        { id: '00000000-0000-4000-8000-000000000010' },
        { id: '00000000-0000-4000-8000-000000000011' },
      ],
    } as never);
    const pool = { query } as unknown as Pool;
    const store = createPostgresSessionStore(pool);

    const ids = await store.listActiveSessionIds({
      afterId: '00000000-0000-4000-8000-000000000009',
      limit: 2,
    });

    expect(ids).toEqual([
      '00000000-0000-4000-8000-000000000010',
      '00000000-0000-4000-8000-000000000011',
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('limit $2'), [
      '00000000-0000-4000-8000-000000000009',
      2,
    ]);
  });
});

describe('createInMemorySessionStore', () => {
  it('expires stale sessions before lookup and paging', async () => {
    let currentTime = Date.parse('2026-04-09T00:00:00.000Z');
    const store = createInMemorySessionStore({
      now: () => new Date(currentTime),
      sessionTtlMs: 1_000,
    });

    const created = await store.createAnonymousSession();

    currentTime += 1_500;

    await expect(store.findByToken(created.token)).resolves.toBeNull();
    await expect(store.listActiveSessionIds()).resolves.toEqual([]);
  });
});
