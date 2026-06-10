import { Queue, Worker } from 'bullmq';
import { Pool } from 'pg';

import {
  createRedisConnection,
  loadWorkerEnv,
  moderationJobNames,
  queueNames,
  resolveRedisQueueUrl,
  uploadLifecycleJobNames,
  type ModerationEnrichmentJobData,
  type UploadReconciliationJobData,
  type StaleUploadCleanupJobData,
  type WorkerEnv,
} from '@circle/config';

import {
  cleanupStaleUploadLifecycle,
  hardDeleteSoftDeletedUploadLifecycle,
  reconcileUploadLifecycle,
  uploadLifecyclePolicy,
} from './upload-jobs.js';
import {
  type ModerationTranscriptionSpendCounter,
  runModerationEnrichment,
} from './moderation-jobs.js';

const IMMEDIATE_RECOVERY_DELAY_MS = 10_000;
const RECOVERY_SCAN_INTERVAL_MS = 5 * 60 * 1_000;
const MAX_RECOVERY_SCAN_BATCHES = 20;
const FEED_POOL_KEY = 'feed_pool:default';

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
  connection: ReturnType<typeof createRedisConnection>;
  pool: Pool;
  moderationEnrichment: Worker;
  moderationQueue: Queue;
  reconciliationQueue: Queue;
  retentionCleanupTimer: NodeJS.Timeout;
  recoveryScanTimer: NodeJS.Timeout;
  staleUploadCleanupQueue: Queue;
  uploadReconciliation: Worker;
  staleUploadCleanup: Worker;
};

export function createQueueWorkers(env: WorkerEnv): QueueWorkers {
  const connection = createRedisConnection(resolveRedisQueueUrl(env), {
    label: 'worker',
    onError: (error) => {
      console.error('Queue worker Redis connection error.', error);
    },
  });
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    idleTimeoutMillis: env.DATABASE_POOL_IDLE_TIMEOUT_MS,
    max: env.DATABASE_POOL_MAX,
  });
  const noOpProcessor = async (jobName: string, jobId: string | undefined) => ({
    jobId,
    jobName,
    status: 'scaffolded',
  });
  const reconciliationQueue = new Queue(queueNames.uploadReconciliation, {
    connection,
  });
  const moderationQueue = new Queue(queueNames.moderationEnrichment, {
    connection,
  });
  const staleUploadCleanupQueue = new Queue(queueNames.staleUploadCleanup, {
    connection,
  });
  const runRecoveryBootstrap = () =>
    Promise.all([
      enqueueOutstandingUploadRecovery(
        pool,
        reconciliationQueue,
        staleUploadCleanupQueue,
        {
          batchLimit: env.WORKER_RECOVERY_SCAN_LIMIT,
          maxBatches: MAX_RECOVERY_SCAN_BATCHES,
        },
      ),
      enqueueOutstandingModerationEnrichment(pool, moderationQueue, {
        staleRunTimeoutMs: env.WORKER_MODERATION_JOB_TIMEOUT_MS,
      }),
    ]).catch((error) =>
      console.warn('Could not rebuild worker bootstrap queues.', error),
    );
  void runRecoveryBootstrap();
  const recoveryScanTimer = setInterval(
    () => void runRecoveryBootstrap(),
    RECOVERY_SCAN_INTERVAL_MS,
  );
  recoveryScanTimer.unref?.();
  const runRetentionCleanup = () =>
    hardDeleteSoftDeletedUploadLifecycle(env, pool).catch((error) =>
      console.warn('Could not hard-delete soft-deleted upload rows.', error),
    );
  void runRetentionCleanup();
  const retentionCleanupTimer = setInterval(
    () => void runRetentionCleanup(),
    env.WORKER_RETENTION_CLEANUP_INTERVAL_MS,
  );
  retentionCleanupTimer.unref?.();

  return {
    connection,
    pool,
    moderationEnrichment: new Worker(
      queueNames.moderationEnrichment,
      async (job) => {
        if (job.name !== moderationJobNames.enrich) {
          return noOpProcessor(job.name, job.id);
        }

        return processModerationEnrichmentJob(
          env,
          pool,
          job.data as ModerationEnrichmentJobData,
          {
            invalidateFeedInventory: async () => {
              await connection.del(FEED_POOL_KEY);
            },
            transcriptionSpendCounter: connection,
          },
        );
      },
      { connection },
    ),
    moderationQueue,
    reconciliationQueue,
    retentionCleanupTimer,
    recoveryScanTimer,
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

export async function closeQueueWorkers(workers: QueueWorkers) {
  clearInterval(workers.recoveryScanTimer);
  clearInterval(workers.retentionCleanupTimer);

  const closeResults = await Promise.allSettled([
    workers.moderationEnrichment.close(),
    workers.moderationQueue.close(),
    workers.uploadReconciliation.close(),
    workers.staleUploadCleanup.close(),
    workers.reconciliationQueue.close(),
    workers.staleUploadCleanupQueue.close(),
  ]);
  const poolResult = await Promise.allSettled([workers.pool.end()]);
  const redisResult = await Promise.allSettled([
    closeRedisConnection(workers.connection),
  ]);
  const failures = [...closeResults, ...poolResult, ...redisResult].filter(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );

  if (failures.length > 0) {
    throw new AggregateError(
      failures.map((failure) => failure.reason),
      'Queue worker shutdown failed.',
    );
  }
}

type WorkerSignal = 'SIGINT' | 'SIGTERM';

type ShutdownHookRegistrar = {
  once: (
    event: WorkerSignal,
    listener: () => void,
  ) => ShutdownHookRegistrar | NodeJS.Process;
};

type ShutdownHookOptions = {
  exit?: (code: number) => never | void;
  hooks?: ShutdownHookRegistrar;
  logError?: (message?: unknown, ...optionalParams: unknown[]) => void;
  logInfo?: (message?: unknown, ...optionalParams: unknown[]) => void;
};

export function registerWorkerShutdownHooks(
  workers: QueueWorkers,
  options: ShutdownHookOptions = {},
) {
  const hooks = options.hooks ?? process;
  const exit = options.exit ?? process.exit.bind(process);
  const logError = options.logError ?? console.error;
  const logInfo = options.logInfo ?? console.info;
  let shuttingDown = false;

  const shutdown = async (signal: WorkerSignal) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    logInfo(`Received ${signal}, shutting down queue worker.`);

    try {
      await closeQueueWorkers(workers);
      logInfo('Queue worker stopped.');
      exit(0);
    } catch (error) {
      logError('Queue worker shutdown failed.', error);
      exit(1);
    }
  };

  hooks.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  hooks.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  return shutdown;
}

