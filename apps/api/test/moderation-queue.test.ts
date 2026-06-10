import { afterEach, describe, expect, it } from 'vitest';

import type { AutoModerationOutcome } from '@circle/contracts';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createAppServices } from '../src/services/app-services.js';
import { createUploadService } from '../src/services/upload-service.js';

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

type QueueMetadata = {
  autoOutcome: AutoModerationOutcome | null;
  autoOutcomeUpdatedAt: string | null;
  hasAutomatedEvidence: boolean;
  lastReportAt: string | null;
  latestReportReason: string | null;
  latestRunStatus: 'completed' | null;
  policyVersion: string | null;
  reportCount: number;
  riskReasons: string[];
};

type QueueFixture = {
  activityAt: string;
  outcome: AutoModerationOutcome | null;
  reportCount: number;
};

const queueFixtures: QueueFixture[] = [
  {
    activityAt: '2026-04-10T00:07:00.000Z',
    outcome: 'red',
    reportCount: 2,
  },
  {
    activityAt: '2026-04-10T00:06:00.000Z',
    outcome: 'red',
    reportCount: 0,
  },
  {
    activityAt: '2026-04-10T00:05:00.000Z',
    outcome: 'gray',
    reportCount: 1,
  },
  {
    activityAt: '2026-04-10T00:04:00.000Z',
    outcome: 'green',
    reportCount: 1,
  },
  {
    activityAt: '2026-04-10T00:03:00.000Z',
    outcome: 'green',
    reportCount: 0,
  },
  {
    activityAt: '2026-04-10T00:02:00.000Z',
    outcome: null,
    reportCount: 1,
  },
  {
    activityAt: '2026-04-10T00:01:00.000Z',
    outcome: null,
    reportCount: 0,
  },
];

describe('moderation queue route', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('paginates queue items without overlap or loss', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;
    await seedModerationQueue(setup);

    const fullList = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?limit=100',
      headers: adminHeaders(),
    });
    const firstPage = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?limit=4',
      headers: adminHeaders(),
    });

    expect(fullList.statusCode).toBe(200);
    expect(firstPage.statusCode).toBe(200);
    expect(firstPage.json().nextCursor).toEqual(expect.any(String));

    const secondPage = await app.inject({
      method: 'GET',
      url: `/v1/moderation/queue?limit=4&cursor=${encodeURIComponent(
        firstPage.json().nextCursor as string,
      )}`,
      headers: adminHeaders(),
    });

    expect(secondPage.statusCode).toBe(200);
    expect(secondPage.json().nextCursor).toBeNull();

    const fullIds = readQueueUploadIds(fullList.json());
    const stitchedIds = [
      ...readQueueUploadIds(firstPage.json()),
      ...readQueueUploadIds(secondPage.json()),
    ];

    expect(stitchedIds).toEqual(fullIds);
    expect(new Set(stitchedIds).size).toBe(stitchedIds.length);
  });

  it('filters queue items by automated moderation outcome', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;
    await seedModerationQueue(setup);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?limit=100&outcome=red',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().items).toHaveLength(2);
    expect(
      response
        .json()
        .items.every(
          (item: { autoOutcome: unknown }) => item.autoOutcome === 'red',
        ),
    ).toBe(true);
  });

  it('filters queue items to uploads with reports', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;
    await seedModerationQueue(setup);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?limit=100&hasReports=true',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().items).toHaveLength(4);
    expect(
      response
        .json()
        .items.every((item: { reportCount: number }) => item.reportCount > 0),
    ).toBe(true);
  });

  it('filters queue items by upload lifecycle status', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;
    await seedModerationQueue(setup);

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?limit=100&status=ready',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().items).toHaveLength(queueFixtures.length);
    expect(
      response
        .json()
        .items.every((item: { status: unknown }) => item.status === 'ready'),
    ).toBe(true);
  });

  it('searches queue items by upload or session id fragment', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;
    await seedModerationQueue(setup);

    const fullList = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?limit=100',
      headers: adminHeaders(),
    });
    const [target] = fullList.json().items as Array<{
      sessionId: string;
      uploadId: string;
    }>;

    const uploadSearch = await app.inject({
      method: 'GET',
      url: `/v1/moderation/queue?limit=100&search=${target.uploadId}`,
      headers: adminHeaders(),
    });
    const sessionSearch = await app.inject({
      method: 'GET',
      url: `/v1/moderation/queue?limit=100&search=${target.sessionId}`,
      headers: adminHeaders(),
    });

    expect(fullList.statusCode).toBe(200);
    expect(uploadSearch.statusCode).toBe(200);
    expect(sessionSearch.statusCode).toBe(200);
    expect(readQueueUploadIds(uploadSearch.json())).toEqual([target.uploadId]);
    expect(readQueueUploadIds(sessionSearch.json())).toEqual([target.uploadId]);
  });

  it('rejects invalid moderation queue cursors', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?cursor=not-a-valid-cursor',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'MODERATION_QUEUE_CURSOR_INVALID',
      },
    });
  });

  it('rejects invalid moderation queue status filters', async () => {
    const setup = await createModerationQueueTestApp();
    app = setup.app;

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/queue?status=published',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: 'MODERATION_QUEUE_STATUS_INVALID',
      },
    });
  });
});

