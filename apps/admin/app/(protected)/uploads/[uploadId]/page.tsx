import Image from 'next/image';
import { notFound, redirect } from 'next/navigation';

import { getAdminSession } from '../../../../src/auth';
import { getModerationUploadDetail } from '../../../../src/api';
import VideoPreview from '../../../../src/components/video-preview';

type UploadDetailPageProps = {
  params: Promise<{ uploadId: string }>;
};

export default async function UploadDetailPage({
  params,
}: UploadDetailPageProps) {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const { uploadId } = await params;
  const item = await getModerationUploadDetail(session.email, uploadId);

  if (!item) {
    notFound();
  }

  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Upload detail</div>
          <h1 className="page__title">{uploadId}</h1>
          <p className="page__description">
            Moderator-facing detail stays intentionally thin for private beta:
            current lifecycle, visibility, and any report signal.
          </p>
        </div>
      </div>
      <article className="card videoPreview">
        <strong>Video preview</strong>
        <VideoPreview
          fallbackUrl={null}
          playbackUrl={item.playbackUrl}
          posterUrl={item.posterUrl}
        />
      </article>
      <div className="grid">
        <article className="card">
          <strong>Status</strong>
          <p className="page__description">{item.status}</p>
        </article>
        <article className="card">
          <strong>Visibility</strong>
          <p className="page__description">{item.visibilityState}</p>
        </article>
        <article className="card">
          <strong>Moderator label</strong>
          <p className="page__description">{item.moderationStatus}</p>
        </article>
        <article className="card">
          <strong>Auto outcome</strong>
          <p className="page__description">
            {item.autoOutcome ?? 'not_scored'}
          </p>
        </article>
        <article className="card">
          <strong>Reports</strong>
          <p className="page__description">
            {item.reportCount}{' '}
            {item.latestReportReason ? `· ${item.latestReportReason}` : ''}
          </p>
        </article>
      </div>
      <article className="card">
        <strong>Automation</strong>
        <p className="page__description">
          Run status: {item.latestRunStatus ?? 'none'}
        </p>
        <p className="page__description">
          Policy: {item.policyVersion ?? 'unknown'} · Vendor:{' '}
          {item.primaryVendor ?? 'unknown'}
        </p>
        <p className="page__description">
          Last completed: {item.lastModerationCompletedAt ?? 'not completed'}
        </p>
        <p className="page__description">
          Risk reasons:{' '}
          {item.riskReasons.length > 0
            ? item.riskReasons.join(', ')
            : 'none recorded'}
        </p>
        <p className="page__description">
          Visual labels:{' '}
          {item.visualLabels.length > 0
            ? item.visualLabels
                .map((label) => `${label.key} (${label.score.toFixed(2)})`)
                .join(', ')
            : 'none recorded'}
        </p>
      </article>
      <article className="card">
        <strong>Visual evidence</strong>
        {item.evidenceFrames.length === 0 ? (
          <p className="page__description">No frame evidence stored yet.</p>
        ) : (
          <div className="grid">
            {item.evidenceFrames.map((frame) => (
              <div key={`${frame.thumbnailUrl}-${frame.requestedTimeSeconds}`}>
                <Image
                  alt={`Evidence frame at ${frame.requestedTimeSeconds.toFixed(2)}s`}
                  height={180}
                  src={frame.thumbnailUrl}
                  style={{
                    borderRadius: 12,
                    display: 'block',
                    height: 'auto',
                    width: '100%',
                  }}
                  unoptimized
                  width={320}
                />
                <p className="page__description">
                  {frame.requestedTimeSeconds.toFixed(2)}s
                </p>
                <p className="page__description">
                  {frame.labels.length > 0
                    ? frame.labels
                        .map(
                          (label) => `${label.key} (${label.score.toFixed(2)})`,
                        )
                        .join(', ')
                    : 'No labels'}
                </p>
              </div>
            ))}
          </div>
        )}
      </article>
      <article className="card">
        <strong>Transcript flags</strong>
        <p className="page__description">Status: {item.transcriptStatus}</p>
        {item.transcriptFlags.length === 0 ? (
          <p className="page__description">No transcript flags stored.</p>
        ) : (
          item.transcriptFlags.map((flag) => (
            <p className="page__description" key={`${flag.key}-${flag.score}`}>
              {flag.key} ({flag.score.toFixed(2)})
              {flag.excerpt ? ` · ${flag.excerpt}` : ''}
            </p>
          ))
        )}
      </article>
    </section>
  );
}
