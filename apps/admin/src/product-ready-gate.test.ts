import type { ModerationReadiness } from '@circle/contracts';
import { describe, expect, it } from 'vitest';

import { buildProductReadyGate } from './product-ready-gate';

describe('product-ready gate', () => {
  it('blocks when inventory, AI readiness, and calibration are below target', () => {
    const gate = buildProductReadyGate({
      feedHealth: createFeedHealth({
        liveInventoryCount: 1,
      }),
      moderationReadiness: createModerationReadiness({
        status: 'degraded',
      }),
      moderationStats: createModerationStats({
        greenOverturnRate: null,
        totalRuns: 0,
      }),
    });

    expect(gate.status).toBe('blocked');
    expect(gate.blockers).toEqual([
      'seed_inventory_below_private_beta_minimum',
      'ai_moderation_not_ready',
      'moderation_calibration_sample_below_target',
    ]);
    expect(gate.counts.liveInventory).toBe(1);
  });

  it('moves to watch when private beta gates pass but public inventory is low', () => {
    const gate = buildProductReadyGate({
      feedHealth: createFeedHealth({
        liveInventoryCount: 40,
      }),
      moderationReadiness: createModerationReadiness({
        status: 'ready',
      }),
      moderationStats: createModerationStats({
        greenOverturnRate: 0.02,
        totalRuns: 120,
      }),
    });

    expect(gate.status).toBe('watch');
    expect(gate.blockers).toEqual([]);
    expect(gate.warnings).toEqual(['public_launch_inventory_below_target']);
  });

  it('is ready when inventory, AI readiness, and calibration pass', () => {
    const gate = buildProductReadyGate({
      feedHealth: createFeedHealth({
        liveInventoryCount: 120,
      }),
      moderationReadiness: createModerationReadiness({
        status: 'ready',
      }),
      moderationStats: createModerationStats({
        greenOverturnRate: 0.02,
        totalRuns: 120,
      }),
    });

    expect(gate.status).toBe('ready');
    expect(gate.blockers).toEqual([]);
    expect(gate.warnings).toEqual([]);
  });

  it('blocks when calibration exists but green overturn rate is unmeasured', () => {
    const gate = buildProductReadyGate({
      feedHealth: createFeedHealth({
        liveInventoryCount: 120,
      }),
      moderationReadiness: createModerationReadiness({
        status: 'ready',
      }),
      moderationStats: createModerationStats({
        greenOverturnRate: null,
        totalRuns: 120,
      }),
    });

    expect(gate.status).toBe('blocked');
    expect(gate.blockers).toEqual(['green_overturn_rate_unmeasured']);
  });

  it('blocks when calibrated green overturn rate is above threshold', () => {
    const gate = buildProductReadyGate({
      feedHealth: createFeedHealth({
        liveInventoryCount: 120,
      }),
      moderationReadiness: createModerationReadiness({
        status: 'ready',
      }),
      moderationStats: createModerationStats({
        greenOverturnRate: 0.08,
        totalRuns: 120,
      }),
    });

    expect(gate.status).toBe('blocked');
    expect(gate.blockers).toEqual(['green_overturn_rate_above_threshold']);
  });
});

function createFeedHealth(overrides: { liveInventoryCount: number }) {
  return {
    liveInventoryCount: overrides.liveInventoryCount,
    liveInventory: [],
    moderation: {
      processingCount: 0,
      queueCount: 0,
      readyPublishedCount: overrides.liveInventoryCount,
      readyRejectedCount: 0,
      readyUnderReviewCount: 0,
      readyWithoutPlaybackCount: 0,
    },
  };
}

function createModerationReadiness(overrides: {
  status: 'ready' | 'degraded';
}): ModerationReadiness {
  return {
    status: overrides.status,
    uploadProvider: overrides.status === 'ready' ? 'mux' : 'stub',
    checks: {
      autoPublishGreenEnabled: false,
      moderationEnabled: true,
      muxCredentialsConfigured: overrides.status === 'ready',
      muxWebhookConfigured: overrides.status === 'ready',
      openaiConfigured: overrides.status === 'ready',
      preflightEnabled: true,
      transcriptEnabled: true,
    },
    capabilities: {
      asyncEvidenceEnrichment: overrides.status === 'ready',
      muxDirectUploads: overrides.status === 'ready',
      muxWebhookIngestion: overrides.status === 'ready',
      preflightImageModeration: overrides.status === 'ready',
      transcriptModeration: overrides.status === 'ready',
    },
    blockers: overrides.status === 'ready' ? [] : ['openai_api_key_missing'],
  };
}

function createModerationStats(overrides: {
  greenOverturnRate?: number | null;
  totalRuns: number;
}) {
  return {
    totalRuns: overrides.totalRuns,
    runsByOutcome: {
      green: overrides.totalRuns,
      gray: 0,
      red: 0,
    },
    decidedByModerator: 0,
    greenDecisions: 0,
    greenOverturns: 0,
    greenOverturnRate: overrides.greenOverturnRate ?? null,
    grayApprovals: 0,
    autoPublished: 0,
  };
}
