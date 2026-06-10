import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { ROOT_DIR, parseEnvFile } from './local-dev.mjs';

const ENV_FILE_NAME = '.env.vps.dev';
const DEFAULT_API_BASE_URL = 'https://api.circle.nemec.app';
const DEFAULT_ADMIN_BASE_URL = 'https://circle.nemec.app';
const DEFAULT_UPLOAD_SHADOW_POLL_MS = 2_000;
const DEFAULT_UPLOAD_SHADOW_WAIT_MS = 120_000;
const SMOKE_PREFLIGHT_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
export const privateBetaSeedInventoryMinimum = 30;
export const publicLaunchInventoryTarget = 100;
export const moderationCalibrationRunTarget = 100;
export const greenOverturnRateMaximum = 0.05;

const publicPageProbes = [
  {
    key: 'privacy',
    path: '/privacy',
    requiredText: ['Circle Privacy Policy', 'support@circle.app'],
  },
  {
    key: 'terms',
    path: '/terms',
    requiredText: ['Circle Terms Of Service', 'support@circle.app'],
  },
  {
    key: 'communityGuidelines',
    path: '/community-guidelines',
    requiredText: ['Circle Community Guidelines', 'support@circle.app'],
  },
  {
    key: 'support',
    path: '/support',
    requiredText: ['Circle Support', 'support@circle.app'],
  },
];

