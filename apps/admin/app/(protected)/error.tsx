'use client';

import Link from 'next/link';
import { useEffect } from 'react';

type ProtectedErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ProtectedError({ error, reset }: ProtectedErrorProps) {
  useEffect(() => {
    console.error('[admin.route.error]', {
      digest: error.digest,
      message: error.message,
    });
  }, [error]);

  return (
    <section className="page" data-testid="admin.route.error">
      <article className="card adminFallback">
        <div>
          <div className="page__eyebrow">Admin fetch failed</div>
          <h1 className="page__title">Could not load this admin view</h1>
          <p className="page__description">
            Retry the request. If the failure repeats, keep moderation paused
            until API health is restored.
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
