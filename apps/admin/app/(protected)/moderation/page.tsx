import Link from 'next/link';
import { redirect } from 'next/navigation';

import type {
  AutoModerationOutcome,
  UploadLifecycleStatus,
} from '@circle/contracts';

import { getAdminSession } from '../../../src/auth';
import {
  getFeedHealth,
  getModerationCalibrationRuns,
  getModerationQueue,
  getModerationReadiness,
  getModerationStats,
} from '../../../src/api';
import {
  banAction,
  moderateAction,
} from '../../../src/actions/moderation-actions';
import { ModerationActionButton } from '../../../src/components/moderation-action-button';
import { ModerationHotkeys } from '../../../src/components/moderation-hotkeys';
import { buildProductReadyGate } from '../../../src/product-ready-gate';

const moderationQueueLimit = 25;

type ModerationPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

type ModerationFilters = {
  cursor?: string;
  hasReports?: boolean;
  outcome?: AutoModerationOutcome | 'unscored';
  search?: string;
  status?: UploadLifecycleStatus;
};

type QueueItem = Awaited<
  ReturnType<typeof getModerationQueue>
>['items'][number];

export default async function ModerationPage({
  searchParams,
}: ModerationPageProps) {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const filters = parseModerationFilters(await searchParams);
  const [
    queue,
    metricQueue,
    feedHealth,
    moderationStats,
    calibrationRuns,
    readiness,
  ] = await Promise.all([
    getModerationQueue(session.email, {
      cursor: filters.cursor,
      hasReports: filters.hasReports,
      limit: moderationQueueLimit,
      outcome: filters.outcome,
      search: filters.search,
      status: filters.status,
    }),
    getModerationQueue(session.email, {
      limit: 100,
    }),
    getFeedHealth(session.email),
    getModerationStats(session.email, { days: 30 }),
    getModerationCalibrationRuns(session.email, { days: 30, limit: 10 }),
    getModerationReadiness(session.email),
  ]);
  const flaggedCount = metricQueue.items.filter(
    (item) => item.reportCount > 0,
  ).length;
  const publishedCount = feedHealth.moderation.readyPublishedCount;
  const productReadyGate = buildProductReadyGate({
    feedHealth,
    moderationReadiness: readiness,
    moderationStats,
  });
  const hasActiveFilters = Boolean(
    filters.hasReports || filters.outcome || filters.search || filters.status,
  );

  return (
    <section
      className="page page--moderation"
      data-testid="admin.moderation.page"
    >
      <header className="page__heading page__heading--hero">
        <div>
          <div className="page__eyebrow">Moderation queue</div>
          <h1 className="page__title">Clear circles before they go live</h1>
          <p className="page__description">
            Review the clip first, then decide. Automated evidence is only a
            triage signal; moderator actions still control creator-visible
            status and public feed visibility.
          </p>
        </div>
        <div className="page__headingActions">
          <Link className="button button--ghost" href="/reports">
            Reports {flaggedCount}
          </Link>
        </div>
      </header>

      <section className="statusStrip" aria-label="Moderation snapshot">
        <MetricCard
          dataTestId="admin.moderation.metric.queue"
          label="Open queue"
          value={feedHealth.moderation.queueCount}
        />
        <MetricCard
          dataTestId="admin.moderation.metric.ready-review"
          label="Ready review"
          value={feedHealth.moderation.readyUnderReviewCount}
        />
        <MetricCard
          dataTestId="admin.moderation.metric.reports"
          label="Reported"
          tone={flaggedCount > 0 ? 'warning' : undefined}
          value={flaggedCount}
        />
        <MetricCard
          dataTestId="admin.moderation.metric.live-inventory"
          label="Live inventory"
          value={feedHealth.liveInventoryCount}
        />
        <MetricCard
          dataTestId="admin.moderation.metric.published"
          label="Published"
          value={publishedCount}
        />
        <MetricCard
          dataTestId="admin.moderation.metric.missing-playback"
          label="Missing playback"
          tone={
            feedHealth.moderation.readyWithoutPlaybackCount > 0
              ? 'danger'
              : undefined
          }
          value={feedHealth.moderation.readyWithoutPlaybackCount}
        />
      </section>

      <article
        className="card controlPanel"
        data-testid="admin.moderation.filters"
      >
        <div className="controlPanel__header">
          <div>
            <strong>Queue filters</strong>
            <p className="page__description">
              Keep the default queue broad, then narrow only when triaging a
              specific report, status, or automated outcome.
            </p>
          </div>
          {hasActiveFilters ? (
            <Link className="button button--ghost" href="/moderation">
              Reset
            </Link>
          ) : null}
        </div>
        <div className="filterRail" aria-label="Outcome filters">
          {moderationOutcomeFilters.map((option) => (
            <Link
              className={
                option.outcome === filters.outcome
                  ? 'button button--primary'
                  : 'button button--ghost'
              }
              href={buildModerationHref(filters, {
                cursor: undefined,
                outcome: option.outcome,
              })}
              key={option.label}
            >
              {option.label}
            </Link>
          ))}
          <Link
            className={
              filters.hasReports
                ? 'button button--primary'
                : 'button button--ghost'
            }
            href={buildModerationHref(filters, {
              cursor: undefined,
              hasReports: filters.hasReports ? undefined : true,
            })}
          >
            Has reports
          </Link>
        </div>
        <div className="filterRail" aria-label="Lifecycle filters">
          {moderationStatusFilters.map((option) => (
            <Link
              className={
                option.status === filters.status
                  ? 'button button--primary'
                  : 'button button--ghost'
              }
              href={buildModerationHref(filters, {
                cursor: undefined,
                status: option.status,
              })}
              key={option.label}
            >
              {option.label}
            </Link>
          ))}
        </div>
        <form action="/moderation" className="moderationSearch" method="get">
          {filters.outcome ? (
            <input name="outcome" type="hidden" value={filters.outcome} />
          ) : null}
          {filters.hasReports ? (
            <input name="hasReports" type="hidden" value="true" />
          ) : null}
          {filters.status ? (
            <input name="status" type="hidden" value={filters.status} />
          ) : null}
          <input
            className="auth__input moderationSearch__input"
            defaultValue={filters.search ?? ''}
            name="search"
            placeholder="Search upload or session id"
            type="search"
          />
          <button className="button button--primary" type="submit">
            Search
          </button>
          {filters.search ? (
            <Link
              className="button button--ghost"
              href={buildModerationHref(filters, {
                cursor: undefined,
                search: undefined,
              })}
            >
              Clear
            </Link>
          ) : null}
        </form>
      </article>

      <div className="reviewQueue__header">
        <div>
          <h2 className="sectionTitle">Work queue</h2>
          <p className="page__description">
            Showing newest ready uploads and reports first.
          </p>
        </div>
        <p className="moderationHotkeys__hint">
          Keyboard: j/k navigate, p publish, h hide, r reject, b ban, ? help
        </p>
      </div>
      <ModerationHotkeys />
      <section
        className="reviewQueue"
        data-moderation-queue
        data-testid="admin.moderation.queue"
      >
        {queue.items.length === 0 ? (
          <article
            className="card emptyState"
            data-testid="admin.moderation.empty"
          >
            <strong>
              {hasActiveFilters
                ? 'No circles match these filters.'
                : 'No circles need action right now.'}
            </strong>
            <p className="page__description">
              {hasActiveFilters
                ? 'Reset filters to return to the full moderation queue.'
                : 'Newly ready uploads and fresh reports will appear here in reverse activity order.'}
            </p>
          </article>
        ) : (
          queue.items.map((item) => (
            <QueueItemCard item={item} key={item.uploadId} />
          ))
        )}
      </section>

      {queue.nextCursor ? (
        <div>
          <Link
            className="button button--primary"
            data-testid="admin.moderation.next"
            href={buildModerationHref(filters, {
              cursor: queue.nextCursor,
            })}
          >
            Next page
          </Link>
        </div>
      ) : null}

      <section
        className="insightGrid"
        aria-label="Launch and automation status"
      >
        <details
          className="card insightCard"
          data-testid="admin.product-ready-gate"
          open={productReadyGate.status !== 'ready'}
        >
          <summary className="insightCard__summary">
            <span>
              <strong>Product-ready QA gate</strong>
              <span className="page__description">
                {productReadyGate.status === 'ready'
                  ? 'Seed inventory, AI moderation, and calibration meet the current QA target.'
                  : productReadyGate.status === 'watch'
                    ? 'Private beta thresholds pass; public launch inventory still needs growth.'
                    : 'Do not expand external testing until blockers are cleared.'}
              </span>
            </span>
            <span className={statusPillClassName(productReadyGate.status)}>
              {productReadyGate.status}
            </span>
          </summary>
          <div className="moderationCard__details">
            <span>
              Live inventory: {productReadyGate.counts.liveInventory}/
              {productReadyGate.targets.privateBetaInventory} beta minimum
            </span>
            <span>
              Public target: {productReadyGate.targets.publicLaunchInventory}{' '}
              playable clips
            </span>
            <span>
              Moderation runs: {productReadyGate.counts.calibrationRuns}/
              {productReadyGate.targets.calibrationRuns}
            </span>
            <span>
              Green overturn rate:{' '}
              {formatPercent(productReadyGate.counts.greenOverturnRate)} /
              target
              {' <= '}
              {formatPercent(productReadyGate.targets.greenOverturnRate)}
            </span>
            <span>
              Green decisions: {productReadyGate.counts.greenDecisions}
            </span>
            <span>
              Ready missing playback:{' '}
              {productReadyGate.counts.readyMissingPlayback}
            </span>
          </div>
          {productReadyGate.blockers.length > 0 ? (
            <p className="page__description">
              Blockers: <strong>{productReadyGate.blockers.join(', ')}</strong>
            </p>
          ) : null}
          {productReadyGate.warnings.length > 0 ? (
            <p className="page__description">
              Watch: <strong>{productReadyGate.warnings.join(', ')}</strong>
            </p>
          ) : null}
        </details>

        <details
          className="card insightCard"
          data-testid="admin.moderation.readiness"
          open={readiness.status !== 'ready'}
        >
          <summary className="insightCard__summary">
            <span>
              <strong>AI moderation readiness</strong>
              <span className="page__description">
                {readiness.status === 'ready'
                  ? 'Preflight and evidence enrichment are configured for live uploads.'
                  : readiness.status === 'disabled'
                    ? 'Runtime moderation is disabled; every upload must remain manual.'
                    : 'AI moderation is degraded; manual review remains the safe publish gate.'}
              </span>
            </span>
            <span className={statusPillClassName(readiness.status)}>
              {readiness.status}
            </span>
          </summary>
          <div className="moderationCard__details">
            <span>Provider: {readiness.uploadProvider}</span>
            <span>
              OpenAI: {readiness.checks.openaiConfigured ? 'ready' : 'missing'}
            </span>
            <span>
              Mux direct upload:{' '}
              {readiness.checks.muxCredentialsConfigured ? 'ready' : 'missing'}
            </span>
            <span>
              Mux webhook:{' '}
              {readiness.checks.muxWebhookConfigured ? 'ready' : 'missing'}
            </span>
            <span>
              Preflight:{' '}
              {readiness.capabilities.preflightImageModeration
                ? 'active'
                : 'manual fallback'}
            </span>
            <span>
              Evidence:{' '}
              {readiness.capabilities.asyncEvidenceEnrichment
                ? 'active'
                : 'not running'}
            </span>
            <span>
              Transcript:{' '}
              {readiness.capabilities.transcriptModeration
                ? 'active'
                : readiness.checks.transcriptEnabled
                  ? 'waiting for evidence'
                  : 'disabled'}
            </span>
          </div>
          {readiness.blockers.length > 0 ? (
            <p className="page__description">
              Blockers: <strong>{readiness.blockers.join(', ')}</strong>
            </p>
          ) : null}
        </details>

        <details
          className="card insightCard"
          data-testid="admin.moderation.calibration"
        >
          <summary className="insightCard__summary">
            <span>
              <strong>Auto-moderation calibration (30d)</strong>
              <span className="page__description">
                Moderator overturns are the launch gate for green auto-publish.
              </span>
            </span>
            <span
              className="metric__value metric__value--inline"
              data-testid="admin.moderation.metric.green-overturn-rate"
            >
              {formatPercent(moderationStats.greenOverturnRate)}
            </span>
          </summary>
          <div className="moderationCard__details">
            <span>Total completed runs: {moderationStats.totalRuns}</span>
            <span>Green: {moderationStats.runsByOutcome.green}</span>
            <span>Gray: {moderationStats.runsByOutcome.gray}</span>
            <span>Red: {moderationStats.runsByOutcome.red}</span>
            <span>Green decisions: {moderationStats.greenDecisions}</span>
            <span>Green overturns: {moderationStats.greenOverturns}</span>
            <span>Gray approvals: {moderationStats.grayApprovals}</span>
            <span>
              Moderator decisions: {moderationStats.decidedByModerator}
            </span>
            <span>Auto-published: {moderationStats.autoPublished}</span>
          </div>
          <div
            className="moderationCard__details"
            data-testid="admin.moderation.calibration-runs"
          >
            {calibrationRuns.items.length === 0 ? (
              <span>No completed calibration samples in this window.</span>
            ) : (
              calibrationRuns.items.map((run) => (
                <span key={run.runId}>
                  <Link href={`/uploads/${run.uploadId}`}>
                    {shortId(run.uploadId)}
                  </Link>
                  : {run.outcome} - {formatCalibrationDecision(run)}
                </span>
              ))
            )}
          </div>
          {calibrationRuns.nextCursor ? (
            <p className="page__description">
              Showing latest 10 samples. Use the calibration API to export the
              full 100-run review window.
            </p>
          ) : null}
        </details>

        <details
          className="card insightCard"
          data-testid="admin.moderation.feed-health"
        >
          <summary className="insightCard__summary">
            <span>
              <strong>Feed health</strong>
              <span className="page__description">
                Only live published uploads count toward playable inventory.
              </span>
            </span>
            <span className="pill">{feedHealth.liveInventoryCount} live</span>
          </summary>
          <div className="moderationCard__details">
            <span>Queue items: {feedHealth.moderation.queueCount}</span>
            <span>Processing: {feedHealth.moderation.processingCount}</span>
            <span>
              Ready + published: {feedHealth.moderation.readyPublishedCount}
            </span>
            <span>
              Ready + rejected: {feedHealth.moderation.readyRejectedCount}
            </span>
          </div>
          <div className="moderationCard__details">
            {feedHealth.liveInventory.length === 0 ? (
              <span>No live published uploads right now.</span>
            ) : (
              feedHealth.liveInventory.map((item) => (
                <span key={item.id}>{item.playbackId}</span>
              ))
            )}
          </div>
        </details>
      </section>
    </section>
  );
}

