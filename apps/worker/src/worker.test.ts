import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';
import type { Pool, PoolClient } from 'pg';

const {
  PoolMock,
  QueueMock,
  RedisMock,
  WorkerMock,
  queueInstances,
  workerInstances,
} = vi.hoisted(() => {
  const queueInstances: Array<{
    add: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
    name: string;
  }> = [];
  const workerInstances: Array<{
    close: ReturnType<typeof vi.fn>;
    name: string;
    processor: unknown;
  }> = [];
  const client = {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    release: vi.fn(),
  };
  const pool = {
    connect: vi.fn().mockResolvedValue(client),
    end: vi.fn().mockResolvedValue(undefined),
  };
  const redis = {
    del: vi.fn().mockResolvedValue(1),
    disconnect: vi.fn(),
    on: vi.fn(),
    quit: vi.fn().mockResolvedValue('OK'),
  };

  return {
    PoolMock: vi.fn(function () {
      return pool;
    }),
    QueueMock: vi.fn(function (name: string) {
      const instance = {
        add: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
        name,
      };
      queueInstances.push(instance);
      return instance;
    }),
    RedisMock: vi.fn(function () {
      return redis;
    }),
    WorkerMock: vi.fn(function (name: string, processor: unknown) {
      const instance = {
        close: vi.fn().mockResolvedValue(undefined),
        name,
        processor,
      };
      workerInstances.push(instance);
      return instance;
    }),
    queueInstances,
    workerInstances,
  };
});

vi.mock('bullmq', () => ({
  Queue: QueueMock,
  Worker: WorkerMock,
}));

vi.mock('ioredis', () => ({
  Redis: RedisMock,
}));

vi.mock('pg', () => ({
  Pool: PoolMock,
}));

import { loadWorkerEnv, queueNames } from '@circle/config';

import { runModerationEnrichment } from './moderation-jobs.js';
import {
  closeQueueWorkers,
  createQueueWorkers,
  enqueueOutstandingModerationEnrichment,
  enqueueOutstandingUploadRecovery,
  processModerationEnrichmentJob,
  registerWorkerShutdownHooks,
  uploadWorkerTestHelpers,
} from './worker.js';

afterEach(() => {
  queueInstances.length = 0;
  workerInstances.length = 0;
  vi.clearAllMocks();
});

