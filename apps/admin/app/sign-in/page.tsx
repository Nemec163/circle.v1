import {
  DEFAULT_ADMIN_REDIRECT_PATH,
  hasSafeAdminSessionSecret,
  isOAuthAuthEnabled,
  isStubAuthEnabled,
  sanitizeAdminRedirectPath,
} from '../../src/auth';

type SignInPageProps = {
  searchParams?: Promise<{
    next?: string | string[];
  }>;
};

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const stubAuth = isStubAuthEnabled();
  const oauthAuth = isOAuthAuthEnabled();
  const params = (await searchParams) ?? {};
  const nextValue = Array.isArray(params.next) ? params.next[0] : params.next;
  const redirectTarget = sanitizeAdminRedirectPath(nextValue);
  const hasSecureSecret = hasSafeAdminSessionSecret();

  return (
    <main className="auth" data-testid="admin.sign-in.page">
      <section className="auth__card" data-testid="admin.sign-in.card">
        <div>
          <div className="page__eyebrow">Circle Admin</div>
          <h1 className="page__title">Protected moderator access</h1>
          <p className="page__description">
            Sign in with an approved moderator identity to review uploads and
            manage runtime safety controls.
          </p>
        </div>
        {stubAuth ? (
          <form
            action="/api/auth/stub"
            className="auth__form"
            data-testid="admin.sign-in.form"
            method="post"
          >
            <label htmlFor="email">Moderator email</label>
            <input
              className="auth__input"
              defaultValue="moderator@circle.test"
              data-testid="admin.sign-in.email"
              id="email"
              name="email"
              placeholder="moderator@circle.test"
              type="email"
            />
            <input name="next" type="hidden" value={redirectTarget} />
            <button
              className="button button--primary"
              data-testid="admin.sign-in.submit"
              type="submit"
            >
              Continue
            </button>
          </form>
        ) : (
          <form
            action="/api/auth/google/start"
            className="auth__form"
            data-testid="admin.sign-in.form"
            method="get"
          >
            <input name="next" type="hidden" value={redirectTarget} />
            <button
              className="button button--primary"
              data-testid="admin.sign-in.submit"
              disabled={!oauthAuth}
              type="submit"
            >
              {oauthAuth
                ? 'Continue with Google'
                : 'Moderator sign-in unavailable'}
            </button>
          </form>
        )}
        <p className="auth__hint">
          Current mode:{' '}
          <strong>
            {stubAuth ? 'local development' : oauthAuth ? 'oauth' : 'locked'}
          </strong>
          .
        </p>
        {!hasSecureSecret ? (
          <p className="auth__hint">
            Admin access requires a configured session secret before moderator
            sessions can be issued.
          </p>
        ) : null}
        {redirectTarget !== DEFAULT_ADMIN_REDIRECT_PATH ? (
          <p className="auth__hint">
            After sign-in you will return to <code>{redirectTarget}</code>.
          </p>
        ) : null}
      </section>
    </main>
  );
}