function MetricCard({
  dataTestId,
  label,
  tone,
  value,
}: {
  dataTestId: string;
  label: string;
  tone?: 'danger' | 'warning';
  value: number;
}) {
  return (
    <article
      className={`metric${tone ? ` metric--${tone}` : ''}`}
      data-testid={dataTestId}
    >
      <div className="metric__label">{label}</div>
      <div className="metric__value">{value}</div>
    </article>
  );
}

function QueueItemCard({ item }: { item: QueueItem }) {
  return (
    <article
      className="card moderationCard reviewItem"
      data-moderation-card
      data-testid={`admin.moderation.upload.${item.uploadId}`}
      data-upload-id={item.uploadId}
    >
      <div className="reviewItem__mediaColumn">
        <Link
          aria-label={`Open upload ${item.uploadId}`}
          className="moderationCard__thumbnail"
          data-hotkey-action="open"
          href={`/uploads/${item.uploadId}`}
        >
          {item.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt=""
              className="moderationCard__thumbnailImage"
              src={item.posterUrl}
            />
          ) : (
            <span className="moderationCard__thumbnailPlaceholder">
              No poster
            </span>
          )}
        </Link>
        <Link
          className="button button--ghost button--compact"
          data-hotkey-action="open"
          href={`/uploads/${item.uploadId}`}
        >
          Open
        </Link>
      </div>
      <div className="reviewItem__body">
        <div className="reviewItem__topline">
          <div>
            <div className="page__eyebrow">Upload</div>
            <h2 className="moderationCard__title">
              Circle {shortId(item.uploadId)}
            </h2>
            <code className="moderationCard__mono">{item.uploadId}</code>
          </div>
          <div className="moderationCard__meta">
            <span className={statusPillClassName(item.moderationStatus)}>
              {item.moderationStatus}
            </span>
            <span className={statusPillClassName(item.visibilityState)}>
              {item.visibilityState}
            </span>
            <span className={statusPillClassName(item.status)}>
              {item.status}
            </span>
          </div>
        </div>

        <div className="moderationCard__details">
          <span>Reports: {item.reportCount}</span>
          <span>Run: {item.latestRunStatus ?? 'none'}</span>
          <span>Transcript: {item.transcriptStatus}</span>
          <span>Last activity: {item.lastReportAt ?? item.updatedAt}</span>
          <span>Auto outcome: {item.autoOutcome ?? 'not_scored'}</span>
        </div>

        <div className="reviewItem__notes">
          {item.latestRunStatus === 'failed' ? (
            <p className="page__description">
              Automatic moderation failed. Keep this upload in manual review
              until a rerun completes or a moderator decides explicitly.
            </p>
          ) : null}
          {item.latestReportReason ? (
            <p className="page__description">
              Latest report reason: <strong>{item.latestReportReason}</strong>
            </p>
          ) : null}
          {item.riskReasons.length > 0 ? (
            <p className="page__description">
              Risk reasons: <strong>{item.riskReasons.join(', ')}</strong>
            </p>
          ) : null}
          {item.hasAutomatedEvidence ? (
            <p className="page__description">
              Policy {item.policyVersion ?? 'unknown'} scored this upload as{' '}
              <strong>{item.autoOutcome ?? 'review required'}</strong>.
            </p>
          ) : null}
          {item.visualLabels.length > 0 ? (
            <p className="page__description">
              Top labels:{' '}
              <strong>
                {item.visualLabels
                  .slice(0, 3)
                  .map((label) => `${label.key} (${label.score.toFixed(2)})`)
                  .join(', ')}
              </strong>
            </p>
          ) : null}
          {item.status !== 'ready' ? (
            <p className="page__description">
              Publish is locked until Mux processing reaches{' '}
              <strong>ready</strong>.
            </p>
          ) : null}
        </div>

        <div className="moderationCard__actions">
          {item.status === 'ready' ? (
            <form action={moderateAction} data-hotkey-action="publish">
              <input name="uploadId" type="hidden" value={item.uploadId} />
              <input name="action" type="hidden" value="approve" />
              <ModerationActionButton
                hotkeyAction="publish"
                pendingLabel="Publishing"
                variant="primary"
              >
                Publish
              </ModerationActionButton>
            </form>
          ) : (
            <button className="button button--ghost" disabled type="button">
              Waiting for ready
            </button>
          )}
          <form action={moderateAction} data-hotkey-action="hide">
            <input name="uploadId" type="hidden" value={item.uploadId} />
            <input name="action" type="hidden" value="hide" />
            <ModerationActionButton hotkeyAction="hide" pendingLabel="Hiding">
              Hide
            </ModerationActionButton>
          </form>
          <form action={moderateAction} data-hotkey-action="reject">
            <input name="uploadId" type="hidden" value={item.uploadId} />
            <input name="action" type="hidden" value="reject" />
            <ModerationActionButton
              hotkeyAction="reject"
              pendingLabel="Rejecting"
            >
              Reject
            </ModerationActionButton>
          </form>
          {item.sessionId ? (
            <form action={banAction} data-hotkey-action="ban">
              <input name="sessionId" type="hidden" value={item.sessionId} />
              <input name="uploadId" type="hidden" value={item.uploadId} />
              <ModerationActionButton
                confirmMessage="Ban this session? This prevents the session from uploading again."
                hotkeyAction="ban"
                pendingLabel="Banning"
              >
                Ban session
              </ModerationActionButton>
            </form>
          ) : null}
        </div>
      </div>
    </article>
  );
}