describe('worker recovery bootstrap', () => {
  it('rebuilds recovery jobs for active uploads from Postgres state', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          asset_status: 'created',
          client_completed_at: null,
          expires_at: '2026-04-09T13:05:00.000Z',
          ready_at: null,
          upload_id: 'upload-created',
          upload_status: 'created',
          upload_updated_at: '2026-04-09T13:00:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T13:00:00.000Z',
        },
        {
          asset_status: 'processing',
          client_completed_at: '2026-04-09T13:06:00.000Z',
          expires_at: '2026-04-09T13:05:00.000Z',
          ready_at: null,
          upload_id: 'upload-processing',
          upload_status: 'processing',
          upload_updated_at: '2026-04-09T13:06:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T13:06:00.000Z',
        },
        {
          asset_status: 'ready',
          client_completed_at: '2026-04-09T12:00:00.000Z',
          expires_at: '2026-04-09T11:55:00.000Z',
          ready_at: '2026-04-09T12:10:00.000Z',
          upload_id: 'upload-shadow-ready',
          upload_status: 'ready',
          upload_updated_at: '2026-04-09T12:10:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T12:10:00.000Z',
        },
        {
          asset_status: 'failed',
          client_completed_at: '2026-04-09T11:00:00.000Z',
          expires_at: '2026-04-09T10:55:00.000Z',
          ready_at: null,
          upload_id: 'upload-failed',
          upload_status: 'failed',
          upload_updated_at: '2026-04-09T12:10:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T12:10:00.000Z',
        },
      ],
    } as never);
    const pool = createPool(query);
    const reconciliationQueue = createQueueMock();
    const cleanupQueue = createQueueMock();
    const now = () => new Date('2026-04-09T13:10:00.000Z');

    await enqueueOutstandingUploadRecovery(
      pool,
      reconciliationQueue,
      cleanupQueue,
      now,
    );

    expect(reconciliationQueue.add).toHaveBeenNthCalledWith(
      1,
      'reconcile-upload',
      { uploadId: 'upload-created' },
      expect.objectContaining({
        delay: 5000,
        jobId: 'reconcile-upload__bootstrap__grant-expiry__upload-created',
      }),
    );
    expect(reconciliationQueue.add).toHaveBeenNthCalledWith(
      2,
      'reconcile-upload',
      { uploadId: 'upload-processing' },
      expect.objectContaining({
        delay: uploadWorkerTestHelpers.IMMEDIATE_RECOVERY_DELAY_MS,
        jobId:
          'reconcile-upload__bootstrap__processing-bootstrap__upload-processing',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      1,
      'cleanup-stale-upload',
      { uploadId: 'upload-created' },
      expect.objectContaining({
        delay: 86105000,
        jobId:
          'cleanup-stale-upload__bootstrap__recovery-window__upload-created',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      2,
      'cleanup-stale-upload',
      { uploadId: 'upload-processing' },
      expect.objectContaining({
        delay: 86165000,
        jobId:
          'cleanup-stale-upload__bootstrap__recovery-window__upload-processing',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      3,
      'cleanup-stale-upload',
      { uploadId: 'upload-shadow-ready' },
      expect.objectContaining({
        delay:
          uploadWorkerTestHelpers.UNPUBLISHED_READY_RETENTION_MS -
          60 * 60 * 1_000 +
          5_000,
        jobId:
          'cleanup-stale-upload__bootstrap__shadow-retention__upload-shadow-ready',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      4,
      'cleanup-stale-upload',
      { uploadId: 'upload-failed' },
      expect.objectContaining({
        delay:
          uploadWorkerTestHelpers.FAILED_UPLOAD_RETENTION_MS -
          60 * 60 * 1_000 +
          5_000,
        jobId:
          'cleanup-stale-upload__bootstrap__failed-retention__upload-failed',
      }),
    );
  });

  it('drains recovery jobs across multiple stuck-upload batches', async () => {
    const batches = [
      [
        createUploadRecoveryRow({
          upload_id: '00000000-0000-4000-8000-000000000001',
          upload_updated_at: '2026-04-09T13:00:00.000Z',
        }),
        createUploadRecoveryRow({
          upload_id: '00000000-0000-4000-8000-000000000002',
          upload_updated_at: '2026-04-09T13:01:00.000Z',
        }),
      ],
      [
        createUploadRecoveryRow({
          upload_id: '00000000-0000-4000-8000-000000000003',
          upload_updated_at: '2026-04-09T13:02:00.000Z',
        }),
        createUploadRecoveryRow({
          upload_id: '00000000-0000-4000-8000-000000000004',
          upload_updated_at: '2026-04-09T13:03:00.000Z',
        }),
      ],
      [
        createUploadRecoveryRow({
          upload_id: '00000000-0000-4000-8000-000000000005',
          upload_updated_at: '2026-04-09T13:04:00.000Z',
        }),
      ],
    ];
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: batches[0] } as never)
      .mockResolvedValueOnce({ rows: batches[1] } as never)
      .mockResolvedValueOnce({ rows: batches[2] } as never);
    const pool = createPool(query);
    const reconciliationQueue = createQueueMock();
    const cleanupQueue = createQueueMock();

    await enqueueOutstandingUploadRecovery(
      pool,
      reconciliationQueue,
      cleanupQueue,
      {
        batchLimit: 2,
        maxBatches: 20,
        now: () => new Date('2026-04-09T13:10:00.000Z'),
      },
    );

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0]?.[1]).toEqual([2, null, null]);
    expect(query.mock.calls[1]?.[1]).toEqual([
      2,
      '2026-04-09T13:01:00.000Z',
      '00000000-0000-4000-8000-000000000002',
    ]);
    expect(query.mock.calls[2]?.[1]).toEqual([
      2,
      '2026-04-09T13:03:00.000Z',
      '00000000-0000-4000-8000-000000000004',
    ]);
    expect(reconciliationQueue.add).toHaveBeenCalledTimes(5);
    expect(cleanupQueue.add).toHaveBeenCalledTimes(5);
  });

  it('stops recovery scanning at the safety batch bound', async () => {
    let recoveryQueryCall = 0;
    const query = vi.fn(async () => ({
      rows: buildFullRecoveryBatch(++recoveryQueryCall),
    }));
    const pool = createPool(query);
    const reconciliationQueue = createQueueMock();
    const cleanupQueue = createQueueMock();

    await enqueueOutstandingUploadRecovery(
      pool,
      reconciliationQueue,
      cleanupQueue,
      {
        batchLimit: 2,
        maxBatches: 3,
        now: () => new Date('2026-04-09T13:10:00.000Z'),
      },
    );

    expect(query).toHaveBeenCalledTimes(3);
    expect(reconciliationQueue.add).toHaveBeenCalledTimes(6);
    expect(cleanupQueue.add).toHaveBeenCalledTimes(6);
  });

  it('rebuilds moderation enrichment jobs for ready shadow uploads with missing transcript coverage', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          run_status: null,
          transcript_status: null,
          upload_id: 'upload-never-moderated',
        },
        {
          run_status: 'completed',
          transcript_status: 'pending',
          upload_id: 'upload-pending-transcript',
        },
        {
          run_status: 'running',
          transcript_status: null,
          upload_id: 'upload-stale-running',
        },
      ],
    } as never);
    const pool = createPool(query);
    const moderationQueue = createQueueMock();

    await enqueueOutstandingModerationEnrichment(pool, moderationQueue);

    expect(moderationQueue.add).toHaveBeenNthCalledWith(
      1,
      'enrich-upload-moderation',
      {
        reason: 'bootstrap',
        uploadId: 'upload-never-moderated',
      },
      expect.objectContaining({
        jobId:
          'enrich-upload-moderation__bootstrap__initial__upload-never-moderated',
      }),
    );
    expect(moderationQueue.add).toHaveBeenNthCalledWith(
      2,
      'enrich-upload-moderation',
      {
        reason: 'bootstrap',
        uploadId: 'upload-pending-transcript',
      },
      expect.objectContaining({
        jobId:
          'enrich-upload-moderation__bootstrap__transcript-rerun__upload-pending-transcript',
      }),
    );
    expect(moderationQueue.add).toHaveBeenNthCalledWith(
      3,
      'enrich-upload-moderation',
      {
        reason: 'bootstrap',
        uploadId: 'upload-stale-running',
      },
      expect.objectContaining({
        jobId:
          'enrich-upload-moderation__bootstrap__stale-running__upload-stale-running',
      }),
    );
    expect(query).toHaveBeenCalledWith(expect.any(String), [600_000]);
  });
});

