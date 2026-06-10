import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createAppServices } from '../src/services/app-services.js';
import {
  createUploadService,
  type InMemoryModerationAuditLogSeed,
  type InMemoryModerationRunSeed,
} from '../src/services/upload-service.js';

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

describe('moderation stats route', () => {
  let app: Awaited<ReturnType<typeof buildApp>> | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('tracks green overturns, green confirmations, gray approvals, and ignores unscored decisions', async () => {
    app = await createModerationStatsTestApp({
      auditLogs: [
        moderationAuditLog({
          action: 'hide',
          createdAt: '2026-04-02T00:00:00.000Z',
          uploadId: uploadIds.greenOverturned,
        }),
        moderationAuditLog({
          action: 'approve',
          createdAt: '2026-04-04T00:00:00.000Z',
          uploadId: uploadIds.greenConfirmed,
        }),
        moderationAuditLog({
          action: 'approve',
          createdAt: '2026-04-06T00:00:00.000Z',
          uploadId: uploadIds.grayApproved,
        }),
        moderationAuditLog({
          action: 'reject',
          createdAt: '2026-04-06T12:00:00.000Z',
          uploadId: uploadIds.unscoredRejected,
        }),
        moderationAuditLog({
          action: 'auto_publish_green',
          actorId: 'system:auto_moderation',
          createdAt: '2026-04-08T00:00:00.000Z',
          uploadId: uploadIds.autoPublished,
        }),
      ],
      runs: [
        moderationRun({
          completedAt: '2026-04-01T00:00:00.000Z',
          outcome: 'green',
          uploadId: uploadIds.greenOverturned,
        }),
        moderationRun({
          completedAt: '2026-04-03T00:00:00.000Z',
          outcome: 'green',
          uploadId: uploadIds.greenConfirmed,
        }),
        moderationRun({
          completedAt: '2026-04-05T00:00:00.000Z',
          outcome: 'gray',
          uploadId: uploadIds.grayApproved,
        }),
        moderationRun({
          completedAt: '2026-04-07T00:00:00.000Z',
          outcome: 'red',
          uploadId: uploadIds.redRun,
        }),
        moderationRun({
          completedAt: '2026-04-08T00:00:00.000Z',
          outcome: 'green',
          uploadId: uploadIds.autoPublished,
        }),
        moderationRun({
          completedAt: null,
          outcome: null,
          status: 'failed',
          uploadId: uploadIds.unscoredRejected,
        }),
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/stats',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      totalRuns: 5,
      runsByOutcome: {
        green: 3,
        gray: 1,
        red: 1,
      },
      decidedByModerator: 3,
      greenDecisions: 2,
      greenOverturns: 1,
      greenOverturnRate: 1 / 2,
      grayApprovals: 1,
      autoPublished: 1,
    });
  });

  it('excludes old runs and old moderator decisions from the trailing window', async () => {
    app = await createModerationStatsTestApp({
      auditLogs: [
        moderationAuditLog({
          action: 'hide',
          createdAt: '2026-04-01T00:00:00.000Z',
          uploadId: uploadIds.recentGreenOldDecision,
        }),
        moderationAuditLog({
          action: 'hide',
          createdAt: '2026-04-08T00:00:00.000Z',
          uploadId: uploadIds.oldGreenRecentDecision,
        }),
        moderationAuditLog({
          action: 'auto_publish_green',
          actorId: 'system:auto_moderation',
          createdAt: '2026-04-01T00:00:00.000Z',
          uploadId: uploadIds.oldAutoPublished,
        }),
      ],
      runs: [
        moderationRun({
          completedAt: '2026-04-07T00:00:00.000Z',
          outcome: 'green',
          uploadId: uploadIds.recentGreenOldDecision,
        }),
        moderationRun({
          completedAt: '2026-03-01T00:00:00.000Z',
          outcome: 'green',
          uploadId: uploadIds.oldGreenRecentDecision,
        }),
        moderationRun({
          completedAt: '2026-03-30T00:00:00.000Z',
          outcome: 'green',
          uploadId: uploadIds.oldAutoPublished,
        }),
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/moderation/stats?days=7',
      headers: adminHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      totalRuns: 1,
      runsByOutcome: {
        green: 1,
        gray: 0,
        red: 0,
      },
      decidedByModerator: 0,
      greenDecisions: 0,
      greenOverturns: 0,
      greenOverturnRate: null,
      grayApprovals: 0,
      autoPublished: 0,
    });
  });
});

async function createModerationStatsTestApp(params: {
  auditLogs: InMemoryModerationAuditLogSeed[];
  runs: InMemoryModerationRunSeed[];
}) {
  const services = createAppServices(env);

  services.uploads = createUploadService(env, {
    moderationAuditLogs: params.auditLogs,
    moderationRuns: params.runs,
    notifications: services.notifications,
    now: () => new Date('2026-04-10T00:00:00.000Z'),
    runtimeConfig: services.runtimeConfig,
  });

  return buildApp({ env, services });
}

function moderationRun(
  params: Omit<InMemoryModerationRunSeed, 'id' | 'status'> & {
    status?: InMemoryModerationRunSeed['status'];
  },
): InMemoryModerationRunSeed {
  return {
    id: `run-${params.uploadId}`,
    createdAt: params.completedAt ?? undefined,
    completedAt: params.completedAt,
    outcome: params.outcome,
    status: params.status ?? 'completed',
    uploadId: params.uploadId,
  };
}

function moderationAuditLog(params: {
  action: string;
  actorId?: string | undefined;
  createdAt: string;
  uploadId: string;
}): InMemoryModerationAuditLogSeed {
  return {
    action: params.action,
    actorId: params.actorId ?? 'moderator@circle.test',
    createdAt: params.createdAt,
    metadata: {},
    targetEntityId: params.uploadId,
    targetEntityType: 'upload_intent',
  };
}

function adminHeaders() {
  return {
    'x-circle-admin-actor': 'moderator@circle.test',
    'x-circle-admin-secret': env.ADMIN_SESSION_SECRET,
  };
}

const uploadIds = {
  autoPublished: '6a1f9451-2f6d-4b80-baf8-763a44df1005',
  grayApproved: '6a1f9451-2f6d-4b80-baf8-763a44df1003',
  greenConfirmed: '6a1f9451-2f6d-4b80-baf8-763a44df1002',
  greenOverturned: '6a1f9451-2f6d-4b80-baf8-763a44df1001',
  oldAutoPublished: '6a1f9451-2f6d-4b80-baf8-763a44df1009',
  oldGreenRecentDecision: '6a1f9451-2f6d-4b80-baf8-763a44df1008',
  recentGreenOldDecision: '6a1f9451-2f6d-4b80-baf8-763a44df1007',
  redRun: '6a1f9451-2f6d-4b80-baf8-763a44df1004',
  unscoredRejected: '6a1f9451-2f6d-4b80-baf8-763a44df1006',
};