const moderationOutcomeFilters: Array<{
  label: string;
  outcome?: ModerationFilters['outcome'];
}> = [
  { label: 'All' },
  { label: 'Green', outcome: 'green' },
  { label: 'Gray', outcome: 'gray' },
  { label: 'Red', outcome: 'red' },
  { label: 'Unscored', outcome: 'unscored' },
];

const moderationStatusFilters: Array<{
  label: string;
  status?: UploadLifecycleStatus;
}> = [
  { label: 'All statuses' },
  { label: 'Waiting', status: 'waiting_for_upload' },
  { label: 'Uploading', status: 'uploading' },
  { label: 'Processing', status: 'processing' },
  { label: 'Ready', status: 'ready' },
  { label: 'Failed', status: 'failed' },
];

function parseModerationFilters(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): ModerationFilters {
  const cursor = readSearchParam(searchParams, 'cursor');
  const outcome = readSearchParam(searchParams, 'outcome');
  const hasReports = readSearchParam(searchParams, 'hasReports');
  const search = readSearchParam(searchParams, 'search');
  const status = readSearchParam(searchParams, 'status');

  return {
    cursor,
    hasReports: hasReports === 'true' ? true : undefined,
    outcome: isModerationOutcomeFilter(outcome) ? outcome : undefined,
    search: normalizeSearchFilter(search),
    status: isUploadStatusFilter(status) ? status : undefined,
  };
}

