import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type {
  ModerationReport,
  ReportStatus,
  ReportResolutionRequest,
} from '@circle/contracts';

import {
  listModerationReports,
  resolveModerationReport,
} from '../../../src/api';
import { getAdminSession } from '../../../src/auth';
import VideoPreview from '../../../src/components/video-preview';

const reportListLimit = 50;

type ReportsPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

type ReportFilters = {
  cursor?: string;
  reason?: string;
  search?: string;
  status?: ReportStatus;
};

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const filters = parseReportFilters(await searchParams);
  const [reports, reasonSource] = await Promise.all([
    listModerationReports(session.email, {
      cursor: filters.cursor,
      limit: reportListLimit,
      reason: filters.reason,
      search: filters.search,
      status: filters.status,
    }),
    listModerationReports(session.email, {
      limit: 100,
      status: filters.status,
    }),
  ]);
  const reasonFilters = buildReportReasonFilters(
    reasonSource.items,
    filters.reason,
  );
  const activeStatus = filters.status ?? 'open';
  const hasActiveFilters = Boolean(
    filters.reason || filters.search || filters.status,
  );

  async function resolveReportAction(formData: FormData) {
    'use server';

    const session = await getAdminSession();

    if (!session) {
      redirect('/sign-in');
    }

    const reportId = String(formData.get('reportId') ?? '');
    const status = String(formData.get('status') ?? '');
    const uploadId = String(formData.get('uploadId') ?? '');

    if (reportId.length === 0 || !isReportResolutionStatus(status)) {
      return;
    }

    await resolveModerationReport({
      actorId: session.email,
      reportId,
      status,
    });
    revalidatePath('/reports');
    revalidatePath('/moderation');

    if (uploadId.length > 0) {
      revalidatePath(`/uploads/${uploadId}`);
    }
  }

  return (
    <section className="page" data-testid="admin.reports.page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Reports queue</div>
          <h1 className="page__title">Review open user reports</h1>
          <p className="page__description">
            Open reports are shown by default and ordered newest first. Resolve
            reports after moderator action, or dismiss them when no action is
            needed.
          </p>
        </div>
      </div>
      <article className="card" data-testid="admin.reports.filters">
        <strong>Report filters</strong>
        <div className="moderationCard__actions">
          {reportStatusFilters.map((option) => {
            const optionStatus = option.status ?? 'open';

            return (
              <Link
                className={
                  optionStatus === activeStatus
                    ? 'button button--primary'
                    : 'button button--ghost'
                }
                href={buildReportsHref(filters, {
                  cursor: undefined,
                  status: option.status,
                })}
                key={option.label}
              >
                {option.label}
              </Link>
            );
          })}
        </div>
        <div className="moderationCard__actions">
          <Link
            className={
              filters.reason ? 'button button--ghost' : 'button button--primary'
            }
            href={buildReportsHref(filters, {
              cursor: undefined,
              reason: undefined,
            })}
          >
            All reasons
          </Link>
          {reasonFilters.map((reason) => (
            <Link
              className={
                reason === filters.reason
                  ? 'button button--primary'
                  : 'button button--ghost'
              }
              href={buildReportsHref(filters, {
                cursor: undefined,
                reason,
              })}
              key={reason}
            >
              {reason}
            </Link>
          ))}
        </div>
        <form action="/reports" className="moderationSearch" method="get">
          {filters.reason ? (
            <input name="reason" type="hidden" value={filters.reason} />
          ) : null}
          {filters.status ? (
            <input name="status" type="hidden" value={filters.status} />
          ) : null}
          <input
            className="auth__input moderationSearch__input"
            defaultValue={filters.search ?? ''}
            name="search"
            placeholder="Search upload id"
            type="search"
          />
          <button className="button button--primary" type="submit">
            Search
          </button>
          {filters.search ? (
            <Link
              className="button button--ghost"
              href={buildReportsHref(filters, {
                cursor: undefined,
                search: undefined,
              })}
            >
              Clear
            </Link>
          ) : null}
        </form>
      </article>
      <section className="table" data-testid="admin.reports.queue">
        {reports.items.length === 0 ? (
          <article className="card" data-testid="admin.reports.empty">
            <strong>
              {hasActiveFilters
                ? 'No reports match filters'
                : 'No open reports'}
            </strong>
            <p className="page__description">
              {hasActiveFilters
                ? 'Clear or adjust filters to widen the reports queue.'
                : 'New user reports will appear here in reverse creation order.'}
            </p>
          </article>
        ) : (
          reports.items.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              resolveReportAction={resolveReportAction}
            />
          ))
        )}
      </section>
      {reports.nextCursor ? (
        <div>
          <Link
            className="button button--primary"
            data-testid="admin.reports.next"
            href={buildReportsHref(filters, {
              cursor: reports.nextCursor,
            })}
          >
            Next page
          </Link>
        </div>
      ) : null}
    </section>
  );
}

