import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const baseEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
  SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
  SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
} as const;

describe('moderation readiness route', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('requires admin credentials', async () => {
    const env = loadEnv(baseEnv);
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/readiness',
    });

    expect(response.statusCode).toBe(401);
  });

  it('reports degraded readiness when AI and Mux secrets are missing', async () => {
    const env = loadEnv(baseEnv);
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/readiness',
      headers: adminHeaders(env.ADMIN_SESSION_SECRET),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'degraded',
      uploadProvider: 'stub',
      checks: {
        autoPublishGreenEnabled: false,
        moderationEnabled: true,
        muxCredentialsConfigured: false,
        muxWebhookConfigured: false,
        openaiConfigured: false,
        preflightEnabled: true,
        transcriptEnabled: true,
      },
      capabilities: {
        asyncEvidenceEnrichment: false,
        muxDirectUploads: false,
        muxWebhookIngestion: false,
        preflightImageModeration: false,
        transcriptModeration: false,
      },
      blockers: [
        'openai_api_key_missing',
        'mux_credentials_missing',
        'mux_webhook_secret_missing',
      ],
    });
  });

  it('reports ready when live AI moderation dependencies are configured', async () => {
    const env = loadEnv({
      ...baseEnv,
      MUX_TOKEN_ID: 'mux-token-id',
      MUX_TOKEN_SECRET: 'mux-token-secret',
      MUX_WEBHOOK_SECRET: 'mux-webhook-secret',
      OPENAI_API_KEY: 'openai-key',
    });
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/readiness',
      headers: adminHeaders(env.ADMIN_SESSION_SECRET),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ready',
      uploadProvider: 'mux',
      checks: {
        muxCredentialsConfigured: true,
        muxWebhookConfigured: true,
        openaiConfigured: true,
      },
      capabilities: {
        asyncEvidenceEnrichment: true,
        muxDirectUploads: true,
        muxWebhookIngestion: true,
        preflightImageModeration: true,
        transcriptModeration: true,
      },
      blockers: [],
    });
  });
});

function adminHeaders(secret: string) {
  return {
    'x-circle-admin-actor': 'moderator@circle.test',
    'x-circle-admin-secret': secret,
  };
}
