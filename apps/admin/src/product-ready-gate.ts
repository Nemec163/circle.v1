import type {
  FeedHealth,
  ModerationReadiness,
  ModerationStats,
} from '@circle/contracts';

export const privateBetaSeedInventoryMinimum = 30;
export const publicLaunchInventoryTarget = 100;
export const moderationCalibrationRunTarget = 100;
export const greenOverturnRateMaximum = 0.05;

export type ProductReadyGate = {
  blockers: string[];
  counts: {
    calibrationRuns: number;
    greenDecisions: number;
    greenOverturnRate: number | null;
    liveInventory: number;
    readyMissingPlayback: number;
  };
  status: 'ready' | 'blocked' | 'watch';
  targets: {
    calibrationRuns: number;
    greenOverturnRate: number;
    privateBetaInventory: number;
    publicLaunchInventory: number;
  };
  warnings: string[];
};

export function buildProductReadyGate(params: {
  feedHealth: FeedHealth;
  moderationReadiness: ModerationReadiness;
  moderationStats: ModerationStats;
}): ProductReadyGate {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const liveInventory = params.feedHealth.liveInventoryCount;
  const readyMissingPlayback =
    params.feedHealth.moderation.readyWithoutPlaybackCount;
  const calibrationRuns = params.moderationStats.totalRuns;
  const greenDecisions = params.moderationStats.greenDecisions;
  const greenOverturnRate = params.moderationStats.greenOverturnRate;

  if (liveInventory < privateBetaSeedInventoryMinimum) {
    blockers.push('seed_inventory_below_private_beta_minimum');
  }

  if (params.moderationReadiness.status !== 'ready') {
    blockers.push('ai_moderation_not_ready');
  }

  if (calibrationRuns < moderationCalibrationRunTarget) {
    blockers.push('moderation_calibration_sample_below_target');
  }

  if (calibrationRuns >= moderationCalibrationRunTarget) {
    if (greenOverturnRate === null) {
      blockers.push('green_overturn_rate_unmeasured');
    } else if (greenOverturnRate > greenOverturnRateMaximum) {
      blockers.push('green_overturn_rate_above_threshold');
    }
  }

  if (readyMissingPlayback > 0) {
    blockers.push('ready_uploads_missing_playback');
  }

  if (
    liveInventory >= privateBetaSeedInventoryMinimum &&
    liveInventory < publicLaunchInventoryTarget
  ) {
    warnings.push('public_launch_inventory_below_target');
  }

  if (
    params.moderationReadiness.checks.autoPublishGreenEnabled &&
    params.moderationReadiness.status !== 'ready'
  ) {
    blockers.push('auto_publish_green_enabled_while_ai_not_ready');
  }

  return {
    blockers,
    counts: {
      calibrationRuns,
      greenDecisions,
      greenOverturnRate,
      liveInventory,
      readyMissingPlayback,
    },
    status:
      blockers.length > 0 ? 'blocked' : warnings.length > 0 ? 'watch' : 'ready',
    targets: {
      calibrationRuns: moderationCalibrationRunTarget,
      greenOverturnRate: greenOverturnRateMaximum,
      privateBetaInventory: privateBetaSeedInventoryMinimum,
      publicLaunchInventory: publicLaunchInventoryTarget,
    },
    warnings,
  };
}
