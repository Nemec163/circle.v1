import { describe, expect, it } from 'vitest';

import {
  buildProductReadySmokeReport,
  exerciseUploadShadow,
  exerciseUgcControls,
  parseProductReadySmokeArgs,
  resolveProductReadySmokeConfig,
} from './product-ready-smoke.mjs';

describe('product-ready smoke helpers', () => {
  it('parses allow-blocked, json, and UGC control flags', () => {
    expect(
      parseProductReadySmokeArgs([
        '--',
        '--allow-blocked',
        '--json',
        '--exercise-upload-shadow',
        '--exercise-ugc-controls',
      ]),
    ).toEqual({
      allowBlocked: true,
      exerciseUploadShadow: true,
      exerciseUgcControls: true,
      json: true,
    });
  });

  it('resolves URLs and admin credentials from env with process precedence', () => {
    const config = resolveProductReadySmokeConfig({
      args: parseProductReadySmokeArgs([]),
      env: {
        CIRCLE_ADMIN_ACTOR: 'ops@circle.test',
        CIRCLE_ADMIN_BASE_URL: 'https://admin.example.test/',
        CIRCLE_ADMIN_SECRET: 'override-secret',
        CIRCLE_API_BASE_URL: 'https://api.example.test/',
      },
      envFile: {
        ADMIN_SESSION_SECRET: 'file-secret',
        VPS_PUBLIC_ADMIN_BASE_URL: 'https://file-admin.example.test',
        VPS_PUBLIC_API_BASE_URL: 'https://file-api.example.test',
      },
    });

    expect(config).toMatchObject({
      adminActor: 'ops@circle.test',
      adminBaseUrl: 'https://admin.example.test',
      adminSecret: 'override-secret',
      apiBaseUrl: 'https://api.example.test',
    });
  });

  it('blocks on the current degraded shared-dev shape', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        liveInventoryCount: 1,
        readinessStatus: 'degraded',
        totalRuns: 0,
        uploadProvider: 'stub',
      }),
    );

    expect(report.status).toBe('blocked');
    expect(report.blockers).toEqual([
      'ai_moderation_not_ready',
      'mux_upload_provider_not_live',
      'openai_api_key_missing',
      'mux_credentials_missing',
      'mux_webhook_secret_missing',
      'seed_inventory_below_private_beta_minimum',
      'moderation_calibration_sample_below_target',
    ]);
    expect(report.counts).toMatchObject({
      calibrationRuns: 0,
      greenDecisions: 0,
      greenOverturnRate: null,
      liveInventory: 1,
    });
    expect(report.nextActions.map((action) => action.code)).toEqual([
      'openai_api_key_missing',
      'mux_credentials_missing',
      'mux_webhook_secret_missing',
      'moderation_calibration_sample_below_target',
    ]);
  });

  it('moves to watch when beta gates pass but public inventory is below target', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        greenOverturnRate: 0.02,
        liveInventoryCount: 40,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
    );

    expect(report.status).toBe('watch');
    expect(report.blockers).toEqual([]);
    expect(report.warnings).toEqual(['public_launch_inventory_below_target']);
    expect(report.nextActions).toEqual([
      {
        code: 'public_launch_inventory_below_target',
        action:
          'Seed 60 more reviewed playable clips before public launch, or keep this as a beta-only warning.',
      },
    ]);
  });

  it('is ready when all product-ready gates pass', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        greenOverturnRate: 0.02,
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
    );

    expect(report.status).toBe('ready');
    expect(report.blockers).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.nextActions).toEqual([]);
    expect(report.publicPages).toMatchObject({
      communityGuidelines: {
        ok: true,
      },
      privacy: {
        ok: true,
      },
      support: {
        ok: true,
      },
      terms: {
        ok: true,
      },
    });
  });

  it('blocks when a required public policy page is unavailable', () => {
    const report = buildProductReadySmokeReport({
      ...createSnapshot({
        greenOverturnRate: 0.02,
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
      publicPages: {
        ...createPublicPagesSnapshot(),
        privacy: {
          body: 'not found',
          headers: {
            contentType: 'text/plain',
          },
          status: 404,
          text: 'not found',
        },
      },
    });

    expect(report.status).toBe('blocked');
    expect(report.blockers).toEqual([
      'public_page_unavailable_privacy',
      'public_page_not_html_privacy',
      'public_page_content_missing_privacy',
    ]);
    expect(report.publicPages.privacy).toMatchObject({
      contentType: 'text/plain',
      ok: false,
      status: 404,
    });
  });

  it('blocks once calibration exists but green overturn rate is unmeasured', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        greenOverturnRate: null,
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
    );

    expect(report.status).toBe('blocked');
    expect(report.blockers).toEqual(['green_overturn_rate_unmeasured']);
  });

  it('blocks once green overturn rate is above the auto-publish threshold', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        greenOverturnRate: 0.08,
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
    );

    expect(report.status).toBe('blocked');
    expect(report.blockers).toEqual(['green_overturn_rate_above_threshold']);
  });

  it('blocks when the opt-in UGC controls probe fails', () => {
    const report = buildProductReadySmokeReport({
      ...createSnapshot({
        greenOverturnRate: 0.02,
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
      ugcControls: {
        blockers: ['ugc_controls_report_submit_failed'],
        status: 'failed',
      },
    });

    expect(report.status).toBe('blocked');
    expect(report.blockers).toEqual(['ugc_controls_report_submit_failed']);
    expect(report.ugcControls).toMatchObject({
      status: 'failed',
    });
  });

  it('blocks when the opt-in upload shadow probe fails', () => {
    const report = buildProductReadySmokeReport({
      ...createSnapshot({
        greenOverturnRate: 0.02,
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
      uploadShadow: {
        blockers: ['upload_shadow_owner_focus_unavailable'],
        status: 'failed',
      },
    });

    expect(report.status).toBe('blocked');
    expect(report.blockers).toEqual(['upload_shadow_owner_focus_unavailable']);
    expect(report.uploadShadow).toMatchObject({
      status: 'failed',
    });
  });

  it('exercises the self-visible upload shadow flow with cleanup', async () => {
    const calls = [];
    let sessionIndex = 0;
    const uploadId = '55555555-5555-4555-8555-555555555555';
    const videoAssetId = '66666666-6666-4666-8666-666666666666';

    const result = await exerciseUploadShadow(
      async (url, options = {}) => {
        const authorization = options.headers?.Authorization ?? null;

        calls.push({
          body: options.body,
          headers: options.headers ?? {},
          method: options.method ?? 'GET',
          url: String(url),
        });

        if (url.endsWith('/v1/session')) {
          sessionIndex += 1;

          return jsonResponse(201, {
            session: {
              createdAt: new Date(0).toISOString(),
              expiresAt: null,
              id:
                sessionIndex === 1
                  ? '11111111-1111-4111-8111-111111111111'
                  : '22222222-2222-4222-8222-222222222222',
              user: null,
            },
            token: sessionIndex === 1 ? 'a'.repeat(64) : 'b'.repeat(64),
          });
        }

        if (url.endsWith('/v1/uploads') && options.method === 'POST') {
          return jsonResponse(201, {
            expiresAt: new Date(60_000).toISOString(),
            maxDurationSeconds: 20,
            status: 'waiting_for_upload',
            uploadId,
            uploadUrl: `https://api.example.test/v1/uploads/${uploadId}/stub-upload`,
          });
        }

        if (url.endsWith(`/v1/uploads/${uploadId}/stub-upload`)) {
          return jsonResponse(200, {
            accepted: true,
          });
        }

        if (url.endsWith(`/v1/uploads/${uploadId}/client-complete`)) {
          return jsonResponse(200, {
            failureCode: null,
            failureMessage: null,
            moderationStatus: 'under_review',
            playbackUrl: null,
            posterUrl: null,
            status: 'processing',
            updatedAt: new Date(0).toISOString(),
            uploadId,
          });
        }

        if (url.endsWith(`/v1/uploads/${uploadId}`)) {
          return jsonResponse(200, {
            failureCode: null,
            failureMessage: null,
            moderationStatus: 'under_review',
            playbackUrl: 'https://stream.example.test/video.m3u8',
            posterUrl: null,
            status: 'ready',
            updatedAt: new Date(0).toISOString(),
            uploadId,
          });
        }

        if (
          url.endsWith('/v1/uploads') &&
          authorization === `Bearer ${'a'.repeat(64)}`
        ) {
          return jsonResponse(200, {
            items: [
              {
                failureCode: null,
                failureMessage: null,
                moderationStatus: 'under_review',
                playbackUrl: 'https://stream.example.test/video.m3u8',
                posterUrl: null,
                status: 'ready',
                updatedAt: new Date(0).toISOString(),
                uploadId,
              },
            ],
          });
        }

        if (
          url ===
            `https://api.example.test/v1/feed?focusUploadId=${uploadId}` &&
          authorization === `Bearer ${'a'.repeat(64)}`
        ) {
          return jsonResponse(200, {
            emptyReason: null,
            items: [
              {
                caption: null,
                creator: {
                  displayName: 'You',
                  id: '11111111-1111-4111-8111-111111111111',
                },
                durationSeconds: 1,
                id: videoAssetId,
                playbackId: 'playback-id',
                playbackUrl: 'https://stream.example.test/video.m3u8',
                posterUrl: null,
                publishedAt: new Date(0).toISOString(),
                viewerContext: {
                  moderationStatus: 'under_review',
                  relation: 'own_upload',
                  uploadId,
                },
              },
            ],
          });
        }

        if (
          url === 'https://api.example.test/v1/feed' &&
          authorization === `Bearer ${'b'.repeat(64)}`
        ) {
          return jsonResponse(200, {
            emptyReason: 'inventory_empty',
            items: [],
          });
        }

        if (
          url ===
            `https://api.example.test/v1/feed?focusUploadId=${uploadId}` &&
          authorization === `Bearer ${'b'.repeat(64)}`
        ) {
          return jsonResponse(200, {
            emptyReason: 'inventory_empty',
            items: [],
          });
        }

        if (url.endsWith(`/v1/moderation/uploads/${uploadId}/action`)) {
          return jsonResponse(200, {
            moderationStatus: 'rejected',
            uploadId,
          });
        }

        return jsonResponse(404, {
          error: 'not found',
        });
      },
      {
        apiBaseUrl: 'https://api.example.test',
        adminActor: 'ops@circle.test',
        adminSecret: 'admin-secret',
        uploadShadowPollMs: 1,
        uploadShadowWaitMs: 10,
        uploadSmokeClipPath: null,
      },
      {
        body: {
          uploadProvider: 'stub',
        },
        status: 200,
      },
    );

    expect(result).toEqual({
      cleanupRejected: true,
      ownerFocusedFeedSelfVisible: true,
      ownerUploadListVisible: true,
      readyStatus: 'ready',
      strangerFeedAbsent: true,
      strangerFocusedFeedAbsent: true,
      uploadId,
      uploadModerationStatus: 'under_review',
      status: 'passed',
    });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST https://api.example.test/v1/session',
      'POST https://api.example.test/v1/session',
      'POST https://api.example.test/v1/uploads',
      `PUT https://api.example.test/v1/uploads/${uploadId}/stub-upload`,
      `POST https://api.example.test/v1/uploads/${uploadId}/client-complete`,
      `GET https://api.example.test/v1/uploads/${uploadId}`,
      'GET https://api.example.test/v1/uploads',
      `GET https://api.example.test/v1/feed?focusUploadId=${uploadId}`,
      'GET https://api.example.test/v1/feed',
      `GET https://api.example.test/v1/feed?focusUploadId=${uploadId}`,
      `POST https://api.example.test/v1/moderation/uploads/${uploadId}/action`,
    ]);
    expect(calls[2].headers).toMatchObject({
      Authorization: `Bearer ${'a'.repeat(64)}`,
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(calls[2].body)).toMatchObject({
      preflight: {
        frames: [
          {
            mimeType: 'image/png',
          },
        ],
      },
    });
    expect(calls[3].headers).toMatchObject({
      Authorization: `Bearer ${'a'.repeat(64)}`,
      'Content-Type': 'video/mp4',
    });
    expect(calls[10].headers).toMatchObject({
      'Content-Type': 'application/json',
      'x-circle-admin-actor': 'ops@circle.test',
      'x-circle-admin-secret': 'admin-secret',
    });
    expect(JSON.parse(calls[10].body)).toEqual({
      action: 'reject',
    });
  });

  it('exercises report and hide controls with an isolated smoke session', async () => {
    const calls = [];
    let adminReportCalls = 0;
    let feedCalls = 0;

    const result = await exerciseUgcControls(
      async (url, options = {}) => {
        calls.push({
          body: options.body,
          headers: options.headers ?? {},
          method: options.method ?? 'GET',
          url: String(url),
        });

        if (url.endsWith('/v1/session')) {
          return jsonResponse(201, {
            session: {
              createdAt: new Date(0).toISOString(),
              expiresAt: null,
              id: '11111111-1111-4111-8111-111111111111',
              user: null,
            },
            token: 'a'.repeat(64),
          });
        }

        if (url.endsWith('/v1/feed')) {
          feedCalls += 1;

          return jsonResponse(200, {
            emptyReason: feedCalls === 1 ? null : 'inventory_empty',
            items:
              feedCalls === 1
                ? [
                    {
                      caption: null,
                      creator: {
                        displayName: 'Seed',
                        id: '22222222-2222-4222-8222-222222222222',
                      },
                      durationSeconds: 1,
                      id: '33333333-3333-4333-8333-333333333333',
                      playbackId: 'playback-id',
                      playbackUrl: 'https://stream.example.test/video.m3u8',
                      posterUrl: null,
                      publishedAt: new Date(0).toISOString(),
                    },
                  ]
                : [],
          });
        }

        if (url.endsWith('/v1/reports')) {
          return jsonResponse(201, {
            createdAt: new Date(0).toISOString(),
            id: '44444444-4444-4444-8444-444444444444',
            reason: 'spam',
            status: 'open',
            videoAssetId: '33333333-3333-4333-8333-333333333333',
          });
        }

        if (url.endsWith('/v1/moderation/reports?limit=100')) {
          adminReportCalls += 1;

          return jsonResponse(200, {
            items:
              adminReportCalls === 1
                ? [
                    {
                      createdAt: new Date(0).toISOString(),
                      details: 'Product-ready smoke UGC controls probe.',
                      id: '44444444-4444-4444-8444-444444444444',
                      playbackId: 'playback-id',
                      playbackUrl: 'https://stream.example.test/video.m3u8',
                      posterUrl: null,
                      reason: 'spam',
                      reporterSessionId: '11111111-1111-4111-8111-111111111111',
                      status: 'open',
                      uploadId: null,
                      videoAssetId: '33333333-3333-4333-8333-333333333333',
                    },
                  ]
                : [],
            nextCursor: null,
          });
        }

        if (
          url.endsWith(
            '/v1/moderation/reports/44444444-4444-4444-8444-444444444444/resolve',
          )
        ) {
          return jsonResponse(200, {
            createdAt: new Date(0).toISOString(),
            details: 'Product-ready smoke UGC controls probe.',
            id: '44444444-4444-4444-8444-444444444444',
            playbackId: 'playback-id',
            playbackUrl: 'https://stream.example.test/video.m3u8',
            posterUrl: null,
            reason: 'spam',
            reporterSessionId: '11111111-1111-4111-8111-111111111111',
            status: 'dismissed',
            uploadId: null,
            videoAssetId: '33333333-3333-4333-8333-333333333333',
          });
        }

        if (
          url.endsWith(
            '/v1/feed/creators/22222222-2222-4222-8222-222222222222/hide',
          )
        ) {
          return jsonResponse(200, {
            creatorId: '22222222-2222-4222-8222-222222222222',
            hidden: true,
          });
        }

        if (url.endsWith('/v1/feed/next')) {
          return jsonResponse(200, {
            emptyReason: 'inventory_empty',
            item: null,
          });
        }

        return jsonResponse(404, {
          error: 'not found',
        });
      },
      {
        apiBaseUrl: 'https://api.example.test',
        adminActor: 'ops@circle.test',
        adminSecret: 'admin-secret',
      },
      {
        body: {
          features: {
            reportingEnabled: true,
          },
          moderation: {
            reportReasons: ['spam'],
          },
        },
        status: 200,
      },
    );

    expect(result).toEqual({
      adminReportVisible: true,
      creatorId: '22222222-2222-4222-8222-222222222222',
      hiddenCreatorAbsentFromFeed: true,
      hiddenCreatorAbsentFromNext: true,
      reportAbsentAfterDismiss: true,
      reportDismissed: true,
      reportId: '44444444-4444-4444-8444-444444444444',
      status: 'passed',
    });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST https://api.example.test/v1/session',
      'GET https://api.example.test/v1/feed',
      'POST https://api.example.test/v1/reports',
      'GET https://api.example.test/v1/moderation/reports?limit=100',
      'POST https://api.example.test/v1/moderation/reports/44444444-4444-4444-8444-444444444444/resolve',
      'GET https://api.example.test/v1/moderation/reports?limit=100',
      'POST https://api.example.test/v1/feed/creators/22222222-2222-4222-8222-222222222222/hide',
      'GET https://api.example.test/v1/feed',
      'GET https://api.example.test/v1/feed/next',
    ]);
    expect(calls[2].headers).toMatchObject({
      Authorization: `Bearer ${'a'.repeat(64)}`,
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(calls[2].body)).toMatchObject({
      reason: 'spam',
      videoAssetId: '33333333-3333-4333-8333-333333333333',
    });
    expect(calls[3].headers).toMatchObject({
      'x-circle-admin-actor': 'ops@circle.test',
      'x-circle-admin-secret': 'admin-secret',
    });
    expect(calls[4].headers).toMatchObject({
      'Content-Type': 'application/json',
      'x-circle-admin-actor': 'ops@circle.test',
      'x-circle-admin-secret': 'admin-secret',
    });
    expect(JSON.parse(calls[4].body)).toEqual({
      status: 'dismissed',
    });
  });
});