export function parseProductReadySmokeArgs(argv) {
  const args = {
    allowBlocked: false,
    exerciseUploadShadow: false,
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

    if (arg === '--exercise-upload-shadow') {
      args.exerciseUploadShadow = true;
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
  const uploadSmokeClipPath =
    typeof mergedEnv.CIRCLE_SMOKE_UPLOAD_FILE === 'string' &&
    mergedEnv.CIRCLE_SMOKE_UPLOAD_FILE.trim().length > 0
      ? path.resolve(ROOT_DIR, mergedEnv.CIRCLE_SMOKE_UPLOAD_FILE.trim())
      : null;
  const uploadShadowPollMs = readPositiveIntegerEnv(
    mergedEnv.CIRCLE_SMOKE_UPLOAD_POLL_MS,
    DEFAULT_UPLOAD_SHADOW_POLL_MS,
  );
  const uploadShadowWaitMs = readPositiveIntegerEnv(
    mergedEnv.CIRCLE_SMOKE_UPLOAD_WAIT_MS,
    DEFAULT_UPLOAD_SHADOW_WAIT_MS,
  );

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
    exerciseUploadShadow: args.exerciseUploadShadow,
    exerciseUgcControls: args.exerciseUgcControls,
    json: args.json,
    uploadShadowPollMs,
    uploadShadowWaitMs,
    uploadSmokeClipPath,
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
    ...publicPageResults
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
    ...publicPageProbes.map((probe) =>
      request(fetchImpl, `${config.apiBaseUrl}${probe.path}`),
    ),
  ]);

  const snapshot = {
    adminIngress,
    feedHealth,
    health,
    readiness,
    readinessUnauth,
    runtimeConfig,
    stats,
    publicPages: Object.fromEntries(
      publicPageProbes.map((probe, index) => [
        probe.key,
        publicPageResults[index],
      ]),
    ),
  };

  if (config.exerciseUgcControls) {
    snapshot.ugcControls = await exerciseUgcControls(
      fetchImpl,
      config,
      runtimeConfig,
    );
  }

  if (config.exerciseUploadShadow) {
    snapshot.uploadShadow = await exerciseUploadShadow(
      fetchImpl,
      config,
      readiness,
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
  const greenDecisions = readNonNegativeNumber(stats?.greenDecisions);
  const greenOverturnRate = readNullableRate(stats?.greenOverturnRate);
  const ugcControls = snapshot.ugcControls ?? null;
  const uploadShadow = snapshot.uploadShadow ?? null;
  const publicPages = buildPublicPageReport(snapshot.publicPages ?? {});

  for (const page of Object.values(publicPages)) {
    blockers.push(...page.blockers);
  }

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

  if (stats && calibrationRuns >= moderationCalibrationRunTarget) {
    if (greenOverturnRate === null) {
      blockers.push('green_overturn_rate_unmeasured');
    } else if (greenOverturnRate > greenOverturnRateMaximum) {
      blockers.push('green_overturn_rate_above_threshold');
    }
  }

  if (ugcControls?.status === 'failed') {
    blockers.push(...ugcControls.blockers);
  }

  if (uploadShadow?.status === 'failed') {
    blockers.push(...uploadShadow.blockers);
  }

  const uniqueBlockers = [...new Set(blockers)];
  const uniqueWarnings = [...new Set(warnings)];
  const nextActions = buildNextActions({
    blockers: uniqueBlockers,
    counts: {
      calibrationRuns,
      liveInventory,
    },
    readiness,
    warnings: uniqueWarnings,
  });

  return {
    blockers: uniqueBlockers,
    counts: {
      calibrationRuns,
      greenDecisions,
      greenOverturnRate,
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
    publicPages: Object.fromEntries(
      Object.entries(publicPages).map(([key, page]) => [
        key,
        {
          contentType: page.contentType,
          ok: page.ok,
          status: page.status,
        },
      ]),
    ),
    nextActions,
    status:
      uniqueBlockers.length > 0
        ? 'blocked'
        : uniqueWarnings.length > 0
          ? 'watch'
          : 'ready',
    targets: {
      calibrationRuns: moderationCalibrationRunTarget,
      greenOverturnRate: greenOverturnRateMaximum,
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
    uploadShadow: uploadShadow
      ? {
          cleanupRejected: uploadShadow.cleanupRejected ?? null,
          ownerFocusedFeedSelfVisible:
            uploadShadow.ownerFocusedFeedSelfVisible ?? null,
          ownerUploadListVisible: uploadShadow.ownerUploadListVisible ?? null,
          readyStatus: uploadShadow.readyStatus ?? null,
          strangerFeedAbsent: uploadShadow.strangerFeedAbsent ?? null,
          strangerFocusedFeedAbsent:
            uploadShadow.strangerFocusedFeedAbsent ?? null,
          uploadId: uploadShadow.uploadId ?? null,
          uploadModerationStatus: uploadShadow.uploadModerationStatus ?? null,
          status: uploadShadow.status,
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
    `Green overturn rate: ${formatRate(report.counts.greenOverturnRate)} (target <= ${formatRate(report.targets.greenOverturnRate)}).`,
  );
  console.log(`Green decisions: ${report.counts.greenDecisions}.`);
  console.log(
    `AI readiness: ${report.readiness?.status ?? 'unavailable'}; upload provider: ${report.readiness?.uploadProvider ?? 'unavailable'}.`,
  );

  if (report.ugcControls) {
    console.log(`UGC controls: ${report.ugcControls.status}.`);
  }

  if (report.uploadShadow) {
    console.log(`Upload shadow flow: ${report.uploadShadow.status}.`);
  }

  if (report.publicPages) {
    const failedPublicPages = Object.entries(report.publicPages)
      .filter(([, page]) => !page.ok)
      .map(([key]) => key);

    console.log(
      failedPublicPages.length === 0
        ? 'Public pages: ready.'
        : `Public pages: failed (${failedPublicPages.join(', ')}).`,
    );
  }

  if (report.blockers.length > 0) {
    console.log(`Blockers: ${report.blockers.join(', ')}`);
  }

  if (report.warnings.length > 0) {
    console.log(`Warnings: ${report.warnings.join(', ')}`);
  }

  if (report.nextActions.length > 0) {
    console.log('Next actions:');

    for (const nextAction of report.nextActions) {
      console.log(`- ${nextAction.code}: ${nextAction.action}`);
    }
  }
}

function buildNextActions({ blockers, counts, readiness, warnings }) {
  const actions = [];
  const blockerSet = new Set(blockers);
  const warningSet = new Set(warnings);

  if (blockerSet.has('openai_api_key_missing')) {
    actions.push({
      code: 'openai_api_key_missing',
      action:
        'Add OPENAI_API_KEY to DEV_VPS_ENV_FILE, redeploy dev, then verify /v1/moderation/readiness.',
    });
  }

  if (blockerSet.has('mux_credentials_missing')) {
    actions.push({
      code: 'mux_credentials_missing',
      action:
        'Add MUX_TOKEN_ID and MUX_TOKEN_SECRET to DEV_VPS_ENV_FILE, redeploy dev, and confirm uploadProvider becomes mux.',
    });
  }

  if (blockerSet.has('mux_webhook_secret_missing')) {
    actions.push({
      code: 'mux_webhook_secret_missing',
      action:
        'Add MUX_WEBHOOK_SECRET and configure the Mux webhook URL to the public API /v1/webhooks/mux endpoint.',
    });
  }

  if (
    blockerSet.has('mux_upload_provider_not_live') &&
    !blockerSet.has('mux_credentials_missing')
  ) {
    actions.push({
      code: 'mux_upload_provider_not_live',
      action:
        'Create a fresh upload intent after redeploy and verify the direct-upload response uses the Mux provider.',
    });
  }

  if (
    blockerSet.has('ai_moderation_not_ready') &&
    !blockerSet.has('openai_api_key_missing') &&
    readiness
  ) {
    actions.push({
      code: 'ai_moderation_not_ready',
      action:
        'Run the Phase 1 moderation smoke checks: admin evidence rendering, preflight block, shadow feed, and transcript-disabled policy.',
    });
  }

  if (blockerSet.has('moderation_calibration_sample_below_target')) {
    actions.push({
      code: 'moderation_calibration_sample_below_target',
      action: `Collect ${
        moderationCalibrationRunTarget - counts.calibrationRuns
      } more reviewed moderation runs before enabling green auto-publish.`,
    });
  }

  if (warningSet.has('public_launch_inventory_below_target')) {
    actions.push({
      code: 'public_launch_inventory_below_target',
      action: `Seed ${
        publicLaunchInventoryTarget - counts.liveInventory
      } more reviewed playable clips before public launch, or keep this as a beta-only warning.`,
    });
  }

  return actions;
}

async function request(fetchImpl, url, options = {}) {
  try {
    const response = await fetchImpl(url, options);
    const text = await response.text();

    return {
      body: parseBody(text),
      headers: {
        cacheControl: response.headers.get('cache-control'),
        contentType: response.headers.get('content-type'),
      },
      status: response.status,
      text,
    };
  } catch (error) {
    return {
      body: {
        error: error instanceof Error ? error.message : String(error),
      },
      headers: {},
      status: 0,
      text: '',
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

export async function exerciseUploadShadow(fetchImpl, config, readinessResult) {
  if (
    statusOk(readinessResult) &&
    readinessResult.body?.uploadProvider === 'mux' &&
    !config.uploadSmokeClipPath
  ) {
    return failedUploadShadow([
      'upload_shadow_fixture_required_for_mux_direct_upload',
    ]);
  }

  const [ownerSession, strangerSession] = await Promise.all([
    createSmokeSession(fetchImpl, config),
    createSmokeSession(fetchImpl, config),
  ]);

  if (!ownerSession.token || !strangerSession.token) {
    return failedUploadShadow(['upload_shadow_session_create_failed']);
  }

  const ownerHeaders = bearerHeaders(ownerSession.token);
  const strangerHeaders = bearerHeaders(strangerSession.token);
  const uploadIntent = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/uploads`,
    {
      body: JSON.stringify(buildSmokeUploadCreateRequest()),
      headers: {
        ...ownerHeaders,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    },
  );
  const uploadId = uploadIntent.body?.uploadId;
  const uploadUrl = uploadIntent.body?.uploadUrl;

  if (
    !statusOk(uploadIntent) ||
    typeof uploadId !== 'string' ||
    typeof uploadUrl !== 'string'
  ) {
    return failedUploadShadow(['upload_shadow_create_failed']);
  }

  const uploadBody = await readSmokeUploadBody(config);
  const putHeaders = buildDirectUploadHeaders({
    apiBaseUrl: config.apiBaseUrl,
    sessionToken: ownerSession.token,
    uploadUrl,
  });
  const upload = await request(fetchImpl, uploadUrl, {
    body: uploadBody,
    headers: putHeaders,
    method: 'PUT',
  });

  if (!statusOk(upload)) {
    return failedUploadShadow(['upload_shadow_direct_upload_failed'], {
      uploadId,
    });
  }

  const clientComplete = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/uploads/${encodeURIComponent(uploadId)}/client-complete`,
    {
      headers: ownerHeaders,
      method: 'POST',
    },
  );

  if (!statusOk(clientComplete)) {
    return failedUploadShadow(['upload_shadow_client_complete_failed'], {
      uploadId,
    });
  }

  const ready = await waitForSmokeUploadReady({
    config,
    fetchImpl,
    headers: ownerHeaders,
    uploadId,
  });

  if (ready.status === 'failed') {
    return failedUploadShadow(ready.blockers, {
      readyStatus: ready.readyStatus,
      uploadId,
      uploadModerationStatus: ready.uploadModerationStatus,
    });
  }

  const ownerUploads = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/uploads`,
    {
      headers: ownerHeaders,
    },
  );
  const ownerUploadListVisible =
    statusOk(ownerUploads) &&
    containsUpload(ownerUploads.body?.items, uploadId);

  if (!ownerUploadListVisible) {
    return failedUploadShadow(['upload_shadow_missing_from_owner_uploads'], {
      readyStatus: ready.readyStatus,
      uploadId,
      uploadModerationStatus: ready.uploadModerationStatus,
    });
  }

  const ownerFocusedFeed = await request(
    fetchImpl,
    urlWithQuery(`${config.apiBaseUrl}/v1/feed`, {
      focusUploadId: uploadId,
    }),
    {
      headers: ownerHeaders,
    },
  );
  const ownerFocusedItem = findFocusedUploadItem(
    ownerFocusedFeed.body?.items,
    uploadId,
  );
  const ownerFocusedFeedSelfVisible =
    statusOk(ownerFocusedFeed) &&
    ownerFocusedItem?.viewerContext?.relation === 'own_upload';
  const videoAssetId = ownerFocusedItem?.id ?? null;

  if (!ownerFocusedFeedSelfVisible || !videoAssetId) {
    return failedUploadShadow(['upload_shadow_owner_focus_unavailable'], {
      ownerFocusedFeedSelfVisible,
      ownerUploadListVisible,
      readyStatus: ready.readyStatus,
      uploadId,
      uploadModerationStatus: ready.uploadModerationStatus,
    });
  }

  const [strangerFeed, strangerFocusedFeed] = await Promise.all([
    request(fetchImpl, `${config.apiBaseUrl}/v1/feed`, {
      headers: strangerHeaders,
    }),
    request(
      fetchImpl,
      urlWithQuery(`${config.apiBaseUrl}/v1/feed`, {
        focusUploadId: uploadId,
      }),
      {
        headers: strangerHeaders,
      },
    ),
  ]);

  const strangerFeedAbsent =
    statusOk(strangerFeed) &&
    !containsFeedItem(strangerFeed.body?.items, videoAssetId);
  const strangerFocusedFeedAbsent =
    statusOk(strangerFocusedFeed) &&
    !containsFeedItem(strangerFocusedFeed.body?.items, videoAssetId);

  if (!strangerFeedAbsent || !strangerFocusedFeedAbsent) {
    return failedUploadShadow(['upload_shadow_visible_to_other_session'], {
      ownerFocusedFeedSelfVisible,
      ownerUploadListVisible,
      readyStatus: ready.readyStatus,
      strangerFeedAbsent,
      strangerFocusedFeedAbsent,
      uploadId,
      uploadModerationStatus: ready.uploadModerationStatus,
    });
  }

  const cleanup = await request(
    fetchImpl,
    `${config.apiBaseUrl}/v1/moderation/uploads/${encodeURIComponent(uploadId)}/action`,
    {
      body: JSON.stringify({
        action: 'reject',
      }),
      headers: {
        ...adminHeaders(config),
        'Content-Type': 'application/json',
      },
      method: 'POST',
    },
  );
  const cleanupRejected =
    statusOk(cleanup) && cleanup.body?.moderationStatus === 'rejected';

  if (!cleanupRejected) {
    return failedUploadShadow(['upload_shadow_cleanup_reject_failed'], {
      cleanupRejected,
      ownerFocusedFeedSelfVisible,
      ownerUploadListVisible,
      readyStatus: ready.readyStatus,
      strangerFeedAbsent,
      strangerFocusedFeedAbsent,
      uploadId,
      uploadModerationStatus: ready.uploadModerationStatus,
    });
  }

  return {
    cleanupRejected,
    ownerFocusedFeedSelfVisible,
    ownerUploadListVisible,
    readyStatus: ready.readyStatus,
    strangerFeedAbsent,
    strangerFocusedFeedAbsent,
    uploadId,
    uploadModerationStatus: ready.uploadModerationStatus,
    status: 'passed',
  };
}

function failedUploadShadow(blockers, extras = {}) {
  return {
    ...extras,
    blockers,
    status: 'failed',
  };
}

async function createSmokeSession(fetchImpl, config) {
  const session = await request(fetchImpl, `${config.apiBaseUrl}/v1/session`, {
    method: 'POST',
  });

  return {
    id: session.body?.session?.id ?? null,
    token:
      statusOk(session) && typeof session.body?.token === 'string'
        ? session.body.token
        : null,
  };
}

function buildSmokeUploadCreateRequest() {
  return {
    preflight: {
      durationSeconds: 2,
      frames: [
        {
          imageBase64: SMOKE_PREFLIGHT_IMAGE_BASE64,
          mimeType: 'image/png',
          requestedTimeSeconds: 0,
        },
      ],
    },
  };
}

async function readSmokeUploadBody(config) {
  if (config.uploadSmokeClipPath) {
    return readFile(config.uploadSmokeClipPath);
  }

  return Buffer.from('product-ready-smoke-video');
}

function buildDirectUploadHeaders({ apiBaseUrl, sessionToken, uploadUrl }) {
  return {
    'Content-Type': 'video/mp4',
    ...(isSameOrigin(uploadUrl, apiBaseUrl)
      ? { Authorization: `Bearer ${sessionToken}` }
      : {}),
  };
}

async function waitForSmokeUploadReady({
  config,
  fetchImpl,
  headers,
  uploadId,
}) {
  const deadline = Date.now() + config.uploadShadowWaitMs;
  let lastStatus = null;

  while (Date.now() <= deadline) {
    const upload = await request(
      fetchImpl,
      `${config.apiBaseUrl}/v1/uploads/${encodeURIComponent(uploadId)}`,
      {
        headers,
      },
    );

    if (!statusOk(upload)) {
      return {
        blockers: ['upload_shadow_status_unavailable'],
        readyStatus: null,
        status: 'failed',
        uploadModerationStatus: null,
      };
    }

    lastStatus = upload.body;

    if (upload.body?.status === 'ready') {
      return {
        readyStatus: upload.body.status,
        status: 'passed',
        uploadModerationStatus: upload.body.moderationStatus ?? null,
      };
    }

    if (upload.body?.status === 'failed') {
      return {
        blockers: ['upload_shadow_upload_failed'],
        readyStatus: upload.body.status,
        status: 'failed',
        uploadModerationStatus: upload.body.moderationStatus ?? null,
      };
    }

    await sleep(config.uploadShadowPollMs);
  }

  return {
    blockers: ['upload_shadow_ready_timeout'],
    readyStatus: lastStatus?.status ?? null,
    status: 'failed',
    uploadModerationStatus: lastStatus?.moderationStatus ?? null,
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

function containsUpload(items, uploadId) {
  return Array.isArray(items)
    ? items.some((item) => item?.uploadId === uploadId)
    : false;
}

function containsFeedItem(items, videoAssetId) {
  return Array.isArray(items)
    ? items.some((item) => item?.id === videoAssetId)
    : false;
}

function findFocusedUploadItem(items, uploadId) {
  return Array.isArray(items)
    ? (items.find((item) => item?.viewerContext?.uploadId === uploadId) ?? null)
    : null;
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

function buildPublicPageReport(publicPages) {
  return Object.fromEntries(
    publicPageProbes.map((probe) => [
      probe.key,
      validatePublicPage(probe, publicPages[probe.key]),
    ]),
  );
}

function validatePublicPage(probe, result) {
  const blockers = [];
  const status = result?.status ?? 0;
  const contentType = result?.headers?.contentType ?? null;
  const text = result?.text ?? '';

  if (!statusOk(result ?? { status: 0 })) {
    blockers.push(`public_page_unavailable_${probe.key}`);
  }

  if (!contentType?.toLowerCase().includes('text/html')) {
    blockers.push(`public_page_not_html_${probe.key}`);
  }

  if (!probe.requiredText.every((needle) => text.includes(needle))) {
    blockers.push(`public_page_content_missing_${probe.key}`);
  }

  return {
    blockers,
    contentType,
    ok: blockers.length === 0,
    status,
  };
}

function isProtectedStatus(status) {
  return status === 401 || status === 403;
}

function readNonNegativeNumber(value) {
  const number = Number(value ?? 0);

  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function readNullableRate(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : null;
}

function formatRate(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${(value * 100).toFixed(1)}%`
    : 'unmeasured';
}

function adminHeaders(config) {
  return {
    'x-circle-admin-actor': config.adminActor,
    'x-circle-admin-secret': config.adminSecret,
  };
}

function bearerHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
  };
}

function urlWithQuery(url, params) {
  const nextUrl = new URL(url);

  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) {
      nextUrl.searchParams.set(key, String(value));
    }
  }

  return String(nextUrl);
}

function isSameOrigin(left, right) {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

function normalizeBaseUrl(value) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim().replace(/\/$/, '')
    : null;
}

function readPositiveIntegerEnv(value, fallback) {
  const number = Number(value);

  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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
  pnpm smoke:product-ready [-- --allow-blocked] [-- --json] [-- --exercise-ugc-controls] [-- --exercise-upload-shadow]

Options:
  --allow-blocked  Print the report and exit 0 even when product-ready gates are blocked.
  --exercise-upload-shadow
                   Create a smoke upload, verify owner self-visible shadow
                   feed behavior, verify another session cannot see it, then
                   reject the smoke upload through admin moderation.
  --exercise-ugc-controls
                   Create a smoke session, submit one report, hide that creator,
                   and verify the creator disappears for that viewer.
  --json           Print the report as JSON.

Environment:
  CIRCLE_API_BASE_URL or VPS_PUBLIC_API_BASE_URL
  CIRCLE_ADMIN_BASE_URL or VPS_PUBLIC_ADMIN_BASE_URL
  CIRCLE_ADMIN_SECRET or ADMIN_SESSION_SECRET
  CIRCLE_ADMIN_ACTOR optional
  CIRCLE_SMOKE_UPLOAD_FILE optional real clip path for Mux direct upload checks
  CIRCLE_SMOKE_UPLOAD_POLL_MS optional
  CIRCLE_SMOKE_UPLOAD_WAIT_MS optional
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
