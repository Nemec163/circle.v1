import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type {
  ModerationReport,
  ReportResolutionRequest,
} from '@circle/contracts';

import {
  listModerationReports,
  resolveModerationReport,
} from '../../../src/api';
import { getAdminSession } from '../../../src/auth';
import VideoPreview from '../../../src/components/video-preview';

const reportListLimit = 50;

export default async function ReportsPage() {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const reports = await listModerationReports(session.email, {
    limit: reportListLimit,
  });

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
            Open reports are ordered newest first. Resolve reports after
            moderator action, or dismiss them when no action is needed.
          </p>
        </div>
      </div>
      <section className="table" data-testid="admin.reports.queue">
        {reports.items.length === 0 ? (
          <article className="card" data-testid="admin.reports.empty">
            <strong>No open reports</strong>
            <p className="page__description">
              New user reports will appear here in reverse creation order.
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
        <article className="card" data-testid="admin.reports.more">
          <strong>More reports available.</strong>
          <p className="page__description">
            More reports available — resolve some to see more.
          </p>
        </article>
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

function isReportResolutionStatus(
  status: string,
): status is ReportResolutionRequest['status'] {
  return status === 'resolved' || status === 'dismissed';
}
