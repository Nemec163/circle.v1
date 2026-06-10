'use client';

import Link from 'next/link';
import { useEffect } from 'react';

type UploadDetailErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function UploadDetailError({
  error,
  reset,
}: UploadDetailErrorProps) {
  useEffect(() => {
    console.error('[admin.upload-detail.error]', {
      digest: error.digest,
      message: error.message,
    });
  }, [error]);

  return (
    <section className="page" data-testid="admin.upload.error">
      <article className="card adminFallback">
        <div>
          <div className="page__eyebrow">Upload detail failed</div>
          <h1 className="page__title">Could not load this upload</h1>
          <p className="page__description">
            Retry the request. If the failure repeats, keep moderation paused
            until the upload detail API is healthy.
          </p>
        </div>
        <div className="adminFallback__actions">
          <button className="button button--primary" onClick={reset}>
            Retry
          </button>
          <Link className="button button--ghost" href="/moderation">
            Moderation queue
          </Link>
        </div>
      </article>
    </section>
  );
}
