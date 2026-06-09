import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { ROOT_DIR, parseEnvFile } from './local-dev.mjs';

const ENV_FILE_NAME = '.env.vps.dev';
const DEFAULT_API_BASE_URL = 'https://api.circle.nemec.app';
const DEFAULT_ADMIN_BASE_URL = 'https://circle.nemec.app';
export const privateBetaSeedInventoryMinimum = 30;
export const publicLaunchInventoryTarget = 100;
export const moderationCalibrationRunTarget = 100;

export function parseProductReadySmokeArgs(argv) {
  const args = {
    allowBlocked: false,
    exerciseUgcControls: false,
    json: false,
  };

  for (const arg of argv) {
    if (arg === '--') {
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      return {
        ...args,
        help: true,
      };
    }

    if (arg === '--allow-blocked') {
      args.allowBlocked = true;
      continue;
    }

    if (arg === '--json') {
      args.json = true;
      continue;
    }

    if (arg === '--exercise-ugc-controls') {
      args.exerciseUgcControls = true;
      continue;
    }

    throw new Error(`Unknown product-ready smoke option: ${arg}`);
  }

  return args;
}

export function resolveProductReadySmokeConfig({
  args,
  env = process.env,
  envFile = {},
}) {
  const mergedEnv = {
    ...envFile,
    ...env,
  };
  const apiBaseUrl = normalizeBaseUrl(
    mergedEnv.CIRCLE_API_BASE_URL ??
      mergedEnv.VPS_PUBLIC_API_BASE_URL ??
      mergedEnv.API_BASE_URL ??
      DEFAULT_API_BASE_URL,
  );
  const adminBaseUrl = normalizeBaseUrl(
    mergedEnv.CIRCLE_ADMIN_BASE_URL ??
      mergedEnv.VPS_PUBLIC_ADMIN_BASE_URL ??
      mergedEnv.ADMIN_PUBLIC_BASE_URL ??
      DEFAULT_ADMIN_BASE_URL,
  );
  const adminSecret =
    mergedEnv.CIRCLE_ADMIN_SECRET ?? mergedEnv.ADMIN_SESSION_SECRET ?? '';
  const adminActor =
    mergedEnv.CIRCLE_ADMIN_ACTOR ?? 'product-ready-smoke@circle.local';

  const missing = [];

  if (!apiBaseUrl) {
    missing.push('CIRCLE_API_BASE_URL or VPS_PUBLIC_API_BASE_URL');
  }

  if (!adminBaseUrl) {
    missing.push('CIRCLE_ADMIN_BASE_URL or VPS_PUBLIC_ADMIN_BASE_URL');
  }

  if (!adminSecret) {
    missing.push('CIRCLE_ADMIN_SECRET or ADMIN_SESSION_SECRET');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing product-ready smoke config: ${missing.join(', ')}`,
    );
  }

  return {
    adminActor,
    adminBaseUrl,
    adminSecret,
    allowBlocked: args.allowBlocked,
    apiBaseUrl,
    exerciseUgcControls: args.exerciseUgcControls,
    json: args.json,
  };
}

export async function runProductReadySmoke(config, deps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const snapshot = await fetchProductReadySnapshot(fetchImpl, config);
  const report = buildProductReadySmokeReport(snapshot);

  printProductReadySmokeReport(report, config);

  if (report.status !== 'ready' && !config.allowBlocked) {
    throw new ProductReadySmokeError(report);
  }

  return report;
}

export async function fetchProductReadySnapshot(fetchImpl, config) {
  const adminHeadersValue = adminHeaders(config);
  const [
    health,
    runtimeConfig,
    adminIngress,
    readinessUnauth,
    readiness,
    feedHealth,
    stats,
  ] = await Promise.all([
    request(fetchImpl, `${config.apiBaseUrl}/health`),
    request(fetchImpl, `${config.apiBaseUrl}/v1/config`),
    request(fetchImpl, `${config.adminBaseUrl}/`, {
      redirect: 'manual',
    }),
    request(fetchImpl, `${config.apiBaseUrl}/v1/moderation/readiness`),
    request(fetchImpl, `${config.apiBaseUrl}/v1/moderation/readiness`, {
      headers: adminHeadersValue,
    }),
    request(fetchImpl, `${config.apiBaseUrl}/v1/moderation/feed-health`, {
      headers: adminHeadersValue,
    }),
    request(fetchImpl, `${config.apiBaseUrl}/v1/moderation/stats?days=30`, {
      headers: adminHeadersValue,
    }),
  ]);

  const snapshot = {
    adminIngress,
    feedHealth,
    health,
    readiness,
    readinessUnauth,
    runtimeConfig,
    stats,
  };

  if (config.exerciseUgcControls) {
    snapshot.ugcControls = await exerciseUgcControls(
      fetchImpl,
      config,
      runtimeConfig,
    );
  }

  return snapshot;
}

export function buildProductReadySmokeReport(snapshot) {
  const blockers = [];
  const warnings = [];
  const readiness = statusOk(snapshot.readiness)
    ? snapshot.readiness.body
    : null;
  const feedHealth = statusOk(snapshot.feedHealth)
    ? snapshot.feedHealth.body
    : null;
  const stats = statusOk(snapshot.stats) ? snapshot.stats.body : null;

  if (!statusOk(snapshot.health) || snapshot.health.body?.ok !== true) {
    blockers.push('api_health_unavailable');
  }

  if (!statusOk(snapshot.runtimeConfig)) {
    blockers.push('runtime_config_unavailable');
  }

  if (!isProtectedStatus(snapshot.adminIngress.status)) {
    blockers.push('admin_ingress_not_protected');
  }

  if (!isProtectedStatus(snapshot.readinessUnauth.status)) {
    blockers.push('moderation_readiness_publicly_accessible');
  }

  if (!statusOk(snapshot.readiness)) {
    blockers.push('moderation_readiness_unavailable');
  }

  if (!statusOk(snapshot.feedHealth)) {
    blockers.push('moderation_feed_health_unavailable');
  }

  if (!statusOk(snapshot.stats)) {
    blockers.push('moderation_stats_unavailable');
  }

  const liveInventory = readNonNegativeNumber(feedHealth?.liveInventoryCount);
  const readyMissingPlayback = readNonNegativeNumber(
    feedHealth?.moderation?.readyWithoutPlaybackCount,
  );
  const calibrationRuns = readNonNegativeNumber(stats?.totalRuns);
  const ugcControls = snapshot.ugcControls ?? null;

  if (readiness) {
    if (readiness.status !== 'ready') {
      blockers.push('ai_moderation_not_ready');
    }

    if (readiness.uploadProvider !== 'mux') {
      blockers.push('mux_upload_provider_not_live');
    }

    for (const blocker of readiness.blockers ?? []) {
      blockers.push(blocker);
    }

    if (
      readiness.checks?.autoPublishGreenEnabled &&
      readiness.status !== 'ready'
    ) {
      blockers.push('auto_publish_green_enabled_while_ai_not_ready');
    }
  }

  if (feedHealth && liveInventory < privateBetaSeedInventoryMinimum) {
    blockers.push('seed_inventory_below_private_beta_minimum');
  }

  if (
    feedHealth &&
    liveInventory >= privateBetaSeedInventoryMinimum &&
    liveInventory < publicLaunchInventoryTarget
  ) {
    warnings.push('public_launch_inventory_below_target');
  }

  if (feedHealth && readyMissingPlayback > 0) {
    blockers.push('ready_uploads_missing_playback');
  }

  if (stats && calibrationRuns < moderationCalibrationRunTarget) {
    blockers.push('moderation_calibration_sample_below_target');
  }

  if (ugcControls?.status === 'failed') {
    blockers.push(...ugcControls.blockers);
  }

  const uniqueBlockers = [...new Set(blockers)];
  const uniqueWarnings = [...new Set(warnings)];

  return {
    blockers: uniqueBlockers,
    counts: {
      calibrationRuns,
      liveInventory,
      readyMissingPlayback,
    },
    readiness: readiness
      ? {
          blockers: readiness.blockers ?? [],
          status: readiness.status,
          uploadProvider: readiness.uploadProvider,
        }
      : null,
    status:
      uniqueBlockers.length > 0
        ? 'blocked'
        : uniqueWarnings.length > 0
          ? 'watch'
          : 'ready',
    targets: {
      calibrationRuns: moderationCalibrationRunTarget,
      privateBetaInventory: privateBetaSeedInventoryMinimum,
      publicLaunchInventory: publicLaunchInventoryTarget,
    },
    ugcControls: ugcControls
      ? {
          adminReportVisible: ugcControls.adminReportVisible ?? null,
          creatorId: ugcControls.creatorId ?? null,
          hiddenCreatorAbsentFromFeed:
            ugcControls.hiddenCreatorAbsentFromFeed ?? null,
          hiddenCreatorAbsentFromNext:
            ugcControls.hiddenCreatorAbsentFromNext ?? null,
          reportAbsentAfterDismiss:
            ugcControls.reportAbsentAfterDismiss ?? null,
          reportDismissed: ugcControls.reportDismissed ?? null,
          reportId: ugcControls.reportId ?? null,
          status: ugcControls.status,
        }
      : null,
    warnings: uniqueWarnings,
  };
}

export class ProductReadySmokeError extends Error {
  constructor(report) {
    super(`Product-ready smoke blocked: ${report.blockers.join(', ')}`);
    this.name = 'ProductReadySmokeError';
    this.report = report;
  }
}

function printProductReadySmokeReport(report, config) {
  if (config.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`Product-ready smoke: ${report.status}`);
  console.log(
    `Inventory: ${report.counts.liveInventory}/${report.targets.privateBetaInventory} beta minimum (${report.targets.publicLaunchInventory} public target).`,
  );
  console.log(
    `Calibration: ${report.counts.calibrationRuns}/${report.targets.calibrationRuns} moderation runs.`,
  );
  console.log(
    `AI readiness: ${report.readiness?.status ?? 'unavailable'}; upload provider: ${report.readiness?.uploadProvider ?? 'unavailable'}.`,
  );

  if (report.ugcControls) {
    console.log(`UGC controls: ${report.ugcControls.status}.`);
  }

  if (report.blockers.length > 0) {
    console.log(`Blockers: ${report.blockers.join(', ')}`);
  }

  if (report.warnings.length > 0) {
    console.log(`Warnings: ${report.warnings.join(', ')}`);
  }
}

async function request(fetchImpl, url, options = {}) {
  try {
    const response = await fetchImpl(url, options);
    const text = await response.text();

    return {
      body: parseBody(text),
      status: response.status,
    };
  } catch (error) {
    return {
      body: {
        error: error instanceof Error ? error.message : String(error),
      },
      status: 0,
    };
  }
}

export async function exerciseUgcControls(
  fetchImpl,
  config,
  runtimeConfigResult,
) {
  if (!statusOk(runtimeConfigResult)) {
    return failedUgcControls(['ugc_controls_runtime_config_unavailable']);
  }

  const runtimeConfig = runtimeConfigResult.body;

  if (!runtimeConfig?.features?.reportingEnabled) {
    return failedUgcControls(['ugc_controls_reporting_disabled']);
  }

  const reportReason = runtimeConfig?.moderation?.reportReasons?.[0];

  if (!reportReason) {
    return failedUgcControls(['ugc_controls_report_reason_missing']);
  }

  const session = await request(fetchImpl, `${config.apiBaseUrl}/v1/session`, {
    method: 'POST',
  });

  const token = session.body?.token;

  if (!statusOk(session) || typeof token !== 'string') {
    return failedUgcControls(['ugc_controls_session_create_failed']);
  }

  const sessionHeaders = {
    Authorization: `Bearer ${token}`,
  };
  const feed = await request(fetchImpl, `${config.apiBaseUrl}/v1/feed`, {
    headers: sessionHeaders,
  });
  const firstItem = feed.body?.items?.[0] ?? null;

  if (!statusOk(feed) || !firstItem) {
    return failedUgcControls(['ugc_controls_feed_item_unavailable']);
  }

  const videoAssetId = firstItem.id;
  const creatorId = firstItem.creator?.id;

  if (!videoAssetId || !creatorId) {
    return failedUgcControls(['ugc_controls_feed_item_invalid']);
  }

  const report = await request(fetchImpl, `${config.apiBaseUrl}/v1/reports`, {
    body: JSON.stringify({
      details: 'Product-ready smoke UGC controls probe.',
      reason: reportReason,
      videoAssetId,
    }),
    headers: {
      ...sessionHeaders,
      'Content-Type': 'application/json',
    },
    method: 'POST',
  });

  const reportId = report.body?.id;

  if (!statusOk(report) || typeof reportId !== 'string') {
    return failedUgcControls(['ugc_controls_report_submit_failed'], {
      creatorId,
    });
  }

  const adminHeadersValue = adminHeaders(config);
  const adminReports = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/moderation/reports?limit=100`,
    {
      headers: adminHeadersValue,
    },
  );

  if (!statusOk(adminReports)) {
    return failedUgcControls(['ugc_controls_admin_report_queue_unavailable'], {
      creatorId,
      reportId,
    });
  }

  const adminReportVisible = containsReport(adminReports.body?.items, reportId);

  if (!adminReportVisible) {
    return failedUgcControls(['ugc_controls_report_missing_from_admin_queue'], {
      adminReportVisible,
      creatorId,
      reportId,
    });
  }

  const dismissedReport = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/moderation/reports/${encodeURIComponent(reportId)}/resolve`,
    {
      body: JSON.stringify({
        status: 'dismissed',
      }),
      headers: {
        ...adminHeadersValue,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    },
  );
  const reportDismissed =
    statusOk(dismissedReport) && dismissedReport.body?.status === 'dismissed';

  if (!reportDismissed) {
    return failedUgcControls(['ugc_controls_report_dismiss_failed'], {
      adminReportVisible,
      creatorId,
      reportDismissed,
      reportId,
    });
  }

  const adminReportsAfterDismiss = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/moderation/reports?limit=100`,
    {
      headers: adminHeadersValue,
    },
  );
  const reportAbsentAfterDismiss =
    statusOk(adminReportsAfterDismiss) &&
    !containsReport(adminReportsAfterDismiss.body?.items, reportId);

  if (!reportAbsentAfterDismiss) {
    return failedUgcControls(['ugc_controls_report_still_open_after_dismiss'], {
      adminReportVisible,
      creatorId,
      reportAbsentAfterDismiss,
      reportDismissed,
      reportId,
    });
  }

  const hide = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/feed/creators/${encodeURIComponent(creatorId)}/hide`,
    {
      headers: sessionHeaders,
      method: 'POST',
    },
  );

  if (!statusOk(hide) || hide.body?.hidden !== true) {
    return failedUgcControls(['ugc_controls_creator_hide_failed'], {
      adminReportVisible,
      creatorId,
      reportAbsentAfterDismiss,
      reportDismissed,
      reportId,
    });
  }

  const [feedAfterHide, nextAfterHide] = await Promise.all([
    request(fetchImpl, `${config.apiBaseUrl}/v1/feed`, {
      headers: sessionHeaders,
    }),
    request(fetchImpl, `${config.apiBaseUrl}/v1/feed/next`, {
      headers: sessionHeaders,
    }),
  ]);

  if (!statusOk(feedAfterHide) || !statusOk(nextAfterHide)) {
    return failedUgcControls(['ugc_controls_creator_hide_verify_failed'], {
      adminReportVisible,
      creatorId,
      reportAbsentAfterDismiss,
      reportDismissed,
      reportId,
    });
  }

  const hiddenCreatorAbsentFromFeed = !containsCreator(
    feedAfterHide.body?.items,
    creatorId,
  );
  const hiddenCreatorAbsentFromNext =
    nextAfterHide.body?.item?.creator?.id !== creatorId;

  if (!hiddenCreatorAbsentFromFeed || !hiddenCreatorAbsentFromNext) {
    return failedUgcControls(['ugc_controls_hidden_creator_still_visible'], {
      adminReportVisible,
      creatorId,
      hiddenCreatorAbsentFromFeed,
      hiddenCreatorAbsentFromNext,
      reportAbsentAfterDismiss,
      reportDismissed,
      reportId,
    });
  }

  return {
    adminReportVisible,
    creatorId,
    hiddenCreatorAbsentFromFeed,
    hiddenCreatorAbsentFromNext,
    reportAbsentAfterDismiss,
    reportDismissed,
    reportId,
    status: 'passed',
  };
}

function failedUgcControls(blockers, extras = {}) {
  return {
    ...extras,
    blockers,
    status: 'failed',
  };
}

function containsCreator(items, creatorId) {
  return Array.isArray(items)
    ? items.some((item) => item?.creator?.id === creatorId)
    : false;
}

function containsReport(items, reportId) {
  return Array.isArray(items)
    ? items.some((item) => item?.id === reportId)
    : false;
}

function parseBody(text) {
  if (!text.trim()) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 200);
  }
}

function statusOk(result) {
  return result.status >= 200 && result.status < 300;
}

function isProtectedStatus(status) {
  return status === 401 || status === 403;
}

function readNonNegativeNumber(value) {
  const number = Number(value ?? 0);

  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function adminHeaders(config) {
  return {
    'x-circle-admin-actor': config.adminActor,
    'x-circle-admin-secret': config.adminSecret,
  };
}

function normalizeBaseUrl(value) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim().replace(/\/$/, '')
    : null;
}

async function loadLocalVpsEnv() {
  try {
    return parseEnvFile(
      await readFile(path.join(ROOT_DIR, ENV_FILE_NAME), 'utf8'),
    );
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return {};
    }

    throw error;
  }
}

function printHelp() {
  console.log(`Usage:
  pnpm smoke:product-ready [-- --allow-blocked] [-- --json] [-- --exercise-ugc-controls]

Options:
  --allow-blocked  Print the report and exit 0 even when product-ready gates are blocked.
  --exercise-ugc-controls
                   Create a smoke session, submit one report, hide that creator,
                   and verify the creator disappears for that viewer.
  --json           Print the report as JSON.

Environment:
  CIRCLE_API_BASE_URL or VPS_PUBLIC_API_BASE_URL
  CIRCLE_ADMIN_BASE_URL or VPS_PUBLIC_ADMIN_BASE_URL
  CIRCLE_ADMIN_SECRET or ADMIN_SESSION_SECRET
  CIRCLE_ADMIN_ACTOR optional
`);
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseProductReadySmokeArgs(argv);

  if (args.help) {
    printHelp();
    return;
  }

  const config = resolveProductReadySmokeConfig({
    args,
    envFile: await loadLocalVpsEnv(),
  });

  await runProductReadySmoke(config);
}

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
