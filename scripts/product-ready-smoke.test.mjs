import { describe, expect, it } from 'vitest';

import {
  buildProductReadySmokeReport,
  parseProductReadySmokeArgs,
  resolveProductReadySmokeConfig,
} from './product-ready-smoke.mjs';

describe('product-ready smoke helpers', () => {
  it('parses allow-blocked and json flags', () => {
    expect(
      parseProductReadySmokeArgs(['--', '--allow-blocked', '--json']),
    ).toEqual({
      allowBlocked: true,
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
      liveInventory: 1,
    });
  });

  it('moves to watch when beta gates pass but public inventory is below target', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        liveInventoryCount: 40,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
    );

    expect(report.status).toBe('watch');
    expect(report.blockers).toEqual([]);
    expect(report.warnings).toEqual(['public_launch_inventory_below_target']);
  });

  it('is ready when all product-ready gates pass', () => {
    const report = buildProductReadySmokeReport(
      createSnapshot({
        liveInventoryCount: 120,
        readinessStatus: 'ready',
        totalRuns: 120,
        uploadProvider: 'mux',
      }),
    );

    expect(report.status).toBe('ready');
    expect(report.blockers).toEqual([]);
    expect(report.warnings).toEqual([]);
  });
});

function createSnapshot({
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
        totalRuns,
      },
      status: 200,
    },
  };
}
