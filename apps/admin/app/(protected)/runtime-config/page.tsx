import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { getAdminSession } from '../../../src/auth';
import {
  broadcastProductUpdate,
  getRuntimeConfig,
  updateRuntimeConfig,
} from '../../../src/api';

const fallbackOptions = ['mp4-first', 'hls-only', 'poster-only'];
const shadowOptions = ['manual', 'reviewer_allowlist', 'trusted-auto'];

export default async function RuntimeConfigPage() {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const config = await getRuntimeConfig(session.email);

  async function saveConfig(formData: FormData) {
    'use server';

    const session = await getAdminSession();

    if (!session) {
      redirect('/sign-in');
    }

    await updateRuntimeConfig({
      actorId: session.email,
      patch: {
        uploadsEnabled: formData.get('uploadsEnabled') === 'on',
        feedEnabled: formData.get('feedEnabled') === 'on',
        shadowPublishMode: String(
          formData.get('shadowPublishMode') ?? 'manual',
        ),
        playbackFallbackPolicy: String(
          formData.get('playbackFallbackPolicy') ?? 'mp4-first',
        ),
        maintenanceMessage: normalizeOptionalText(
          formData.get('maintenanceMessage'),
        ),
      },
    });
    revalidatePath('/runtime-config');
    revalidatePath('/moderation');
  }

  async function broadcastUpdate(formData: FormData) {
    'use server';

    const session = await getAdminSession();

    if (!session) {
      redirect('/sign-in');
    }

    const title = String(formData.get('title') ?? '').trim();
    const body = String(formData.get('body') ?? '').trim();

    if (!title || !body) {
      return;
    }

    await broadcastProductUpdate({
      actorId: session.email,
      payload: {
        title,
        body,
        deepLink: 'circle://notifications',
      },
    });
    revalidatePath('/runtime-config');
  }

  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Runtime config</div>
          <h1 className="page__title">
            Operational controls without redeploys
          </h1>
          <p className="page__description">
            Keep the private beta honest: pause uploads/feed if needed, force
            new clips back to shadow, and tune fallback behavior from the admin
            shell.
          </p>
        </div>
      </div>
      <div className="grid">
        <article className="metric">
          <div className="metric__label">Uploads enabled</div>
          <div className="metric__value">
            {config.features.uploadsEnabled ? 'On' : 'Off'}
          </div>
        </article>
        <article className="metric">
          <div className="metric__label">Feed enabled</div>
          <div className="metric__value">
            {config.features.feedEnabled ? 'On' : 'Off'}
          </div>
        </article>
        <article className="metric">
          <div className="metric__label">Shadow mode</div>
          <div className="metric__value">
            {config.moderation.shadowPublishMode}
          </div>
        </article>
      </div>
      <form action={saveConfig} className="card adminForm">
        <label className="adminField adminToggle">
          <input
            defaultChecked={config.features.uploadsEnabled}
            name="uploadsEnabled"
            type="checkbox"
          />
          <span>Allow new uploads</span>
        </label>
        <label className="adminField adminToggle">
          <input
            defaultChecked={config.features.feedEnabled}
            name="feedEnabled"
            type="checkbox"
          />
          <span>Serve feed reads</span>
        </label>
        <label className="adminField">
          <span>Shadow publish mode</span>
          <select
            className="auth__input"
            defaultValue={config.moderation.shadowPublishMode}
            name="shadowPublishMode"
          >
            {shadowOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="adminField">
          <span>Playback fallback policy</span>
          <select
            className="auth__input"
            defaultValue={config.feed.playbackFallbackPolicy}
            name="playbackFallbackPolicy"
          >
            {fallbackOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="adminField">
          <span>Maintenance message</span>
          <textarea
            className="auth__input adminTextarea"
            defaultValue={config.copy.maintenanceMessage ?? ''}
            name="maintenanceMessage"
            placeholder="Optional humane copy shown in the app."
          />
        </label>
        <button className="button button--primary" type="submit">
          Save runtime config
        </button>
      </form>
      <form action={broadcastUpdate} className="card adminForm">
        <strong>Send a product broadcast</strong>
        <p className="page__description">
          Rare operational or product updates land in the in-app inbox with the
          <code>product_broadcast</code> notification type.
        </p>
        <label className="adminField">
          <span>Title</span>
          <input
            className="auth__input"
            name="title"
            placeholder="Circle update"
          />
        </label>
        <label className="adminField">
          <span>Body</span>
          <textarea
            className="auth__input adminTextarea"
            name="body"
            placeholder="Tell testers what changed or what to expect."
          />
        </label>
        <button className="button button--ghost" type="submit">
          Send broadcast
        </button>
      </form>
    </section>
  );
}

function normalizeOptionalText(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