type ModerationEnrichmentRunner = typeof runModerationEnrichment;

type ProcessModerationEnrichmentOptions = {
  invalidateFeedInventory?: () => Promise<void>;
  runner?: ModerationEnrichmentRunner;
  transcriptionSpendCounter?: ModerationTranscriptionSpendCounter;
};

export async function processModerationEnrichmentJob(
  env: WorkerEnv,
  pool: Pool,
  data: ModerationEnrichmentJobData,
  options: ProcessModerationEnrichmentOptions = {},
) {
  const runner = options.runner ?? runModerationEnrichment;

  return withModerationJobWatchdog(
    () =>
      runner(env, pool, data, {
        invalidateFeedInventory: options.invalidateFeedInventory,
        transcriptionSpendCounter: options.transcriptionSpendCounter,
      }),
    env.WORKER_MODERATION_JOB_TIMEOUT_MS,
  );
}

export async function withModerationJobWatchdog<T>(
  run: () => Promise<T>,
  timeoutMs: number,
) {
  const normalizedTimeoutMs = normalizeJobTimeoutMs(timeoutMs);
  let timer: NodeJS.Timeout | null = null;

  try {
    return await Promise.race([
      run(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `Moderation enrichment job timed out after ${normalizedTimeoutMs}ms.`,
            ),
          );
        }, normalizedTimeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function enqueueOutstandingUploadRecovery(
  pool: Pool,
  reconciliationQueue: Queue,
  staleUploadCleanupQueue: Queue,
  nowOrOptions:
    | (() => Date)
    | {
        batchLimit?: number;
        maxBatches?: number;
        now?: () => Date;
      } = {},
) {
  const options =
    typeof nowOrOptions === 'function' ? { now: nowOrOptions } : nowOrOptions;
  const now = options.now ?? (() => new Date());
  const batchLimit = normalizePositiveInteger(options.batchLimit, 250);
  const maxBatches = normalizePositiveInteger(
    options.maxBatches,
    MAX_RECOVERY_SCAN_BATCHES,
  );
  const client = await pool.connect();
  let cursorUpdatedAt: string | null = null;
  let cursorUploadId: string | null = null;
  let batchesScanned = 0;

  try {
    while (batchesScanned < maxBatches) {
      const result: { rows: UploadRecoveryRow[] } =
        await client.query<UploadRecoveryRow>(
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
            and (
              $2::timestamptz is null
              or (ui.updated_at, ui.id) > ($2::timestamptz, $3::uuid)
            )
          order by ui.updated_at asc, ui.id asc
          limit $1
        `,
          [batchLimit, cursorUpdatedAt, cursorUploadId],
        );
      batchesScanned += 1;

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

      if (result.rows.length < batchLimit) {
        break;
      }

      const lastRow: UploadRecoveryRow | undefined =
        result.rows[result.rows.length - 1];

      if (!lastRow) {
        break;
      }

      cursorUpdatedAt = lastRow.upload_updated_at;
      cursorUploadId = lastRow.upload_id;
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

export async function enqueueOutstandingModerationEnrichment(
  pool: Pool,
  moderationQueue: Queue,
  options: {
    staleRunTimeoutMs?: number;
  } = {},
) {
  const client = await pool.connect();
  const staleRunThresholdMs =
    normalizeJobTimeoutMs(options.staleRunTimeoutMs ?? 300_000) * 2;

  try {
    const result = await client.query<{
      transcript_status: string | null;
      upload_id: string;
      run_status: string | null;
    }>(
      `
        select
          ui.id as upload_id,
          mr.status as run_status,
          mr.transcript_summary_json ->> 'status' as transcript_status
        from upload_intent ui
        inner join video_asset va on va.upload_intent_id = ui.id
        left join video_visibility vv on vv.video_asset_id = va.id
        left join lateral (
          select
            status,
            started_at,
            updated_at,
            transcript_summary_json
          from moderation_run
          where upload_intent_id = ui.id
          order by created_at desc
          limit 1
        ) mr on true
        where ui.status = 'ready'
          and va.status = 'ready'
          and va.mux_playback_id is not null
          and coalesce(vv.state, 'shadow') = 'shadow'
          and (
            mr.status is null
            or mr.status = 'failed'
            or (
              mr.status = 'running'
              and coalesce(mr.started_at, mr.updated_at) <
                now() - ($1::double precision * interval '1 millisecond')
            )
            or (
              mr.status = 'completed'
              and coalesce(mr.transcript_summary_json ->> 'status', 'skipped') in ('pending', 'failed')
            )
          )
      `,
      [staleRunThresholdMs],
    );

    for (const row of result.rows) {
      await moderationQueue.add(
        moderationJobNames.enrich,
        {
          reason: 'bootstrap',
          uploadId: row.upload_id,
        },
        buildRecoveryJobOptions(
          0,
          5,
          buildBootstrapJobId(
            moderationJobNames.enrich,
            row.upload_id,
            getModerationBootstrapLane(row.run_status),
          ),
        ),
      );
    }
  } catch (error) {
    console.warn('Could not rebuild moderation enrichment jobs.', error);
  } finally {
    client.release();
  }
}

function getModerationBootstrapLane(runStatus: string | null) {
  if (runStatus === null) {
    return 'initial';
  }

  if (runStatus === 'running') {
    return 'stale-running';
  }

  return 'transcript-rerun';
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

function normalizeJobTimeoutMs(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 300_000;
  }

  return Math.max(1, Math.round(value));
}

function normalizePositiveInteger(value: number | undefined, fallback: number) {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }

  return Math.max(1, Math.floor(value));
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
  const workers = createQueueWorkers(env);
  registerWorkerShutdownHooks(workers);
  console.info('Queue worker started.');
}

async function closeRedisConnection(
  connection: ReturnType<typeof createRedisConnection>,
) {
  try {
    await connection.quit();
  } catch {
    connection.disconnect();
  }
}
