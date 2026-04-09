import { isStubAuthEnabled } from '../../src/auth';

export default function SignInPage() {
  const stubAuth = isStubAuthEnabled();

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
          <button className="button button--primary" type="submit">
            {stubAuth ? 'Sign in with stub session' : 'Stub auth disabled'}
          </button>
        </form>
        <p className="auth__hint">
          Current mode: <strong>{stubAuth ? 'stub' : 'oauth'}</strong>. Swap to
          real OAuth by setting
          <code> ADMIN_AUTH_MODE=oauth</code> and replacing the auth routes.
        </p>
      </section>
    </main>
  );
}
