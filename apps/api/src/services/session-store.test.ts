import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';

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
            install_id: 'install-1',
            user_profile_id: null,
            created_at: '2026-04-09T00:00:00.000Z',
            expires_at: '2026-05-09T00:00:00.000Z',
            banned_at: null,
            revoked_at: null,
            display_name: null,
            avatar_url: null,
            auth_providers: [],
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
    expect(created.session.user).toBeNull();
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

  it('recovers cleanly when auth identity creation races on provider subject', async () => {
    let authIdentityInsertAttempts = 0;
    const query = vi.fn(async (queryText: unknown) => {
      const text = typeof queryText === 'string' ? queryText : '';

      if (text === 'begin' || text === 'commit' || text === 'rollback') {
        return { rows: [] } as never;
      }

      if (text.includes('from device_session') && text.includes('for update')) {
        return {
          rows: [
            {
              id: 'session-1',
              install_id: 'install-1',
              user_profile_id: null,
            },
          ],
        } as never;
      }

      if (
        text.includes('from auth_identity') &&
        text.includes('provider_subject')
      ) {
        authIdentityInsertAttempts += 1;
        return authIdentityInsertAttempts === 1
          ? ({ rows: [] } as never)
          : ({ rows: [{ user_profile_id: 'existing-user' }] } as never);
      }

      if (text.includes('insert into auth_identity')) {
        throw {
          code: '23505',
          constraint: 'auth_identity_provider_subject_idx',
        };
      }

      if (text.includes('select') && text.includes('where ds.id = $1')) {
        return {
          rows: [
            {
              id: 'session-2',
              install_id: 'install-1',
              user_profile_id: 'existing-user',
              created_at: '2026-04-09T00:00:00.000Z',
              expires_at: '2026-05-09T00:00:00.000Z',
              banned_at: null,
              revoked_at: null,
              display_name: 'circle user',
              avatar_url: 'https://example.com/avatar.jpg',
              auth_providers: ['google'],
            },
          ],
        } as never;
      }

      return { rows: [] } as never;
    });
    const client = {
      query: query as unknown as PoolClient['query'],
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const store = createPostgresSessionStore(pool);

    const claimed = await store.claimSession({
      currentSession: {
        id: 'session-1',
        createdAt: '2026-04-09T00:00:00.000Z',
        expiresAt: '2026-05-09T00:00:00.000Z',
        bannedAt: null,
        installId: 'install-1',
        revokedAt: null,
        tokenHash: hashToken('x'.repeat(64)),
        user: null,
        userProfileId: null,
      },
      identity: {
        provider: 'google',
        subject: 'google-subject-1',
        email: 'circle@example.com',
        emailVerifiedAt: '2026-04-09T00:00:00.000Z',
        displayName: 'circle user',
        avatarUrl: 'https://example.com/avatar.jpg',
      },
      profile: {
        displayName: 'circle user',
      },
    });

    expect(claimed.session.user).toMatchObject({
      id: 'existing-user',
      authProviders: ['google'],
    });
    expect(client.query).toHaveBeenCalledWith('commit');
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

  it('claims an anonymous session into a durable user-backed session', async () => {
    const store = createInMemorySessionStore({
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    });
    const created = await store.createAnonymousSession();
    const currentSession = await store.findByToken(created.token);

    if (!currentSession) {
      throw new Error('expected an anonymous session');
    }

    const claimed = await store.claimSession({
      currentSession,
      identity: {
        provider: 'google',
        subject: 'google-subject-1',
        email: 'circle@example.com',
        emailVerifiedAt: '2026-04-09T00:00:00.000Z',
        displayName: 'circle user',
        avatarUrl: 'https://example.com/avatar.jpg',
      },
      profile: {
        displayName: 'circle user',
      },
    });

    expect(claimed.token).not.toBe(created.token);
    expect(claimed.session.user).toEqual({
      id: expect.any(String),
      displayName: 'circle user',
      avatarUrl: 'https://example.com/avatar.jpg',
      authProviders: ['google'],
    });
    await expect(store.findByToken(created.token)).resolves.toBeNull();
    await expect(store.findByToken(claimed.token)).resolves.toMatchObject({
      user: claimed.session.user,
      userProfileId: claimed.session.user?.id,
    });
  });

  it('registers an email sign-in on top of an anonymous session', async () => {
    const store = createInMemorySessionStore({
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    });
    const created = await store.createAnonymousSession();
    const currentSession = await store.findByToken(created.token);

    if (!currentSession) {
      throw new Error('expected an anonymous session');
    }

    const registered = await store.registerEmailSession({
      currentSession,
      displayName: 'circle user',
      email: 'circle@example.com',
      password: 'S3cure passphrase!!',
    });

    expect(registered.session.user).toEqual({
      id: expect.any(String),
      displayName: 'circle user',
      avatarUrl: null,
      authProviders: ['password'],
    });
    await expect(store.findByToken(created.token)).resolves.toBeNull();
  });

  it('signs into an existing email account from a new anonymous session', async () => {
    const store = createInMemorySessionStore({
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    });
    const registeredAnonymous = await store.createAnonymousSession();
    const registrationSession = await store.findByToken(
      registeredAnonymous.token,
    );

    if (!registrationSession) {
      throw new Error('expected a registration session');
    }

    const registered = await store.registerEmailSession({
      currentSession: registrationSession,
      displayName: 'circle user',
      email: 'circle@example.com',
      password: 'S3cure passphrase!!',
    });
    const nextAnonymous = await store.createAnonymousSession();
    const loginSession = await store.findByToken(nextAnonymous.token);

    if (!loginSession) {
      throw new Error('expected a login session');
    }

    const loggedIn = await store.loginEmailSession({
      currentSession: loginSession,
      email: 'circle@example.com',
      password: 'S3cure passphrase!!',
    });

    expect(loggedIn.session.user).toEqual(registered.session.user);
    await expect(store.findByToken(nextAnonymous.token)).resolves.toBeNull();
  });

  it('locks email sign-in after repeated invalid passwords', async () => {
    const store = createInMemorySessionStore({
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    });
    const registeredAnonymous = await store.createAnonymousSession();
    const registrationSession = await store.findByToken(
      registeredAnonymous.token,
    );

    if (!registrationSession) {
      throw new Error('expected a registration session');
    }

    await store.registerEmailSession({
      currentSession: registrationSession,
      email: 'circle@example.com',
      password: 'S3cure passphrase!!',
    });

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const nextAnonymous = await store.createAnonymousSession();
      const loginSession = await store.findByToken(nextAnonymous.token);

      if (!loginSession) {
        throw new Error('expected a login session');
      }

      await expect(
        store.loginEmailSession({
          currentSession: loginSession,
          email: 'circle@example.com',
          password: 'wrong-password',
        }),
      ).rejects.toMatchObject({
        code: 'AUTH_INVALID_CREDENTIALS',
      });
    }

    const finalAnonymous = await store.createAnonymousSession();
    const finalLoginSession = await store.findByToken(finalAnonymous.token);

    if (!finalLoginSession) {
      throw new Error('expected a final login session');
    }

    await expect(
      store.loginEmailSession({
        currentSession: finalLoginSession,
        email: 'circle@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toMatchObject({
      code: 'AUTH_TOO_MANY_ATTEMPTS',
      statusCode: 429,
    });
  });
});