describe('worker lifecycle', () => {
  it('boots only active worker queues without feed-refill', async () => {
    const env = loadWorkerEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      REDIS_URL: 'redis://localhost:6379',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      WORKER_RETENTION_CLEANUP_INTERVAL_MS: '60000',
    });

    const workers = createQueueWorkers(env);
    await Promise.resolve();
    await Promise.resolve();

    expect(QueueMock).toHaveBeenCalledTimes(3);
    expect(queueInstances.map((queue) => queue.name)).toEqual([
      queueNames.uploadReconciliation,
      queueNames.moderationEnrichment,
      queueNames.staleUploadCleanup,
    ]);
    expect(WorkerMock).toHaveBeenCalledTimes(3);
    expect(workerInstances.map((worker) => worker.name)).toEqual([
      queueNames.moderationEnrichment,
      queueNames.uploadReconciliation,
      queueNames.staleUploadCleanup,
    ]);
    expect(queueInstances.map((queue) => queue.name)).not.toContain(
      'feed-refill',
    );
    expect(workerInstances.map((worker) => worker.name)).not.toContain(
      'feed-refill',
    );
    expect('feedRefill' in workers).toBe(false);

    await closeQueueWorkers(workers);
  });

  it('closes workers, queues, pool, and redis during graceful shutdown', async () => {
    const managedWorkers = createManagedWorkers();

    await closeQueueWorkers(managedWorkers);

    expect(managedWorkers.moderationEnrichment.close).toHaveBeenCalledTimes(1);
    expect(managedWorkers.moderationQueue.close).toHaveBeenCalledTimes(1);
    expect(managedWorkers.uploadReconciliation.close).toHaveBeenCalledTimes(1);
    expect(managedWorkers.staleUploadCleanup.close).toHaveBeenCalledTimes(1);
    expect(managedWorkers.reconciliationQueue.close).toHaveBeenCalledTimes(1);
    expect(managedWorkers.staleUploadCleanupQueue.close).toHaveBeenCalledTimes(
      1,
    );
    expect(managedWorkers.pool.end).toHaveBeenCalledTimes(1);
    expect(managedWorkers.connection.quit).toHaveBeenCalledTimes(1);
    expect(managedWorkers.connection.disconnect).not.toHaveBeenCalled();
  });

  it('falls back to redis disconnect when quit fails during shutdown', async () => {
    const managedWorkers = createManagedWorkers({
      connection: {
        quit: vi.fn().mockRejectedValue(new Error('quit failed')),
      },
    });

    await closeQueueWorkers(managedWorkers);

    expect(managedWorkers.connection.quit).toHaveBeenCalledTimes(1);
    expect(managedWorkers.connection.disconnect).toHaveBeenCalledTimes(1);
  });

  it('registers signal hooks and exits cleanly after shutdown', async () => {
    const managedWorkers = createManagedWorkers();
    const hooks = createHookRegistrar();
    const exit = vi.fn();
    const logInfo = vi.fn();
    const logError = vi.fn();
    const shutdown = registerWorkerShutdownHooks(managedWorkers, {
      exit,
      hooks,
      logError,
      logInfo,
    });

    expect(hooks.once).toHaveBeenCalledTimes(2);
    expect(hooks.once).toHaveBeenNthCalledWith(
      1,
      'SIGINT',
      expect.any(Function),
    );
    expect(hooks.once).toHaveBeenNthCalledWith(
      2,
      'SIGTERM',
      expect.any(Function),
    );

    await shutdown('SIGTERM');

    expect(logInfo).toHaveBeenCalledWith(
      'Received SIGTERM, shutting down queue worker.',
    );
    expect(logError).not.toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(0);
  });
});

