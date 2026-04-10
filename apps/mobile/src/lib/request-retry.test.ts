import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '@circle/api-client';

import {
  isRetryableRequestError,
  retryRequest,
  shouldRetryRequest,
} from './request-retry';

describe('request retry helpers', () => {
  it('retries transient HTTP failures but not permanent client errors', () => {
    expect(
      isRetryableRequestError(
        new ApiClientError('rate limited', 429, {
          error: {
            code: 'rate_limited',
            message: 'slow down',
            retryable: true,
          },
        }),
      ),
    ).toBe(true);
    expect(
      isRetryableRequestError(
        new ApiClientError('bad request', 400, {
          error: {
            code: 'bad_request',
            message: 'nope',
            retryable: false,
          },
        }),
      ),
    ).toBe(false);
    expect(shouldRetryRequest(1, new Error('socket hung up'), 2)).toBe(true);
    expect(shouldRetryRequest(3, new Error('socket hung up'), 2)).toBe(false);
  });

  it('retries until the operation succeeds within the retry budget', async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce('ok');

    await expect(retryRequest(operation, 2)).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
  });
});