function buildModerationHref(
  current: ModerationFilters,
  overrides: Partial<ModerationFilters>,
) {
  const next: ModerationFilters = { ...current };

  if (Object.hasOwn(overrides, 'cursor')) {
    next.cursor = overrides.cursor;
  }

  if (Object.hasOwn(overrides, 'hasReports')) {
    next.hasReports = overrides.hasReports;
  }

  if (Object.hasOwn(overrides, 'outcome')) {
    next.outcome = overrides.outcome;
  }

  if (Object.hasOwn(overrides, 'search')) {
    next.search = overrides.search;
  }

  if (Object.hasOwn(overrides, 'status')) {
    next.status = overrides.status;
  }

  const searchParams = new URLSearchParams();

  if (next.cursor) {
    searchParams.set('cursor', next.cursor);
  }

  if (next.outcome) {
    searchParams.set('outcome', next.outcome);
  }

  if (next.hasReports !== undefined) {
    searchParams.set('hasReports', String(next.hasReports));
  }

  if (next.search) {
    searchParams.set('search', next.search);
  }

  if (next.status) {
    searchParams.set('status', next.status);
  }

  const query = searchParams.toString();

  return query.length > 0 ? `/moderation?${query}` : '/moderation';
}

function readSearchParam(
  searchParams: Record<string, string | string[] | undefined> | undefined,
  key: string,
) {
  const value = searchParams?.[key];

  return Array.isArray(value) ? value[0] : value;
}

