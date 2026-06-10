import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { getAdminSession } from '../../../../src/auth';
import { getModerationUploadDetail } from '../../../../src/api';
import {
  banAction,
  moderateAction,
} from '../../../../src/actions/moderation-actions';
import { ModerationActionButton } from '../../../../src/components/moderation-action-button';
import { ModerationHotkeys } from '../../../../src/components/moderation-hotkeys';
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
      <p className="moderationHotkeys__hint">
        Keyboard: j/k navigate &middot; p publish &middot; h hide &middot; r
        reject &middot; b ban &middot; ? help
      </p>
      <ModerationHotkeys />
      <section
        className="table"
        data-moderation-queue
        data-testid="admin.upload.actions"
      >
        <article
          className="card moderationCard"
          data-moderation-card
          data-testid={`admin.upload.actions.${item.uploadId}`}
          data-upload-id={item.uploadId}
        >
          <div className="moderationCard__header">
            <div>
              <strong>Moderator actions</strong>
              <p className="page__description">
                Actions update creator-visible status, feed visibility, and the
                moderation audit log.
              </p>
            </div>
            <div className="moderationCard__meta">
              <span className="pill">{item.moderationStatus}</span>
              <span className="pill">{item.visibilityState}</span>
            </div>
          </div>
          {item.status !== 'ready' ? (
            <p className="page__description">
              Publish stays locked until Mux finishes processing and the upload
              reaches the <strong>ready</strong> state.
            </p>
          ) : null}
          <div className="moderationCard__actions">
            <Link className="button button--ghost" href="/moderation">
              Back to queue
            </Link>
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
        </article>
      </section>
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