function createSnapshot({
  greenDecisions = 0,
  greenOverturnRate = null,
  liveInventoryCount,
  readinessStatus,
  totalRuns,
  uploadProvider,
}) {
  return {
    adminIngress: {
      body: null,
      status: 401,
    },
    feedHealth: {
      body: {
        liveInventoryCount,
        moderation: {
          readyWithoutPlaybackCount: 0,
        },
      },
      status: 200,
    },
    health: {
      body: {
        ok: true,
      },
      status: 200,
    },
    readiness: {
      body: {
        blockers:
          readinessStatus === 'ready'
            ? []
            : [
                'openai_api_key_missing',
                'mux_credentials_missing',
                'mux_webhook_secret_missing',
              ],
        checks: {
          autoPublishGreenEnabled: false,
        },
        status: readinessStatus,
        uploadProvider,
      },
      status: 200,
    },
    readinessUnauth: {
      body: null,
      status: 401,
    },
    runtimeConfig: {
      body: {},
      status: 200,
    },
    stats: {
      body: {
        greenDecisions,
        greenOverturnRate,
        totalRuns,
      },
      status: 200,
    },
    publicPages: createPublicPagesSnapshot(),
  };
}

function createPublicPagesSnapshot() {
  return {
    communityGuidelines: htmlResult(
      'Circle Community Guidelines support@circle.app',
    ),
    privacy: htmlResult('Circle Privacy Policy support@circle.app'),
    support: htmlResult('Circle Support support@circle.app'),
    terms: htmlResult('Circle Terms Of Service support@circle.app'),
  };
}

function htmlResult(text) {
  return {
    body: text,
    headers: {
      cacheControl: 'public, max-age=300',
      contentType: 'text/html; charset=utf-8',
    },
    status: 200,
    text,
  };
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
    },
    status,
  });
}