function isModerationOutcomeFilter(
  value: string | undefined,
): value is ModerationFilters['outcome'] {
  return (
    value === 'green' ||
    value === 'gray' ||
    value === 'red' ||
    value === 'unscored'
  );
}

function isUploadStatusFilter(
  value: string | undefined,
): value is UploadLifecycleStatus {
  return (
    value === 'waiting_for_upload' ||
    value === 'uploading' ||
    value === 'processing' ||
    value === 'ready' ||
    value === 'failed'
  );
}

function normalizeSearchFilter(value: string | undefined) {
  const trimmed = value?.trim();

  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 100) : undefined;
}

function statusPillClassName(value: string | null | undefined) {
  const tone = getStatusTone(value);

  return `pill${tone ? ` pill--${tone}` : ''}`;
}

function getStatusTone(value: string | null | undefined) {
  switch (value) {
    case 'published':
    case 'public':
    case 'ready':
    case 'green':
      return 'success';
    case 'under_review':
    case 'review':
    case 'watch':
    case 'gray':
    case 'processing':
    case 'uploading':
    case 'waiting_for_upload':
      return 'warning';
    case 'rejected':
    case 'hidden':
    case 'failed':
    case 'red':
    case 'blocked':
      return 'danger';
    default:
      return undefined;
  }
}

function formatPercent(value: number | null) {
  if (value === null) {
    return 'n/a';
  }

  return `${(value * 100).toFixed(value === 0 ? 0 : 1)}%`;
}

function formatCalibrationDecision(
  run: Awaited<
    ReturnType<typeof getModerationCalibrationRuns>
  >['items'][number],
) {
  if (!run.moderatorDecision) {
    return 'awaiting moderator decision';
  }

  if (run.greenOverturned === true) {
    return `${run.moderatorDecision.action} by ${run.moderatorDecision.actorId} (green overturned)`;
  }

  if (run.greenOverturned === false) {
    return `${run.moderatorDecision.action} by ${run.moderatorDecision.actorId} (green confirmed)`;
  }

  return `${run.moderatorDecision.action} by ${run.moderatorDecision.actorId}`;
}

function shortId(value: string) {
  return value.slice(0, 8);
}
