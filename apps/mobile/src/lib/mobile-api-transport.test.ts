import { describe, expect, it, vi } from 'vitest';

import { PushTokenRegistrationResponseSchema } from '@circle/contracts';

import {
  createMobileApiTransport,
  parseResponsePayloadSafely,
} from './mobile-api-transport';

describe('mobile api transport', () => {
  it('falls back safely when the server returns non-JSON markup', async () => {
    const response = new Response('<html>bad gateway</html>', {
      status: 502,
      headers: {
        'Content-Type': 'text/html',
      },
    });

    await expect(parseResponsePayloadSafely(response)).resolves.toEqual({
      rawBody: '<html>bad gateway</html>',
    });
  });

  it('aborts slow requests with a mobile-friendly timeout error', async () => {
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    const transport = createMobileApiTransport({
      baseUrl: 'https://api.circle.test',
      fetchImpl,
      timeoutMs: 5,
    });

    await expect(
      transport(
        { path: '/v1/push-tokens', method: 'POST' },
        PushTokenRegistrationResponseSchema,
      ),
    ).rejects.toThrow(
      'Circle took too long to respond. Check your connection and try again.',
    );
  });

  it('handles abort errors even when DOMException is unavailable', async () => {
    const globalWithOptionalDomException = globalThis as typeof globalThis & {
      DOMException?: typeof DOMException;
    };
    const originalDomException = globalWithOptionalDomException.DOMException;
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });
    const transport = createMobileApiTransport({
      baseUrl: 'https://api.circle.test',
      fetchImpl,
      timeoutMs: 5,
    });

    globalWithOptionalDomException.DOMException = undefined;

    try {
      await expect(
        transport(
          { path: '/v1/push-tokens', method: 'POST' },
          PushTokenRegistrationResponseSchema,
        ),
      ).rejects.toThrow(
        'Circle took too long to respond. Check your connection and try again.',
      );
    } finally {
      globalWithOptionalDomException.DOMException = originalDomException;
    }
  });
});
