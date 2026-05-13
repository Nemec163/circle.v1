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

  it('assigns a valid build to assignable external TestFlight groups', async () => {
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

  it('can inspect a valid build without assigning groups', async () => {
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
                uploadedDate: '2026-05-12T11:40:00Z',
                expired: false,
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
                name: 'App Store Connect Users',
                isInternalGroup: true,
                hasAccessToAllBuilds: true,
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: {
            id: 'beta-detail-7',
            attributes: {
              autoNotifyEnabled: false,
              internalBuildState: 'IN_BETA_TESTING',
              externalBuildState: 'NOT_AVAILABLE_FOR_BETA_TESTING',
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: [
            {
              id: 'internal-group',
              attributes: {
                name: 'App Store Connect Users',
                isInternalGroup: true,
                hasAccessToAllBuilds: true,
              },
            },
          ],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await main(createEnv({ ASC_INSPECT_ONLY: 'true' }));

    expect(result).toMatchObject({
      build: {
        id: 'build-7',
        number: '7',
        processingState: 'VALID',
      },
      buildBetaDetail: {
        autoNotifyEnabled: false,
        internalBuildState: 'IN_BETA_TESTING',
        externalBuildState: 'NOT_AVAILABLE_FOR_BETA_TESTING',
      },
      allBetaGroups: [
        {
          name: 'App Store Connect Users',
          isInternalGroup: true,
          hasAccessToAllBuilds: true,
        },
      ],
      autoAccessBetaGroups: [
        {
          name: 'App Store Connect Users',
          isInternalGroup: true,
          hasAccessToAllBuilds: true,
        },
      ],
      assignableBetaGroups: [],
      assignedBetaGroups: [
        {
          name: 'App Store Connect Users',
          isInternalGroup: true,
          hasAccessToAllBuilds: true,
        },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'https://api.appstoreconnect.apple.com/v1/builds/build-7/buildBetaDetail',
    );
    expect(fetchMock.mock.calls[3][0]).toBe(
      'https://api.appstoreconnect.apple.com/v1/builds/build-7/betaGroups?limit=200',
    );
  });

  it('treats unsupported direct beta-group reads as unavailable inspect data', async () => {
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
              id: 'qa-group',
              attributes: {
                name: 'QA',
                isInternalGroup: true,
                hasAccessToAllBuilds: true,
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: {
            id: 'build-7',
            attributes: {
              autoNotifyEnabled: true,
              internalBuildState: 'IN_BETA_TESTING',
              externalBuildState: 'READY_FOR_BETA_SUBMISSION',
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(403, {
          errors: [
            {
              detail:
                "The relationship 'betaGroups' does not allow 'GET_RELATED'.",
            },
          ],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await main(createEnv({ ASC_INSPECT_ONLY: 'true' }));

    expect(result).toMatchObject({
      build: {
        id: 'build-7',
        number: '7',
        processingState: 'VALID',
      },
      buildBetaDetail: {
        autoNotifyEnabled: true,
        internalBuildState: 'IN_BETA_TESTING',
        externalBuildState: 'READY_FOR_BETA_SUBMISSION',
      },
      autoAccessBetaGroups: [
        {
          name: 'QA',
          isInternalGroup: true,
          hasAccessToAllBuilds: true,
        },
      ],
      assignedBetaGroups: [],
      assignedBetaGroupsUnavailableReason:
        'App Store Connect does not expose direct build beta-group reads for this build relationship.',
    });
    expect(result).not.toHaveProperty('assignedBetaGroupsError');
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
