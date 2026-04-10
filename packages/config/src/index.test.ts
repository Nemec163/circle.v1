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

import { createRedisConnection } from './index.js';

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
