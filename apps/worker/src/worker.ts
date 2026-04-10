import { Queue, Worker } from 'bullmq';
import { Pool } from 'pg';

import {
  createRedisConnection,
  loadWorkerEnv,
  queueNames,
  uploadLifecycleJobNames,
  type UploadReconciliationJobData,
  type StaleUploadCleanupJobData,
  type WorkerEnv,
} from '@circle/config';

import {
  cleanupStaleUploadLifecycle,
  reconcileUploadLifecycle,
  uploadLifecyclePolicy,
} from './upload-jobs.js';

const IMMEDIATE_RECOVERY_DELAY_MS = 10_000;
const RECOVERY_SCAN_INTERVAL_MS = 5 * 60 * 1_000;

type UploadRecoveryRow = {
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
};

type QueueWorkers = {
  connection: unknown;
  pool: Pool;
  feedRefill: Worker;
  moderationEnrichment: Worker;
  reconciliationQueue: Queue;
  staleUploadCleanupQueue: Queue;
  uploadReconciliation: Worker;
  staleUploadCleanup: Worker;
};

export function createQueueWorkers(env: WorkerEnv): QueueWorkers {
  const connection = createRedisConnection(env.REDIS_URL);
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    idleTimeoutMillis: 30_000,
    max: 10,
  });
  const noOpProcessor = async (jobName: string, jobId: string | undefined) => ({
    jobId,
    jobName,
    status: 'scaffolded',
  });
  const reconciliationQueue = new Queue(queueNames.uploadReconciliation, {
    connection,
  });
  const staleUploadCleanupQueue = new Queue(queueNames.staleUploadCleanup, {
    connection,
  });
  const runRecoveryBootstrap = () =>
    enqueueOutstandingUploadRecovery(
      pool,
      reconciliationQueue,
      staleUploadCleanupQueue,
    );
  void runRecoveryBootstrap();
  const recoveryScanTimer = setInterval(
    () => void runRecoveryBootstrap(),
    RECOVERY_SCAN_INTERVAL_MS,
  );
  recoveryScanTimer.unref?.();

  return {
    connection,
    pool,
    feedRefill: new Worker(
      queueNames.feedRefill,
      async (job) => noOpProcessor(job.name, job.id),
      { connection },
    ),
    moderationEnrichment: new Worker(
      queueNames.moderationEnrichment,
      async (job) => noOpProcessor(job.name, job.id),
      { connection },
    ),
    reconciliationQueue,
    staleUploadCleanupQueue,
    uploadReconciliation: new Worker(
      queueNames.uploadReconciliation,
      async (job) =>
        reconcileUploadLifecycle(
          env,
          pool,
          job.data as UploadReconciliationJobData,
          {
            scheduleReconciliation: async (data, delayMs) => {
              await reconciliationQueue.add(
                uploadLifecycleJobNames.reconcile,
                data,
                buildRecoveryJobOptions(delayMs, 5),
              );
            },
          },
        ),
      { connection },
    ),
    staleUploadCleanup: new Worker(
      queueNames.staleUploadCleanup,
      async (job) =>
        cleanupStaleUploadLifecycle(
          env,
          pool,
          job.data as StaleUploadCleanupJobData,
          {
            scheduleCleanup: async (data, delayMs) => {
              await staleUploadCleanupQueue.add(
                uploadLifecycleJobNames.cleanup,
                data,
                buildRecoveryJobOptions(delayMs, 3),
              );
            },
          },
        ),
      { connection },
    ),
  };
}

export async function enqueueOutstandingUploadRecovery(
  pool: Pool,
  reconciliationQueue: Queue,
  staleUploadCleanupQueue: Queue,
  now: () => Date = () => new Date(),
) {
  const client = await pool.connect();

  try {
    const result = await client.query<UploadRecoveryRow>(
      `
        select
          ui.id as upload_id,
          ui.status as upload_status,
          ui.client_completed_at,
          ui.expires_at,
          ui.updated_at as upload_updated_at,
          va.status as asset_status,
          va.ready_at,
          vv.state as visibility_state,
          vv.updated_at as visibility_updated_at
        from upload_intent ui
        inner join video_asset va on va.upload_intent_id = ui.id
        left join video_visibility vv on vv.video_asset_id = va.id
        where va.status <> 'deleted'
          and (
            ui.status in ('created', 'uploading', 'client_complete', 'processing')
            or ui.status in ('failed', 'expired')
            or (
              ui.status = 'ready'
              and coalesce(vv.state, 'shadow') <> 'eligible'
            )
          )
      `,
    );

    for (const row of result.rows) {
      if (requiresReconciliation(row)) {
        await reconciliationQueue.add(
          uploadLifecycleJobNames.reconcile,
          { uploadId: row.upload_id },
          buildRecoveryJobOptions(
            getRecoveryReconciliationDelayMs(row, now),
            5,
            buildBootstrapJobId(
              uploadLifecycleJobNames.reconcile,
              row.upload_id,
              row.upload_status === 'created' ||
                row.upload_status === 'uploading'
                ? 'grant-expiry'
                : 'processing-bootstrap',
            ),
          ),
        );
      }

      const cleanupDelayMs = getRecoveryCleanupDelayMs(row, now);

      if (cleanupDelayMs !== null) {
        await staleUploadCleanupQueue.add(
          uploadLifecycleJobNames.cleanup,
          { uploadId: row.upload_id },
          buildRecoveryJobOptions(
            cleanupDelayMs,
            3,
            buildBootstrapJobId(
              uploadLifecycleJobNames.cleanup,
              row.upload_id,
              getBootstrapCleanupLane(row),
            ),
          ),
        );
      }
    }
  } catch (error) {
    console.warn(
      'Could not rebuild upload recovery jobs from Postgres.',
      error,
    );
  } finally {
    client.release();
  }
}

