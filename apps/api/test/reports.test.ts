import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createAppServices } from '../src/services/app-services.js';
import {
  createInMemoryReportService,
  createSeedReportVideoAssets,
} from '../src/services/report-service.js';

const env = loadEnv({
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
});

const reportableSeedVideoAssetId = '4b2d0f0b-71a1-4f1e-9fa8-27b741db0001';

describe('report routes', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('submits a report and returns the persisted report', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);
    const videoAssetId = await getReportableVideoAssetId(app, token);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        videoAssetId,
        reason: 'spam',
        details: '  Reposted ad loop.  ',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      id: expect.any(String),
      videoAssetId,
      reason: 'spam',
      status: 'open',
      createdAt: expect.any(String),
    });
  });

  it('rejects unknown report reasons', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);
    const videoAssetId = await getReportableVideoAssetId(app, token);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        videoAssetId,
        reason: 'copyright',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'REPORT_REASON_INVALID',
      },
    });
  });

  it('dedupes a second open report for the same session and video', async () => {
    app = await buildApp({ env });
    const token = await createSessionToken(app);
    const videoAssetId = await getReportableVideoAssetId(app, token);

    const first = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        videoAssetId,
        reason: 'spam',
      },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        videoAssetId,
        reason: 'spam',
        details: 'same report again',
      },
    });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());

    const list = await app.inject({
      method: 'GET',
      url: '/v1/moderation/reports',
      headers: adminHeaders(),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      items: [
        expect.objectContaining({
          id: first.json().id,
          videoAssetId,
          status: 'open',
        }),
      ],
    });
    expect(list.json().items).toHaveLength(1);
  });

  it('blocks report submission when reporting is disabled', async () => {
    const disabledEnv = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      API_BASE_URL: 'http://localhost:3001',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      REDIS_URL: 'redis://localhost:6379',
      ADMIN_SESSION_SECRET: env.ADMIN_SESSION_SECRET,
      RUNTIME_REPORTING_ENABLED: 'false',
      SEED_VIDEO_ONE_URL: 'https://example.com/seed-1.mp4',
      SEED_VIDEO_TWO_URL: 'https://example.com/seed-2.mp4',
      SEED_VIDEO_THREE_URL: 'https://example.com/seed-3.mp4',
    });
    app = await buildApp({ env: disabledEnv });
    const token = await createSessionToken(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        videoAssetId: reportableSeedVideoAssetId,
        reason: 'spam',
      },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({
      error: {
        code: 'FEATURE_DISABLED',
      },
    });
  });

  it('rejects unauthenticated report submission', async () => {
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      payload: {
        videoAssetId: reportableSeedVideoAssetId,
        reason: 'spam',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: {
        code: 'SESSION_REQUIRED',
      },
    });
  });

  it('lists open reports for admins and resolves them with an audit log', async () => {
    const services = createAppServices(env);
    const reports = createInMemoryReportService({
      runtimeConfig: services.runtimeConfig,
      videoAssets: createSeedReportVideoAssets(env),
    });
    services.reports = reports;
    app = await buildApp({ env, services });
    const session = await createSession(app);
    const token = session.json().token as string;
    const sessionId = session.json().session.id as string;
    const videoAssetId = await getReportableVideoAssetId(app, token);

    const submitted = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        videoAssetId,
        reason: 'harassment',
        details: 'Targeted abuse in the clip.',
      },
    });
    const reportId = submitted.json().id as string;

    const list = await app.inject({
      method: 'GET',
      url: '/v1/moderation/reports',
      headers: adminHeaders(),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      items: [
        {
          id: reportId,
          videoAssetId,
          uploadId: null,
          reporterSessionId: sessionId,
          reason: 'harassment',
          details: 'Targeted abuse in the clip.',
          status: 'open',
          playbackId: `stub-${videoAssetId}`,
          playbackUrl: expect.any(String),
          posterUrl: expect.any(String),
          createdAt: expect.any(String),
        },
      ],
      nextCursor: null,
    });

    const resolved = await app.inject({
      method: 'POST',
      url: `/v1/moderation/reports/${reportId}/resolve`,
      headers: adminHeaders(),
      payload: {
        status: 'resolved',
      },
    });

    expect(resolved.statusCode).toBe(200);
    expect(resolved.json()).toMatchObject({
      id: reportId,
      status: 'resolved',
    });

    const afterResolve = await app.inject({
      method: 'GET',
      url: '/v1/moderation/reports',
      headers: adminHeaders(),
    });

    expect(afterResolve.statusCode).toBe(200);
    expect(afterResolve.json()).toMatchObject({
      items: [],
      nextCursor: null,
    });
    expect(reports.getAuditLogs()).toMatchObject([
      {
        action: 'report_resolved',
        actorId: 'moderator@circle.test',
        targetEntityId: reportId,
        targetEntityType: 'report',
        metadata: {
          nextStatus: 'resolved',
          previousStatus: 'open',
          reportId,
          videoAssetId,
        },
      },
    ]);
  });

  it('filters admin reports by reason, status, and upload id search', async () => {
    const videoAssetOneId = '00000000-0000-4000-8000-000000000101';
    const videoAssetTwoId = '00000000-0000-4000-8000-000000000102';
    const videoAssetThreeId = '00000000-0000-4000-8000-000000000103';
    const uploadOneId = '10000000-0000-4000-8000-000000000101';
    const uploadTwoId = '10000000-0000-4000-8000-000000000102';
    const uploadThreeId = '10000000-0000-4000-8000-000000000103';
    const services = createAppServices(env);
    services.reports = createInMemoryReportService({
      runtimeConfig: services.runtimeConfig,
      videoAssets: [
        { id: videoAssetOneId, uploadId: uploadOneId },
        { id: videoAssetTwoId, uploadId: uploadTwoId },
        { id: videoAssetThreeId, uploadId: uploadThreeId },
      ],
    });
    app = await buildApp({ env, services });
    const token = await createSessionToken(app);

    const resolvedSpam = await submitReport(app, token, {
      reason: 'spam',
      videoAssetId: videoAssetOneId,
    });
    await submitReport(app, token, {
      reason: 'violence',
      videoAssetId: videoAssetTwoId,
    });
    const openSpam = await submitReport(app, token, {
      reason: 'spam',
      videoAssetId: videoAssetThreeId,
    });

    const resolved = await app.inject({
      method: 'POST',
      url: `/v1/moderation/reports/${resolvedSpam.id}/resolve`,
      headers: adminHeaders(),
      payload: {
        status: 'resolved',
      },
    });
    const reasonFiltered = await app.inject({
      method: 'GET',
      url: '/v1/moderation/reports?limit=100&reason=spam',
      headers: adminHeaders(),
    });
    const statusFiltered = await app.inject({
      method: 'GET',
      url: '/v1/moderation/reports?limit=100&status=resolved',
      headers: adminHeaders(),
    });
    const uploadSearch = await app.inject({
      method: 'GET',
      url: `/v1/moderation/reports?limit=100&search=${uploadTwoId}`,
      headers: adminHeaders(),
    });

    expect(resolved.statusCode).toBe(200);
    expect(reasonFiltered.statusCode).toBe(200);
    expect(statusFiltered.statusCode).toBe(200);
    expect(uploadSearch.statusCode).toBe(200);
    expect(reasonFiltered.json().items).toEqual([
      expect.objectContaining({
        id: openSpam.id,
        reason: 'spam',
        status: 'open',
        uploadId: uploadThreeId,
      }),
    ]);
    expect(statusFiltered.json().items).toEqual([
      expect.objectContaining({
        id: resolvedSpam.id,
        reason: 'spam',
        status: 'resolved',
        uploadId: uploadOneId,
      }),
    ]);
    expect(uploadSearch.json().items).toEqual([
      expect.objectContaining({
        reason: 'violence',
        status: 'open',
        uploadId: uploadTwoId,
      }),
    ]);
  });

  it('rejects invalid report status filters', async () => {
    app = await buildApp({ env });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/reports?status=published',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'REPORT_STATUS_INVALID',
      },
    });
  });
});

