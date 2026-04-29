import { describe, expect, it, vi } from 'vitest';

import { PushTokenRegistrationResponseSchema } from '@circle/contracts';

type TestCurrentSession = {
  createdAt: string;
  expiresAt: string | null;
  id: string;
  user: null;
} | null;
const { clearLegacyUploads, clearToken, mobileShellState, setUploads } =
  vi.hoisted(() => {
    const state = {
      currentSession: null as TestCurrentSession,
      lastUploadId: 'upload-1' as string | null,
      feedSnapshot: [
        {
          id: '22222222-2222-4222-8222-222222222222',
        },
      ] as Array<{ id: string }>,
      sessionResetVersion: 0,
      sessionToken: null as string | null,
      uploadRecovery: [
        {
          uploadId: 'upload-1',
          updatedAt: '2026-04-09T00:00:00.000Z',
        },
      ] as Array<{ uploadId: string; updatedAt: string }>,
      setCurrentSession(session: TestCurrentSession) {
        state.currentSession = session;
      },
      bumpSessionResetVersion() {
        state.sessionResetVersion += 1;
      },
      setFeedSnapshot(feedSnapshot: Array<{ id: string }>) {
        state.feedSnapshot = feedSnapshot;
      },
      setLastUploadId(uploadId: string | null) {
        state.lastUploadId = uploadId;
      },
      setSessionToken(token: string | null) {
        state.sessionToken = token;
      },
      setUploadRecovery(
        uploadRecovery: Array<{ uploadId: string; updatedAt: string }>,
      ) {
        state.uploadRecovery = uploadRecovery;
      },
    };

    return {
      clearLegacyUploads: vi.fn(async () => undefined),
      clearToken: vi.fn(async () => undefined),
      setUploads: vi.fn(async () => undefined),
      mobileShellState: state,
    };
  });

vi.mock('./session-storage', () => ({
  sessionStorage: {
    clearToken,
  },
}));

vi.mock('./upload-recovery-storage', () => ({
  uploadRecoveryStorage: {
    clearLegacyUploads,
    setUploads,
  },
}));

vi.mock('../store/mobile-shell-store', () => ({
  useMobileShellStore: {
    getState: () => mobileShellState,
  },
}));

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

    Reflect.deleteProperty(globalWithOptionalDomException, 'DOMException');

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

  it('clears local auth state after session invalidation responses', async () => {
    clearToken.mockClear();
    mobileShellState.sessionResetVersion = 0;
    mobileShellState.feedSnapshot = [
      {
        id: '22222222-2222-4222-8222-222222222222',
      },
    ];
    mobileShellState.setSessionToken('token-123');
    mobileShellState.setCurrentSession({
      id: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
      createdAt: '2026-04-09T00:00:00.000Z',
      expiresAt: '2026-05-09T00:00:00.000Z',
      user: null,
    });
    const transport = createMobileApiTransport({
      baseUrl: 'https://api.circle.test',
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: 'SESSION_INVALID',
              message: 'Session token is invalid or expired.',
              retryable: false,
            },
          }),
          { status: 401 },
        ),
      ),
    });

    await expect(
      transport(
        { path: '/v1/feed', method: 'GET' },
        PushTokenRegistrationResponseSchema,
      ),
    ).rejects.toThrow('Session token is invalid or expired.');

    expect(clearToken).toHaveBeenCalledTimes(1);
    expect(clearLegacyUploads).toHaveBeenCalledTimes(1);
    expect(setUploads).toHaveBeenCalledWith('token-123', []);
    expect(mobileShellState.sessionToken).toBeNull();
    expect(mobileShellState.currentSession).toBeNull();
    expect(mobileShellState.feedSnapshot).toEqual([]);
    expect(mobileShellState.uploadRecovery).toEqual([]);
    expect(mobileShellState.lastUploadId).toBeNull();
    expect(mobileShellState.sessionResetVersion).toBe(1);
  });
});