async function createModerationQueueTestApp() {
  let currentTime = Date.parse('2026-04-10T00:00:00.000Z');
  const metadataByUploadId = new Map<string, QueueMetadata>();
  const services = createAppServices(env);

  services.uploads = createUploadService(env, {
    moderationQueueMetadata: (uploadId) => metadataByUploadId.get(uploadId),
    notifications: services.notifications,
    now: () => new Date(currentTime),
    runtimeConfig: services.runtimeConfig,
  });

  const app = await buildApp({ env, services });

  return {
    app,
    metadataByUploadId,
    async createQueueUpload() {
      currentTime += 1_000;
      const token = await createSessionToken(app);
      const created = await app.inject({
        method: 'POST',
        url: '/v1/uploads',
        headers: { authorization: `Bearer ${token}` },
      });

      expect(created.statusCode).toBe(201);

      const uploadId = created.json().uploadId as string;
      const stubUpload = await app.inject({
        method: 'PUT',
        url: `/v1/uploads/${uploadId}/stub-upload`,
        payload: Buffer.from('video-bytes'),
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'video/quicktime',
        },
      });

      expect(stubUpload.statusCode).toBe(200);
      currentTime += 2_500;

      return uploadId;
    },
  };
}

async function seedModerationQueue(
  setup: Awaited<ReturnType<typeof createModerationQueueTestApp>>,
) {
  for (const fixture of queueFixtures) {
    const uploadId = await setup.createQueueUpload();

    setup.metadataByUploadId.set(uploadId, {
      autoOutcome: fixture.outcome,
      autoOutcomeUpdatedAt: fixture.outcome ? fixture.activityAt : null,
      hasAutomatedEvidence: fixture.outcome !== null,
      lastReportAt: fixture.reportCount > 0 ? fixture.activityAt : null,
      latestReportReason: fixture.reportCount > 0 ? 'spam' : null,
      latestRunStatus: fixture.outcome ? 'completed' : null,
      policyVersion: fixture.outcome ? 'test-policy' : null,
      reportCount: fixture.reportCount,
      riskReasons: fixture.outcome === 'red' ? ['high_risk'] : [],
    });
  }
}

function readQueueUploadIds(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const items = (payload as { items?: Array<{ uploadId: string }> }).items;

  return Array.isArray(items) ? items.map((item) => item.uploadId) : [];
}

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
      displayName: `Moderation Queue User ${sessionCounter}`,
      email: `moderation-queue-${sessionCounter}@example.com`,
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
