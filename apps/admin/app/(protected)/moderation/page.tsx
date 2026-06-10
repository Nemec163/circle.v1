import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type {
  AutoModerationOutcome,
  UploadLifecycleStatus,
} from '@circle/contracts';

import { getAdminSession } from '../../../src/auth';
import {
  banSession,
  getFeedHealth,
  getModerationCalibrationRuns,
  getModerationQueue,
  getModerationReadiness,
  getModerationStats,
  moderateUpload,
} from '../../../src/api';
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

  async function moderateAction(formData: FormData) {
    'use server';

    const session = await getAdminSession();

    if (!session) {
      redirect('/sign-in');
    }

    const uploadId = String(formData.get('uploadId') ?? '');
    const action = String(formData.get('action') ?? '');

    if (
      uploadId.length === 0 ||
      (action !== 'approve' && action !== 'hide' && action !== 'reject')
    ) {
      return;
    }

    await moderateUpload({
      action,
      actorId: session.email,
      uploadId,
    });
    revalidatePath('/moderation');
  }

  async function banAction(formData: FormData) {
    'use server';

    const session = await getAdminSession();

    if (!session) {
      redirect('/sign-in');
    }

    const sessionId = String(formData.get('sessionId') ?? '');

    if (sessionId.length === 0) {
      return;
    }

    await banSession({
      actorId: session.email,
      sessionId,
    });
    revalidatePath('/moderation');
  }

  return (
    <section className="page" data-testid="admin.moderation.page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Moderation queue</div>
          <h1 className="page__title">
            Review newest uploads and reports first
          </h1>
          <p className="page__description">
            Manual moderation is still the publish gate. Automated evidence
            below is only for triage, and every action still writes an audit
            trail plus updates the creator-visible status flow.
          </p>
        </div>
      </div>
      <div className="grid">
        <article className="metric" data-testid="admin.moderation.metric.queue">
          <div className="metric__label">Open queue items</div>
          <div className="metric__value">
            {feedHealth.moderation.queueCount}
          </div>
        </article>
        <article
          className="metric"
          data-testid="admin.moderation.metric.reports"
        >
          <div className="metric__label">Uploads with reports</div>
          <div className="metric__value">{flaggedCount}</div>
        </article>
        <article
          className="metric"
          data-testid="admin.moderation.metric.published"
        >
          <div className="metric__label">Already published</div>
          <div className="metric__value">{publishedCount}</div>
        </article>
        <article
          className="metric"
          data-testid="admin.moderation.metric.live-inventory"
        >
          <div className="metric__label">Live published uploads</div>
          <div className="metric__value">{feedHealth.liveInventoryCount}</div>
        </article>
        <article
          className="metric"
          data-testid="admin.moderation.metric.ready-review"
        >
          <div className="metric__label">Ready under review</div>
          <div className="metric__value">
            {feedHealth.moderation.readyUnderReviewCount}
          </div>
        </article>
        <article
          className="metric"
          data-testid="admin.moderation.metric.missing-playback"
        >
          <div className="metric__label">Ready missing playback</div>
          <div className="metric__value">
            {feedHealth.moderation.readyWithoutPlaybackCount}
          </div>
        </article>
      </div>
      <article
        className="card moderationCard"
        data-testid="admin.product-ready-gate"
      >
        <div className="moderationCard__header">
          <div>
            <strong>Product-ready QA gate</strong>
            <p className="page__description">
              {productReadyGate.status === 'ready'
                ? 'Seed inventory, AI moderation, and calibration meet the current QA target.'
                : productReadyGate.status === 'watch'
                  ? 'Private beta thresholds pass; public launch inventory still needs growth.'
                  : 'Do not expand external testing until the blockers below are cleared.'}
            </p>
          </div>
          <span className="pill">{productReadyGate.status}</span>
        </div>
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
            {formatPercent(productReadyGate.counts.greenOverturnRate)} / target
            {' <= '}
            {formatPercent(productReadyGate.targets.greenOverturnRate)}
          </span>
          <span>Green decisions: {productReadyGate.counts.greenDecisions}</span>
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
      </article>
      <article
        className="card moderationCard"
        data-testid="admin.moderation.readiness"
      >
        <div className="moderationCard__header">
          <div>
            <strong>AI moderation readiness</strong>
            <p className="page__description">
              {readiness.status === 'ready'
                ? 'Preflight and evidence enrichment are configured for live uploads.'
                : readiness.status === 'disabled'
                  ? 'Runtime moderation is disabled; every upload must remain manual.'
                  : 'AI moderation is degraded; manual review remains the only safe publish gate.'}
            </p>
          </div>
          <span className="pill">{readiness.status}</span>
        </div>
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
        </div>
        <div className="moderationCard__details">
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
      </article>
      <article
        className="card moderationCard"
        data-testid="admin.moderation.calibration"
      >
        <div className="moderationCard__header">
          <div>
            <strong>Auto-moderation calibration (30d)</strong>
            <p className="page__description">
              Moderator overturns are the launch gate for green auto-publish.
            </p>
          </div>
          <div>
            <div className="metric__label">Green overturn rate</div>
            <div
              className="metric__value"
              data-testid="admin.moderation.metric.green-overturn-rate"
            >
              {formatPercent(moderationStats.greenOverturnRate)}
            </div>
            <div className="metric__label">
              target &lt; 5% before enabling auto-publish
            </div>
          </div>
        </div>
        <div className="moderationCard__details">
          <span>Total completed runs: {moderationStats.totalRuns}</span>
          <span>Green: {moderationStats.runsByOutcome.green}</span>
          <span>Gray: {moderationStats.runsByOutcome.gray}</span>
          <span>Red: {moderationStats.runsByOutcome.red}</span>
        </div>
        <div className="moderationCard__details">
          <span>Green decisions: {moderationStats.greenDecisions}</span>
          <span>Green overturns: {moderationStats.greenOverturns}</span>
          <span>Gray approvals: {moderationStats.grayApprovals}</span>
          <span>Moderator decisions: {moderationStats.decidedByModerator}</span>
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
      </article>
      <article className="card" data-testid="admin.moderation.feed-health">
        <strong>Feed health</strong>
        <p className="page__description">
          The feed now stays honest: only live published uploads count toward
          playable inventory.
        </p>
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
      </article>
      <article className="card" data-testid="admin.moderation.filters">
        <strong>Queue filters</strong>
        <div className="moderationCard__actions">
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
        <div className="moderationCard__actions">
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
      <p className="moderationHotkeys__hint">
        Keyboard: j/k navigate &middot; p publish &middot; h hide &middot; r
        reject &middot; b ban &middot; ? help
      </p>
      <ModerationHotkeys />
      <section
        className="table"
        data-moderation-queue
        data-testid="admin.moderation.queue"
      >
        {queue.items.length === 0 ? (
          <article className="card" data-testid="admin.moderation.empty">
            <strong>No uploads need action right now.</strong>
            <p className="page__description">
              Newly ready uploads and fresh reports will appear here in reverse
              activity order.
            </p>
          </article>
        ) : (
          queue.items.map((item) => (
            <article
              className="card moderationCard"
              data-moderation-card
              data-testid={`admin.moderation.upload.${item.uploadId}`}
              data-upload-id={item.uploadId}
              key={item.uploadId}
            >
              <div className="moderationCard__summary">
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
                <div className="moderationCard__body">
                  <div className="moderationCard__header">
                    <div>
                      <div className="page__eyebrow">Upload</div>
                      <h2 className="moderationCard__title">{item.uploadId}</h2>
                    </div>
                    <div className="moderationCard__meta">
                      <span className="pill">{item.moderationStatus}</span>
                      <span className="pill">{item.visibilityState}</span>
                    </div>
                  </div>
                  <div className="moderationCard__details">
                    <span>Status: {item.status}</span>
                    <span>Reports: {item.reportCount}</span>
                    <span>Run: {item.latestRunStatus ?? 'none'}</span>
                    <span>Transcript: {item.transcriptStatus}</span>
                    <span>
                      Last activity: {item.lastReportAt ?? item.updatedAt}
                    </span>
                    <span>
                      Auto outcome: {item.autoOutcome ?? 'not_scored'}
                    </span>
                  </div>
                </div>
              </div>
              {item.latestRunStatus === 'failed' ? (
                <p className="page__description">
                  Automatic moderation did not finish cleanly. Keep this upload
                  in manual review until a rerun completes or a moderator
                  decides explicitly.
                </p>
              ) : null}
              {item.latestReportReason ? (
                <p className="page__description">
                  Latest report reason:{' '}
                  <strong>{item.latestReportReason}</strong>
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
                      .map(
                        (label) => `${label.key} (${label.score.toFixed(2)})`,
                      )
                      .join(', ')}
                  </strong>
                </p>
              ) : null}
              {item.status !== 'ready' ? (
                <p className="page__description">
                  Publish stays locked until Mux finishes processing and the
                  upload reaches the <strong>ready</strong> state.
                </p>
              ) : null}
              <div className="moderationCard__actions">
                <Link
                  className="button button--ghost"
                  data-hotkey-action="open"
                  href={`/uploads/${item.uploadId}`}
                >
                  Open detail
                </Link>
                {item.status === 'ready' ? (
                  <form action={moderateAction} data-hotkey-action="publish">
                    <input
                      name="uploadId"
                      type="hidden"
                      value={item.uploadId}
                    />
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
                  <button
                    className="button button--ghost"
                    disabled
                    type="button"
                  >
                    Waiting for ready
                  </button>
                )}
                <form action={moderateAction} data-hotkey-action="hide">
                  <input name="uploadId" type="hidden" value={item.uploadId} />
                  <input name="action" type="hidden" value="hide" />
                  <ModerationActionButton
                    hotkeyAction="hide"
                    pendingLabel="Hiding"
                  >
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
                    <input
                      name="sessionId"
                      type="hidden"
                      value={item.sessionId}
                    />
                    <ModerationActionButton
                      hotkeyAction="ban"
                      pendingLabel="Banning"
                    >
                      Ban session
                    </ModerationActionButton>
                  </form>
                ) : null}
              </div>
            </article>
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
    </section>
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
