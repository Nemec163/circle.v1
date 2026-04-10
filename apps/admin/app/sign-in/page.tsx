import {
  DEFAULT_ADMIN_REDIRECT_PATH,
  hasSafeAdminSessionSecret,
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
  const params = (await searchParams) ?? {};
  const nextValue = Array.isArray(params.next) ? params.next[0] : params.next;
  const redirectTarget = sanitizeAdminRedirectPath(nextValue);
  const hasSecureSecret = hasSafeAdminSessionSecret();

  return (
    <main className="auth">
      <section className="auth__card">
        <div>
          <div className="page__eyebrow">Circle Admin</div>
          <h1 className="page__title">Protected moderator access</h1>
          <p className="page__description">
            This shell keeps admin routes behind a session gate from day one.
            OAuth wiring can replace the stub without changing protected route
            boundaries.
          </p>
        </div>
        <form action="/api/auth/stub" className="auth__form" method="post">
          <label htmlFor="email">Moderator email</label>
          <input
            className="auth__input"
            defaultValue="moderator@circle.test"
            id="email"
            name="email"
            placeholder="moderator@circle.test"
            type="email"
          />
          <input name="next" type="hidden" value={redirectTarget} />
          <button className="button button--primary" type="submit">
            {stubAuth ? 'Sign in with stub session' : 'Stub auth disabled'}
          </button>
        </form>
        <p className="auth__hint">
          Current mode:{' '}
          <strong>
            {stubAuth ? 'stub' : hasSecureSecret ? 'oauth' : 'stub-blocked'}
          </strong>
          . Swap to real OAuth by setting <code> ADMIN_AUTH_MODE=oauth</code>{' '}
          and replacing the auth routes.
        </p>
        {!hasSecureSecret ? (
          <p className="auth__hint">
            Stub sign-in requires a non-default{' '}
            <code>ADMIN_SESSION_SECRET</code>. Unsafe defaults are rejected to
            prevent forged admin cookies.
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