function adminHeaders() {
  return {
    'x-circle-admin-actor': 'moderator@circle.test',
    'x-circle-admin-secret': env.ADMIN_SESSION_SECRET,
  };
}

let sessionCounter = 0;

async function createSession(app: Awaited<ReturnType<typeof buildApp>>) {
  sessionCounter += 1;
  return app.inject({
    method: 'POST',
    url: '/v1/session/email/register',
    payload: {
      displayName: `Report User ${sessionCounter}`,
      email: `report-${sessionCounter}@example.com`,
      password: 'S3cure passphrase!!',
    },
  });
}

async function createSessionToken(
  app: Awaited<ReturnType<typeof buildApp>>,
): Promise<string> {
  const session = await createSession(app);

  return session.json().token;
}

async function getReportableVideoAssetId(
  app: Awaited<ReturnType<typeof buildApp>>,
  token: string,
) {
  const feed = await app.inject({
    method: 'GET',
    url: '/v1/feed/next',
    headers: { authorization: `Bearer ${token}` },
  });

  expect(feed.statusCode).toBe(200);

  return feed.json().item.id as string;
}

async function submitReport(
  app: Awaited<ReturnType<typeof buildApp>>,
  token: string,
  input: {
    reason: string;
    videoAssetId: string;
  },
): Promise<{ id: string }> {
  const response = await app.inject({
    method: 'POST',
    url: '/v1/reports',
    headers: { authorization: `Bearer ${token}` },
    payload: input,
  });

  expect(response.statusCode).toBe(201);

  return response.json() as { id: string };
}