function ReportCard({
  report,
  resolveReportAction,
}: {
  report: ModerationReport;
  resolveReportAction: (formData: FormData) => Promise<void>;
}) {
  const details = report.details?.trim() ?? '';

  return (
    <article
      className="card moderationCard"
      data-testid={`admin.reports.report.${report.id}`}
    >
      <div className="moderationCard__summary">
        <ReportThumbnail report={report} />
        <div className="moderationCard__body">
          <div className="moderationCard__header">
            <div>
              <div className="page__eyebrow">Reason</div>
              <h2 className="moderationCard__title">{report.reason}</h2>
            </div>
            <div className="moderationCard__meta">
              <span className="pill">{report.status}</span>
            </div>
          </div>
          {details.length > 0 ? (
            <p className="page__description">{details}</p>
          ) : null}
          <div className="moderationCard__details">
            <span>Created: {report.createdAt}</span>
            <span>
              Reporter:{' '}
              <code className="moderationCard__mono">
                {report.reporterSessionId ?? 'unknown'}
              </code>
            </span>
            {report.uploadId ? <span>Upload: {report.uploadId}</span> : null}
            {report.videoAssetId ? (
              <span>Video asset: {report.videoAssetId}</span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="moderationCard__actions">
        {report.uploadId ? (
          <Link
            className="button button--ghost"
            href={`/uploads/${report.uploadId}`}
          >
            Open upload
          </Link>
        ) : null}
        {isActionableReportStatus(report.status) ? (
          <>
            <form action={resolveReportAction}>
              <input name="reportId" type="hidden" value={report.id} />
              <input name="status" type="hidden" value="dismissed" />
              {report.uploadId ? (
                <input name="uploadId" type="hidden" value={report.uploadId} />
              ) : null}
              <button className="button button--ghost" type="submit">
                Dismiss
              </button>
            </form>
            <form action={resolveReportAction}>
              <input name="reportId" type="hidden" value={report.id} />
              <input name="status" type="hidden" value="resolved" />
              {report.uploadId ? (
                <input name="uploadId" type="hidden" value={report.uploadId} />
              ) : null}
              <button className="button button--primary" type="submit">
                Resolve
              </button>
            </form>
          </>
        ) : null}
      </div>
    </article>
  );
}

function ReportThumbnail({ report }: { report: ModerationReport }) {
  const preview = (
    <VideoPreview
      fallbackUrl={null}
      playbackUrl={null}
      posterUrl={report.posterUrl}
    />
  );

  if (!report.uploadId) {
    return <div className="moderationCard__thumbnail">{preview}</div>;
  }

  return (
    <Link
      aria-label={`Open upload ${report.uploadId}`}
      className="moderationCard__thumbnail"
      href={`/uploads/${report.uploadId}`}
    >
      {preview}
    </Link>
  );
}

const reportStatusFilters: Array<{
  label: string;
  status?: ReportStatus;
}> = [
  { label: 'Open' },
  { label: 'Reviewing', status: 'reviewing' },
  { label: 'Resolved', status: 'resolved' },
  { label: 'Dismissed', status: 'dismissed' },
];

function parseReportFilters(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): ReportFilters {
  const cursor = readSearchParam(searchParams, 'cursor');
  const reason = readSearchParam(searchParams, 'reason');
  const search = readSearchParam(searchParams, 'search');
  const status = readSearchParam(searchParams, 'status');

  return {
    cursor,
    reason: normalizeReportFilter(reason),
    search: normalizeReportFilter(search),
    status:
      isReportStatusFilter(status) && status !== 'open' ? status : undefined,
  };
}

function buildReportsHref(
  current: ReportFilters,
  overrides: Partial<ReportFilters>,
) {
  const next: ReportFilters = { ...current };

  if (Object.hasOwn(overrides, 'cursor')) {
    next.cursor = overrides.cursor;
  }

  if (Object.hasOwn(overrides, 'reason')) {
    next.reason = overrides.reason;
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

  if (next.reason) {
    searchParams.set('reason', next.reason);
  }

  if (next.search) {
    searchParams.set('search', next.search);
  }

  if (next.status) {
    searchParams.set('status', next.status);
  }

  const query = searchParams.toString();

  return query.length > 0 ? `/reports?${query}` : '/reports';
}

function buildReportReasonFilters(
  reports: ModerationReport[],
  activeReason: string | undefined,
) {
  const reasons = new Set<string>();

  for (const report of reports) {
    const reason = normalizeReportFilter(report.reason);

    if (reason) {
      reasons.add(reason);
    }
  }

  if (activeReason) {
    reasons.add(activeReason);
  }

  return [...reasons].sort((left, right) => left.localeCompare(right));
}

function readSearchParam(
  searchParams: Record<string, string | string[] | undefined> | undefined,
  key: string,
) {
  const value = searchParams?.[key];

  return Array.isArray(value) ? value[0] : value;
}

function normalizeReportFilter(value: string | undefined) {
  const trimmed = value?.trim();

  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 100) : undefined;
}

function isReportStatusFilter(
  value: string | undefined,
): value is ReportStatus {
  return (
    value === 'open' ||
    value === 'reviewing' ||
    value === 'resolved' ||
    value === 'dismissed'
  );
}

function isActionableReportStatus(status: ReportStatus) {
  return status === 'open' || status === 'reviewing';
}

function isReportResolutionStatus(
  status: string,
): status is ReportResolutionRequest['status'] {
  return status === 'resolved' || status === 'dismissed';
}
