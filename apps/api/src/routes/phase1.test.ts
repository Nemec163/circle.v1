import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';
import { loadEnv } from '../config/env.js';

const seededEnv = loadEnv({
  NODE_ENV: 'test',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET: 'change-me',
  SEED_VIDEO_ONE_URL: 'https://example.com/one.m3u8',
  SEED_VIDEO_ONE_POSTER_URL: 'https://example.com/one.jpg',
  SEED_VIDEO_TWO_URL: 'https://example.com/two.m3u8',
  SEED_VIDEO_TWO_POSTER_URL: 'https://example.com/two.jpg',
  SEED_VIDEO_THREE_URL: 'https://example.com/three.m3u8',
  SEED_VIDEO_THREE_POSTER_URL: 'https://example.com/three.jpg',
});

describe('phase 1 API routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('creates anonymous sessions with opaque tokens and hash-only server lookup', async () => {
    app = await buildApp({ env: seededEnv });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });

    expect(response.statusCode).toBe(201);
    const payload = response.json();

    expect(payload.token).toHaveLength(64);
    const storedSession = await app.services.sessions.findByToken(
      payload.token,
    );
    expect(storedSession).not.toBeNull();
    expect(storedSession?.tokenHash).not.toBe(payload.token);
  });

  it('returns runtime config from env defaults', async () => {
    app = await buildApp({ env: seededEnv });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/config',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      recording: {
        maxDurationSeconds: seededEnv.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
      },
      feed: {
        prefetchDepth: seededEnv.RUNTIME_PREFETCH_DEPTH,
      },
      features: {
        feedEnabled: true,
        uploadsEnabled: true,
      },
    });
  });

  it('serves seeded feed items without immediate repeats for the same session', async () => {
    app = await buildApp({ env: seededEnv });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });
    const { token } = sessionResponse.json();

    const first = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    const second = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json().item.id).not.toBe(second.json().item.id);
  });

  it('returns an intentional empty state when no seed inventory exists', async () => {
    app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        API_BASE_URL: 'http://localhost:3001',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
        REDIS_URL: 'redis://localhost:6391',
        ADMIN_SESSION_SECRET: 'change-me',
      }),
    });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/session/anonymous',
    });
    const { token } = sessionResponse.json();

    const response = await app.inject({
      method: 'GET',
      url: '/v1/feed/next',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      item: null,
      emptyReason: 'inventory_empty',
    });
  });
});
