import { beforeEach, describe, expect, it, vi } from 'vitest';

const values = new Map<string, string>();

vi.mock('./async-key-value-storage', () => ({
  asyncKeyValueStorage: {
    deleteItem: vi.fn(async (key: string) => {
      values.delete(key);
    }),
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  },
}));

import { sessionStorage } from './session-storage';

describe('session storage', () => {
  beforeEach(() => {
    values.clear();
  });

  it('persists and restores the session snapshot next to the bearer token', async () => {
    await sessionStorage.setRecord({
      token: 'x'.repeat(64),
      session: {
        id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
        createdAt: '2026-04-09T00:00:00.000Z',
        expiresAt: '2026-05-09T00:00:00.000Z',
        user: {
          id: '83819690-e7c8-4c9e-89f2-c3c33016f428',
          displayName: 'circle user',
          avatarUrl: 'https://example.com/avatar.jpg',
          authProviders: ['google'],
        },
      },
    });

    await expect(sessionStorage.getToken()).resolves.toBe('x'.repeat(64));
    await expect(sessionStorage.getSession()).resolves.toMatchObject({
      user: {
        displayName: 'circle user',
        authProviders: ['google'],
      },
    });
  });
});
