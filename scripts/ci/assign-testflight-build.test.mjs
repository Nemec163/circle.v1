import { generateKeyPairSync } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { main } from './assign-testflight-build.mjs';

describe('assign TestFlight build helper', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('surfaces App Store Connect request failures', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(500, { errors: [{ detail: 'temporary failure' }] }),
      ),
    );

    await expect(main(createEnv())).rejects.toThrow(
      /GET \/v1\/builds\?.* failed with 500/u,
    );
  });

  it('assigns a valid build to internal TestFlight groups', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: [
            {
              id: 'build-7',
              attributes: {
                version: '7',
                processingState: 'VALID',
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: [
            {
              id: 'internal-group',
              attributes: {
                name: 'Internal',
                isInternalGroup: true,
                hasAccessToAllBuilds: true,
              },
            },
            {
              id: 'external-group',
              attributes: {
                name: 'External',
                isInternalGroup: false,
                hasAccessToAllBuilds: false,
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(main(createEnv())).resolves.toEqual({
      build: {
        id: 'build-7',
        number: '7',
        processingState: 'VALID',
      },
      groups: [
        {
          id: 'external-group',
          name: 'External',
          isInternalGroup: false,
          hasAccessToAllBuilds: false,
        },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'https://api.appstoreconnect.apple.com/v1/builds/build-7/relationships/betaGroups',
    );
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
      data: [
        {
          type: 'betaGroups',
          id: 'external-group',
        },
      ],
    });
  });
});

function createEnv(overrides = {}) {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });

  return {
    EXPO_ASC_KEY_ID: 'ABC123DEFG',
    EXPO_ASC_ISSUER_ID: '00000000-0000-0000-0000-000000000000',
    EXPO_ASC_API_KEY_P8: privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    }),
    EXPO_ASC_APP_ID: '1234567890',
    ASC_BUILD_NUMBER: '7',
    ASC_ASSIGN_TIMEOUT_SECONDS: '1',
    ASC_ASSIGN_POLL_INTERVAL_SECONDS: '1',
    ...overrides,
  };
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
    },
  });
}