function buildRecoveryJobOptions(
  delayMs: number,
  attempts: number,
  jobId?: string,
) {
  return {
    attempts,
    backoff: {
      type: 'exponential' as const,
      delay: 5_000,
    },
    delay: delayMs,
    jobId,
    removeOnComplete: true,
    removeOnFail: true,
  };
}

function buildBootstrapJobId(name: string, uploadId: string, lane: string) {
  return [name, 'bootstrap', lane, uploadId].join('__');
}

function getRecoveryReconciliationDelayMs(
  row: UploadRecoveryRow,
  now: () => Date,
) {
  if (
    row.upload_status === 'processing' ||
    row.upload_status === 'client_complete'
  ) {
    return IMMEDIATE_RECOVERY_DELAY_MS;
  }

  const expiresAt = parseTimestamp(row.expires_at);

  if (expiresAt === null) {
    return IMMEDIATE_RECOVERY_DELAY_MS;
  }

  return Math.max(expiresAt - now().getTime(), 0) + 5_000;
}

function requiresReconciliation(row: UploadRecoveryRow) {
  return (
    row.upload_status === 'created' ||
    row.upload_status === 'uploading' ||
    row.upload_status === 'client_complete' ||
    row.upload_status === 'processing'
  );
}

function getBootstrapCleanupLane(row: UploadRecoveryRow) {
  if (requiresReconciliation(row)) {
    return 'recovery-window';
  }

  if (row.upload_status === 'failed' || row.upload_status === 'expired') {
    return 'failed-retention';
  }

  const visibilityState = row.visibility_state ?? 'shadow';
  return visibilityState === 'hidden' || visibilityState === 'banned'
    ? 'moderated-retention'
    : 'shadow-retention';
}

function getRecoveryCleanupDelayMs(row: UploadRecoveryRow, now: () => Date) {
  if (row.asset_status === 'deleted' || row.visibility_state === 'deleted') {
    return null;
  }

  if (requiresReconciliation(row)) {
    const expiresAt = parseTimestamp(row.expires_at);
    const clientCompletedAt = parseTimestamp(row.client_completed_at);
    const baseline =
      row.upload_status === 'created' || row.upload_status === 'uploading'
        ? expiresAt
        : (clientCompletedAt ?? expiresAt);

    if (baseline === null) {
      return IMMEDIATE_RECOVERY_DELAY_MS;
    }

    return (
      Math.max(
        baseline +
          uploadLifecyclePolicy.STALE_UPLOAD_RECOVERY_WINDOW_MS -
          now().getTime(),
        0,
      ) + 5_000
    );
  }

  if (row.upload_status === 'failed' || row.upload_status === 'expired') {
    const baseline = parseTimestamp(row.upload_updated_at);

    if (baseline === null) {
      return IMMEDIATE_RECOVERY_DELAY_MS;
    }

    return (
      Math.max(
        baseline +
          uploadLifecyclePolicy.FAILED_UPLOAD_RETENTION_MS -
          now().getTime(),
        0,
      ) + 5_000
    );
  }

  if (row.upload_status !== 'ready') {
    return null;
  }

  const visibilityState = row.visibility_state ?? 'shadow';

  if (visibilityState === 'eligible') {
    return null;
  }

  const moderatedAway =
    visibilityState === 'hidden' || visibilityState === 'banned';
  const baseline = parseTimestamp(
    moderatedAway
      ? (row.visibility_updated_at ?? row.upload_updated_at)
      : (row.ready_at ?? row.upload_updated_at),
  );

  if (baseline === null) {
    return IMMEDIATE_RECOVERY_DELAY_MS;
  }

  const retentionWindowMs = moderatedAway
    ? uploadLifecyclePolicy.MODERATED_UPLOAD_RETENTION_MS
    : uploadLifecyclePolicy.UNPUBLISHED_READY_RETENTION_MS;

  return Math.max(baseline + retentionWindowMs - now().getTime(), 0) + 5_000;
}

function parseTimestamp(value: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export const uploadWorkerTestHelpers = {
  FAILED_UPLOAD_RETENTION_MS: uploadLifecyclePolicy.FAILED_UPLOAD_RETENTION_MS,
  IMMEDIATE_RECOVERY_DELAY_MS,
  UNPUBLISHED_READY_RETENTION_MS:
    uploadLifecyclePolicy.UNPUBLISHED_READY_RETENTION_MS,
};

const isEntrypoint = process.argv[1]?.endsWith('worker.ts');

if (isEntrypoint) {
  const env = loadWorkerEnv();
  createQueueWorkers(env);
  console.info('Queue worker started.');
}
