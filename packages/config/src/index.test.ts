import { afterEach, describe, expect, it, vi } from 'vitest';

const { Redis, redisOn } = vi.hoisted(() => {
  const redisOnMock = vi.fn();
  const redisInstanceMock = {
    on: redisOnMock,
  };

  return {
    Redis: vi.fn(() => redisInstanceMock),
    redisOn: redisOnMock,
  };
});

vi.mock('ioredis', () => ({
  Redis,
}));

import {
  createRedisConnection,
  loadWorkerEnv,
  resolveRedisCacheUrl,
  resolveRedisQueueUrl,
  resolveRedisRateLimitUrl,
} from './index.js';

afterEach(() => {
  redisOn.mockClear();
  Redis.mockClear();
  vi.restoreAllMocks();
});

describe('createRedisConnection', () => {
  it('logs labeled redis errors when no custom handler is provided', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const error = new Error('redis unavailable');

    createRedisConnection('redis://localhost:6379', { label: 'worker' });
    const handler = redisOn.mock.calls.find((call) => call[0] === 'error')?.[1];

    handler?.(error);

    expect(Redis).toHaveBeenCalledWith('redis://localhost:6379', {
      enableReadyCheck: true,
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    expect(consoleError).toHaveBeenCalledWith(
      '[redis:worker] connection error',
      error,
    );
  });

  it('prefers a custom redis error handler over console logging', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const onError = vi.fn();
    const error = new Error('redis unavailable');

    createRedisConnection('redis://localhost:6379', {
      label: 'worker',
      onError,
    });
    const handler = redisOn.mock.calls.find((call) => call[0] === 'error')?.[1];

    handler?.(error);

    expect(onError).toHaveBeenCalledWith(error);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('redis URL resolution', () => {
  it('prefers purpose-specific redis URLs when configured', () => {
    expect(
      resolveRedisCacheUrl({
        REDIS_URL: 'redis://default:6379',
        REDIS_CACHE_URL: ' redis://cache:6379 ',
      }),
    ).toBe('redis://cache:6379');
    expect(
      resolveRedisQueueUrl({
        REDIS_URL: 'redis://default:6379',
        REDIS_QUEUE_URL: 'redis://queue:6379',
      }),
    ).toBe('redis://queue:6379');
    expect(
      resolveRedisRateLimitUrl({
        REDIS_URL: 'redis://default:6379',
        REDIS_RATE_LIMIT_URL: 'redis://rate-limit:6379',
      }),
    ).toBe('redis://rate-limit:6379');
  });

  it('falls back to the shared redis URL when specific URLs are blank', () => {
    expect(
      resolveRedisCacheUrl({
        REDIS_URL: 'redis://default:6379',
        REDIS_CACHE_URL: ' ',
      }),
    ).toBe('redis://default:6379');
    expect(
      resolveRedisQueueUrl({
        REDIS_URL: 'redis://default:6379',
      }),
    ).toBe('redis://default:6379');
  });
});

describe('worker env', () => {
  it('parses hard-delete retention with a 30-day default', () => {
    expect(
      loadWorkerEnv({
        NODE_ENV: 'test',
      }).WORKER_HARD_DELETE_RETENTION_DAYS,
    ).toBe(30);
    expect(
      loadWorkerEnv({
        NODE_ENV: 'test',
        WORKER_HARD_DELETE_RETENTION_DAYS: '45',
      }).WORKER_HARD_DELETE_RETENTION_DAYS,
    ).toBe(45);
  });
});
