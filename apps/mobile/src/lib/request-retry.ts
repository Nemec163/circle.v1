import { ApiClientError } from '@circle/api-client';

export const MOBILE_REQUEST_MAX_RETRIES = 2;

export function isRetryableRequestError(error: unknown) {
  if (error instanceof ApiClientError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }

  return true;
}

export function shouldRetryRequest(
  failureCount: number,
  error: unknown,
  maxRetries = MOBILE_REQUEST_MAX_RETRIES,
) {
  return failureCount <= maxRetries && isRetryableRequestError(error);
}

export async function retryRequest<T>(
  operation: () => Promise<T>,
  maxRetries = MOBILE_REQUEST_MAX_RETRIES,
) {
  let failureCount = 0;

  while (true) {
    try {
      return await operation();
    } catch (error) {
      failureCount += 1;

      if (!shouldRetryRequest(failureCount, error, maxRetries)) {
        throw error;
      }

      await sleep(250 * failureCount);
    }
  }
}

function sleep(delayMs: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}