describe('moderation enrichment processor', () => {
  it('rejects when moderation enrichment exceeds the job watchdog timeout', async () => {
    const env = loadWorkerEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      REDIS_URL: 'redis://localhost:6379',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
      WORKER_MODERATION_JOB_TIMEOUT_MS: '5',
    });
    const runner = vi.fn<typeof runModerationEnrichment>(
      () =>
        new Promise<Awaited<ReturnType<typeof runModerationEnrichment>>>(
          () => undefined,
        ),
    );

    await expect(
      processModerationEnrichmentJob(
        env,
        {} as Pool,
        {
          reason: 'asset_ready',
          uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
        },
        {
          runner,
        },
      ),
    ).rejects.toThrow('Moderation enrichment job timed out after 5ms.');
    expect(runner).toHaveBeenCalledTimes(1);
  });
});

function createPool(query: unknown) {
  const client = {
    query: query as PoolClient['query'],
    release: vi.fn(),
  } as unknown as PoolClient;

  return {
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as Pool;
}

function createQueueMock() {
  return {
    add: vi.fn().mockResolvedValue(undefined),
  } as unknown as Queue;
}

function buildFullRecoveryBatch(callNumber: number) {
  const firstId = (callNumber - 1) * 2 + 1;

  return [
    createUploadRecoveryRow({
      upload_id: `00000000-0000-4000-8000-${String(firstId).padStart(12, '0')}`,
      upload_updated_at: `2026-04-09T13:0${callNumber}:00.000Z`,
    }),
    createUploadRecoveryRow({
      upload_id: `00000000-0000-4000-8000-${String(firstId + 1).padStart(12, '0')}`,
      upload_updated_at: `2026-04-09T13:0${callNumber}:30.000Z`,
    }),
  ];
}

function createUploadRecoveryRow(
  overrides: Partial<{
    asset_status:
      | 'created'
      | 'uploading'
      | 'processing'
      | 'ready'
      | 'failed'
      | 'hidden'
      | 'deleted';
    client_completed_at: string | null;
    expires_at: string | null;
    ready_at: string | null;
    upload_id: string;
    upload_status:
      | 'created'
      | 'uploading'
      | 'client_complete'
      | 'processing'
      | 'ready'
      | 'failed'
      | 'expired';
    upload_updated_at: string;
    visibility_state:
      | 'shadow'
      | 'eligible'
      | 'hidden'
      | 'banned'
      | 'deleted'
      | null;
    visibility_updated_at: string | null;
  }> = {},
) {
  return {
    asset_status: 'created' as const,
    client_completed_at: null,
    expires_at: '2026-04-09T13:30:00.000Z',
    ready_at: null,
    upload_id: '00000000-0000-4000-8000-000000000000',
    upload_status: 'created' as const,
    upload_updated_at: '2026-04-09T13:00:00.000Z',
    visibility_state: 'shadow' as const,
    visibility_updated_at: '2026-04-09T13:00:00.000Z',
    ...overrides,
  };
}

function createManagedWorkers(
  overrides: {
    connection?: Partial<{
      disconnect: ReturnType<typeof vi.fn>;
      quit: ReturnType<typeof vi.fn>;
    }>;
  } = {},
) {
  const recoveryScanTimer = setInterval(() => undefined, 60_000);
  recoveryScanTimer.unref?.();
  const retentionCleanupTimer = setInterval(() => undefined, 60_000);
  retentionCleanupTimer.unref?.();
  const createClosable = () => ({
    close: vi.fn().mockResolvedValue(undefined),
  });
  const connection = {
    disconnect: vi.fn(),
    quit: vi.fn().mockResolvedValue('OK'),
    ...overrides.connection,
  };

  return {
    connection,
    moderationEnrichment: createClosable(),
    pool: {
      end: vi.fn().mockResolvedValue(undefined),
    },
    moderationQueue: createClosable(),
    reconciliationQueue: createClosable(),
    retentionCleanupTimer,
    recoveryScanTimer,
    staleUploadCleanup: createClosable(),
    staleUploadCleanupQueue: createClosable(),
    uploadReconciliation: createClosable(),
  } as unknown as Parameters<typeof closeQueueWorkers>[0];
}

function createHookRegistrar() {
  return {
    once: vi.fn(),
  };
}
