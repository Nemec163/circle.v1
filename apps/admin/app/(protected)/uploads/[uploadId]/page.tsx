import { notFound, redirect } from 'next/navigation';

import { getAdminSession } from '../../../../src/auth';
import { getModerationQueue } from '../../../../src/api';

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
  const queue = await getModerationQueue(session.email);
  const item = queue.items.find((candidate) => candidate.uploadId === uploadId);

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
          <strong>Reports</strong>
          <p className="page__description">
            {item.reportCount}{' '}
            {item.latestReportReason ? `· ${item.latestReportReason}` : ''}
          </p>
        </article>
      </div>
    </section>
  );
}
