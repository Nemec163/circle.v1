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
    <section className="page page--detail">
      <header className="page__heading page__heading--hero">
        <div>
          <div className="page__eyebrow">Upload detail</div>
          <h1 className="page__title">Circle {shortId(uploadId)}</h1>
          <p className="page__description">
            Watch the circle, check reports and evidence, then make one clear
            moderation decision.
          </p>
          <code className="moderationCard__mono">{uploadId}</code>
        </div>
        <div className="page__headingActions">
          <Link className="button button--ghost" href="/moderation">
            Back to queue
          </Link>
        </div>
      </header>

      <section className="uploadReviewLayout">
        <article className="card videoPreview reviewStage">
          <div className="reviewStage__header">
            <strong>Video preview</strong>
            <span className={statusPillClassName(item.status)}>
              {item.status}
            </span>
          </div>
          <VideoPreview
            fallbackUrl={null}
            playbackUrl={item.playbackUrl}
            posterUrl={item.posterUrl}
          />
        </article>

        <section
          className="decisionPanel"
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
                <strong>Moderator decision</strong>
                <p className="page__description">
                  Actions update creator-visible status, feed visibility, and
                  the moderation audit log.
                </p>
              </div>
              <div className="moderationCard__meta">
                <span className={statusPillClassName(item.moderationStatus)}>
                  {item.moderationStatus}
                </span>
                <span className={statusPillClassName(item.visibilityState)}>
                  {item.visibilityState}
                </span>
              </div>
            </div>
            {item.status !== 'ready' ? (
              <p className="page__description">
                Publish is locked until Mux processing reaches{' '}
                <strong>ready</strong>.
              </p>
            ) : null}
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

          <p className="moderationHotkeys__hint">
            Keyboard: p publish, h hide, r reject, b ban, ? help
          </p>
          <ModerationHotkeys />

          <div className="detailFacts">
            <DetailFact label="Status" value={item.status} />
            <DetailFact label="Visibility" value={item.visibilityState} />
            <DetailFact label="Moderator label" value={item.moderationStatus} />
            <DetailFact
              label="Auto outcome"
              value={item.autoOutcome ?? 'not_scored'}
            />
            <DetailFact
              label="Reports"
              value={
                item.latestReportReason
                  ? `${item.reportCount} - ${item.latestReportReason}`
                  : String(item.reportCount)
              }
            />
          </div>
        </section>
      </section>

      <section className="evidenceGrid">
        <article className="card">
          <strong>Automation</strong>
          <div className="moderationCard__details">
            <span>Run status: {item.latestRunStatus ?? 'none'}</span>
            <span>Policy: {item.policyVersion ?? 'unknown'}</span>
            <span>Vendor: {item.primaryVendor ?? 'unknown'}</span>
            <span>
              Last completed:{' '}
              {item.lastModerationCompletedAt ?? 'not completed'}
            </span>
          </div>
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
            <div className="evidenceFrames">
              {item.evidenceFrames.map((frame) => (
                <div
                  className="evidenceFrame"
                  key={`${frame.thumbnailUrl}-${frame.requestedTimeSeconds}`}
                >
                  <Image
                    alt={`Evidence frame at ${frame.requestedTimeSeconds.toFixed(2)}s`}
                    className="evidenceFrame__image"
                    height={180}
                    src={frame.thumbnailUrl}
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
                            (label) =>
                              `${label.key} (${label.score.toFixed(2)})`,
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
              <p
                className="page__description"
                key={`${flag.key}-${flag.score}`}
              >
                {flag.key} ({flag.score.toFixed(2)})
                {flag.excerpt ? ` - ${flag.excerpt}` : ''}
              </p>
            ))
          )}
        </article>
      </section>
    </section>
  );
}

function DetailFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="detailFact">
      <span className="metric__label">{label}</span>
      <span>{value}</span>
    </div>
  );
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

function shortId(value: string) {
  return value.slice(0, 8);
}
