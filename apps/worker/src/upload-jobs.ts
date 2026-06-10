import type {
  UploadReconciliationJobData,
  StaleUploadCleanupJobData,
  WorkerEnv,
} from '@circle/config';
import type { Pool } from 'pg';
import {
  type PgClient,
  selectUploadLifecycleRow,
  withTransaction,
  type UploadLifecycleRow,
} from '@circle/shared/upload-persistence';

const RECONCILIATION_RETRY_DELAY_MS = 30_000;
const FAILED_UPLOAD_RETENTION_MS = 24 * 60 * 60 * 1_000;
const MODERATED_UPLOAD_RETENTION_MS = 24 * 60 * 60 * 1_000;
const STALE_UPLOAD_RECOVERY_WINDOW_MS = 24 * 60 * 60 * 1_000;
const STUB_PROCESSING_DELAY_MS = 2_000;
const UNPUBLISHED_READY_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;
const STUB_PLAYBACK_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const STUB_POSTER_URL =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';

type PersistedUploadRow = UploadLifecycleRow;

type MuxDirectUploadStatus =
  | 'waiting'
  | 'asset_created'
  | 'cancelled'
  | 'errored'
  | 'timed_out'
  | string;

type MuxDirectUpload = {
  asset_id?: string;
  id?: string;
  status?: MuxDirectUploadStatus;
};

type MuxPlaybackId = {
  id?: string;
  policy?: string;
};

type MuxAsset = {
  duration?: number;
  id?: string;
  playback_ids?: MuxPlaybackId[];
  status?: string;
};

type ProcessorOptions = {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  scheduleCleanup?: (
    data: StaleUploadCleanupJobData,
    delayMs: number,
  ) => Promise<void>;
  scheduleReconciliation?: (
    data: UploadReconciliationJobData,
    delayMs: number,
  ) => Promise<void>;
};

type HardDeleteSoftDeletedUploadResult = {
  uploadIntentsDeleted: number;
  videoAssetsDeleted: number;
  videoVisibilitiesDeleted: number;
};

type ReconciliationResult = {
  followUpDelayMs?: number;
  outcome:
    | 'deleted'
    | 'expired'
    | 'failed'
    | 'missing'
    | 'processing'
    | 'ready'
    | 'terminal'
    | 'waiting';
  uploadId: string;
};

type RetentionCleanupPlan =
  | {
      kind: 'delete';
      failureCode: string;
      failureMessage: string;
      hiddenReason: string;
      muxAssetId: string | null;
    }
  | {
      kind: 'none';
      outcome: Exclude<
        ReconciliationResult['outcome'],
        'processing' | 'waiting'
      >;
    }
  | {
      delayMs: number;
      kind: 'reschedule';
    };

export async function reconcileUploadLifecycle(
  env: Pick<WorkerEnv, 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET'>,
  pool: Pool,
  data: UploadReconciliationJobData,
  options: ProcessorOptions = {},
) {
  const now = options.now ?? (() => new Date());
  const fetchImpl = options.fetchImpl ?? fetch;
  const initialState = await withTransaction(pool, async (client) => {
    const row = await selectUploadRow(client, data.uploadId);

    if (!row) {
      return {
        phase: 'complete' as const,
        result: {
          outcome: 'missing' as const,
          uploadId: data.uploadId,
        },
      };
    }

    const outcome = await resolveImmediateUploadOutcome(client, row, now);

    if (outcome) {
      return {
        phase: 'complete' as const,
        result: outcome,
      };
    }

    return {
      muxUploadId: row.mux_upload_id,
      phase: 'network' as const,
      status: row.upload_status,
      uploadId: data.uploadId,
    };
  });

  if (initialState.phase === 'complete') {
    return initialState.result;
  }

  if (!env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET || !initialState.muxUploadId) {
    return {
      outcome:
        initialState.status === 'processing' ||
        initialState.status === 'client_complete'
          ? ('processing' as const)
          : ('waiting' as const),
      uploadId: data.uploadId,
    };
  }

  const directUpload = await fetchMuxDirectUpload(
    env,
    initialState.muxUploadId,
    fetchImpl,
  );
  const muxAssetId = directUpload?.asset_id ?? null;
  const asset =
    muxAssetId === null
      ? null
      : await fetchMuxAsset(env, muxAssetId, fetchImpl);

  const result: ReconciliationResult = await withTransaction(
    pool,
    async (client) => {
      const row = await selectUploadRow(client, data.uploadId);

      if (!row) {
        return {
          outcome: 'missing' as const,
          uploadId: data.uploadId,
        };
      }

      const immediateOutcome = await resolveImmediateUploadOutcome(
        client,
        row,
        now,
      );

      if (immediateOutcome) {
        return immediateOutcome;
      }

      if (!row.mux_upload_id) {
        return {
          outcome:
            row.upload_status === 'processing' ||
            row.upload_status === 'client_complete'
              ? ('processing' as const)
              : ('waiting' as const),
          uploadId: data.uploadId,
        };
      }

      if (
        directUpload?.status &&
        ['cancelled', 'errored', 'timed_out'].includes(directUpload.status)
      ) {
        await markUploadFailed(
          client,
          row.upload_id,
          directUpload.status === 'timed_out'
            ? 'mux_upload_timed_out'
            : `mux_upload_${directUpload.status}`,
          getMuxUploadFailureMessage(directUpload.status),
          now,
        );

        return {
          outcome: 'failed' as const,
          uploadId: data.uploadId,
        };
      }

      const resolvedMuxAssetId = muxAssetId ?? row.mux_asset_id;

      if (!resolvedMuxAssetId) {
        return {
          followUpDelayMs: isInsideRecoveryWindow(row, now)
            ? RECONCILIATION_RETRY_DELAY_MS
            : undefined,
          outcome:
            row.upload_status === 'processing' ||
            row.upload_status === 'client_complete'
              ? ('processing' as const)
              : ('waiting' as const),
          uploadId: data.uploadId,
        };
      }

      await markUploadProcessing(
        client,
        row.upload_id,
        resolvedMuxAssetId,
        now,
      );

      if (asset?.status === 'ready') {
        await markUploadReady(
          client,
          row.upload_id,
          resolvedMuxAssetId,
          asset,
          now,
        );

        return {
          outcome: 'ready' as const,
          uploadId: data.uploadId,
        };
      }

      if (asset?.status === 'errored') {
        await markUploadFailed(
          client,
          row.upload_id,
          'mux_asset_errored',
          'Mux could not finish processing the uploaded asset.',
          now,
          resolvedMuxAssetId,
        );

        return {
          outcome: 'failed' as const,
          uploadId: data.uploadId,
        };
      }

      return {
        followUpDelayMs: isInsideRecoveryWindow(row, now)
          ? RECONCILIATION_RETRY_DELAY_MS
          : undefined,
        outcome: 'processing' as const,
        uploadId: data.uploadId,
      };
    },
  );

  if (result.followUpDelayMs && options.scheduleReconciliation) {
    await options.scheduleReconciliation(
      { uploadId: data.uploadId },
      result.followUpDelayMs,
    );
  }

  return stripFollowUpDelay(result);
}

export async function cleanupStaleUploadLifecycle(
  env: Pick<WorkerEnv, 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET'>,
  pool: Pool,
  data: StaleUploadCleanupJobData,
  options: ProcessorOptions = {},
) {
  const now = options.now ?? (() => new Date());
  const fetchImpl = options.fetchImpl ?? fetch;
  const reconciliation = await reconcileUploadLifecycle(env, pool, data, {
    fetchImpl,
    now,
  });

  if (reconciliation.outcome === 'missing') {
    return reconciliation;
  }

  const initialPlan = await withTransaction(pool, async (client) => {
    const row = await selectUploadRow(client, data.uploadId);

    if (!row) {
      return {
        phase: 'complete' as const,
        result: {
          outcome: 'missing' as const,
          uploadId: data.uploadId,
        },
      };
    }

    const plan = getRetentionCleanupPlan(row, now);

    if (plan.kind === 'none') {
      return {
        phase: 'complete' as const,
        result: {
          outcome: plan.outcome,
          uploadId: data.uploadId,
        },
      };
    }

    if (plan.kind === 'reschedule') {
      if (options.scheduleCleanup) {
        await options.scheduleCleanup(
          { uploadId: data.uploadId },
          plan.delayMs,
        );
      }

      return {
        phase: 'complete' as const,
        result: {
          outcome: 'waiting' as const,
          uploadId: data.uploadId,
        },
      };
    }

    return {
      phase: 'delete' as const,
      plan,
    };
  });

  if (initialPlan.phase === 'complete') {
    return initialPlan.result;
  }

  await deleteMuxAssetIfPresent(env, initialPlan.plan.muxAssetId, fetchImpl);

  return withTransaction(pool, async (client) => {
    const row = await selectUploadRow(client, data.uploadId);

    if (!row) {
      return {
        outcome: 'missing' as const,
        uploadId: data.uploadId,
      };
    }

    const plan = getRetentionCleanupPlan(row, now);

    if (plan.kind === 'none') {
      return {
        outcome: plan.outcome,
        uploadId: data.uploadId,
      };
    }

    if (plan.kind === 'reschedule') {
      if (options.scheduleCleanup) {
        await options.scheduleCleanup(
          { uploadId: data.uploadId },
          plan.delayMs,
        );
      }

      return {
        outcome: 'waiting' as const,
        uploadId: data.uploadId,
      };
    }

    await markUploadDeleted(client, row, plan, now);

    return {
      outcome: 'deleted' as const,
      uploadId: data.uploadId,
    };
  });
}

export async function hardDeleteSoftDeletedUploadLifecycle(
  env: Pick<
    WorkerEnv,
    'WORKER_HARD_DELETE_RETENTION_DAYS' | 'WORKER_RETENTION_CLEANUP_LIMIT'
  >,
  pool: Pool,
  options: Pick<ProcessorOptions, 'now'> = {},
): Promise<HardDeleteSoftDeletedUploadResult> {
  const now = options.now ?? (() => new Date());
  const cutoff = new Date(
    now().getTime() -
      normalizeRetentionDays(env.WORKER_HARD_DELETE_RETENTION_DAYS) *
        24 *
        60 *
        60 *
        1_000,
  ).toISOString();
  const limit = normalizeRetentionLimit(env.WORKER_RETENTION_CLEANUP_LIMIT);
  const client = await pool.connect();

  try {
    const result = await client.query<{
      upload_intents_deleted: number;
      video_assets_deleted: number;
      video_visibilities_deleted: number;
    }>(
      `
        with candidates as (
          select
            va.id as video_asset_id,
            va.upload_intent_id
          from video_asset va
          left join video_visibility vv on vv.video_asset_id = va.id
          where va.status = 'deleted'
            and (
              vv.video_asset_id is null
              or vv.state = 'deleted'
            )
            and greatest(
              va.updated_at,
              coalesce(vv.updated_at, va.updated_at)
            ) < $1::timestamptz
          order by va.updated_at asc, va.id asc
          limit $2
        ),
        deleted_visibility as (
          delete from video_visibility vv
          using candidates c
          where vv.video_asset_id = c.video_asset_id
          returning 1
        ),
        deleted_assets as (
          delete from video_asset va
          using candidates c
          where va.id = c.video_asset_id
          returning va.upload_intent_id
        ),
        deleted_uploads as (
          delete from upload_intent ui
          using candidates c
          where ui.id = c.upload_intent_id
          returning 1
        )
        select
          (select count(*) from deleted_uploads)::int as upload_intents_deleted,
          (select count(*) from deleted_assets)::int as video_assets_deleted,
          (select count(*) from deleted_visibility)::int as video_visibilities_deleted
      `,
      [cutoff, limit],
    );
    const row = result.rows[0];

    return {
      uploadIntentsDeleted: row?.upload_intents_deleted ?? 0,
      videoAssetsDeleted: row?.video_assets_deleted ?? 0,
      videoVisibilitiesDeleted: row?.video_visibilities_deleted ?? 0,
    };
  } finally {
    client.release();
  }
}

async function resolveImmediateUploadOutcome(
  client: PgClient,
  row: PersistedUploadRow,
  now: () => Date,
) {
  const expired = await expireWaitingUploadIfNeeded(client, row, now);

  if (expired) {
    return {
      outcome: 'expired' as const,
      uploadId: row.upload_id,
    };
  }

  const refreshedRow = await selectUploadRow(client, row.upload_id);

  if (!refreshedRow) {
    return {
      outcome: 'missing' as const,
      uploadId: row.upload_id,
    };
  }

  if (isTerminalUploadStatus(refreshedRow.upload_status)) {
    return {
      outcome:
        refreshedRow.upload_status === 'ready'
          ? ('ready' as const)
          : ('terminal' as const),
      uploadId: row.upload_id,
    };
  }

  if (isStubUpload(refreshedRow)) {
    const promoted = await promoteStubUploadIfReady(client, refreshedRow, now);

    return {
      outcome: promoted ? ('ready' as const) : ('waiting' as const),
      uploadId: row.upload_id,
    };
  }

  return null;
}

async function selectUploadRow(client: PgClient, uploadId: string) {
  return await selectUploadLifecycleRow(client, uploadId);
}

async function expireWaitingUploadIfNeeded(
  client: PgClient,
  row: PersistedUploadRow,
  now: () => Date,
) {
  const expiresAt = parseTimestamp(row.expires_at);

  if (
    row.upload_status !== 'created' ||
    expiresAt === null ||
    expiresAt > now().getTime()
  ) {
    return false;
  }

  const timestamp = now().toISOString();
  await client.query(
    `
      update upload_intent
      set
        status = 'expired',
        failure_code = 'upload_expired',
        failure_message = 'This upload grant expired before the client finished the transfer.',
        updated_at = $2::timestamptz
      where id = $1
    `,
    [row.upload_id, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        status = 'failed',
        updated_at = $2::timestamptz
      where upload_intent_id = $1
        and status not in ('ready', 'failed', 'deleted')
    `,
    [row.upload_id, timestamp],
  );

  return true;
}

async function promoteStubUploadIfReady(
  client: PgClient,
  row: PersistedUploadRow,
  now: () => Date,
) {
  const clientCompletedAt = parseTimestamp(row.client_completed_at);

  if (
    clientCompletedAt === null ||
    now().getTime() - clientCompletedAt < STUB_PROCESSING_DELAY_MS
  ) {
    return false;
  }

  const timestamp = now().toISOString();
  await client.query(
    `
      update upload_intent
      set
        status = 'ready',
        failure_code = null,
        failure_message = null,
        updated_at = $2::timestamptz
      where id = $1
    `,
    [row.upload_id, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        status = 'ready',
        ready_at = coalesce(ready_at, $2::timestamptz),
        updated_at = $2::timestamptz
      where upload_intent_id = $1
    `,
    [row.upload_id, timestamp],
  );

  return true;
}

async function markUploadProcessing(
  client: PgClient,
  uploadId: string,
  muxAssetId: string,
  now: () => Date,
) {
  const timestamp = now().toISOString();
  await client.query(
    `
      update upload_intent
      set
        status = 'processing',
        updated_at = $2::timestamptz
      where id = $1
        and status not in ('ready', 'failed', 'expired')
    `,
    [uploadId, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        status = 'processing',
        mux_asset_id = coalesce($2, mux_asset_id),
        updated_at = $3::timestamptz
      where upload_intent_id = $1
        and status not in ('ready', 'failed', 'deleted')
    `,
    [uploadId, muxAssetId, timestamp],
  );
}

async function markUploadReady(
  client: PgClient,
  uploadId: string,
  muxAssetId: string,
  asset: MuxAsset,
  now: () => Date,
) {
  const timestamp = now().toISOString();
  const playbackId = asset.playback_ids?.find(
    (entry) => entry.policy === 'public' && entry.id,
  )?.id;
  const durationSeconds = normalizeDurationSeconds(asset.duration);

  await client.query(
    `
      update upload_intent
      set
        status = 'ready',
        failure_code = null,
        failure_message = null,
        updated_at = $2::timestamptz
      where id = $1
    `,
    [uploadId, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        status = 'ready',
        mux_asset_id = coalesce($2, mux_asset_id),
        mux_playback_id = coalesce($3, mux_playback_id),
        duration_seconds = coalesce($4, duration_seconds),
        ready_at = coalesce(ready_at, $5::timestamptz),
        updated_at = $5::timestamptz
      where upload_intent_id = $1
    `,
    [uploadId, muxAssetId, playbackId ?? null, durationSeconds, timestamp],
  );
}

async function markUploadFailed(
  client: PgClient,
  uploadId: string,
  failureCode: string,
  failureMessage: string,
  now: () => Date,
  muxAssetId?: string | null,
) {
  const timestamp = now().toISOString();
  await client.query(
    `
      update upload_intent
      set
        status = 'failed',
        failure_code = $2,
        failure_message = $3,
        updated_at = $4::timestamptz
      where id = $1
        and status <> 'ready'
    `,
    [uploadId, failureCode, failureMessage, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        status = 'failed',
        mux_asset_id = coalesce($2, mux_asset_id),
        updated_at = $3::timestamptz
      where upload_intent_id = $1
        and status <> 'ready'
    `,
    [uploadId, muxAssetId ?? null, timestamp],
  );
}

async function markUploadDeleted(
  client: PgClient,
  row: PersistedUploadRow,
  plan: Extract<RetentionCleanupPlan, { kind: 'delete' }>,
  now: () => Date,
) {
  const timestamp = now().toISOString();
  const nextStatus =
    row.upload_status === 'failed' || row.upload_status === 'expired'
      ? row.upload_status
      : ('failed' as const);
  const failureCode =
    row.upload_status === 'ready'
      ? plan.failureCode
      : (row.failure_code ?? plan.failureCode);
  const failureMessage =
    row.upload_status === 'ready'
      ? plan.failureMessage
      : (row.failure_message ?? plan.failureMessage);

  await client.query(
    `
      update upload_intent
      set
        status = $2::upload_intent_status,
        failure_code = $3,
        failure_message = $4,
        updated_at = $5::timestamptz
      where id = $1
    `,
    [row.upload_id, nextStatus, failureCode, failureMessage, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        status = 'deleted',
        mux_playback_id = null,
        updated_at = $2::timestamptz
      where upload_intent_id = $1
        and status <> 'deleted'
    `,
    [row.upload_id, timestamp],
  );
  await client.query(
    `
      update video_visibility
      set
        state = 'deleted',
        hidden_reason = coalesce(hidden_reason, $2),
        updated_at = $3::timestamptz
      where video_asset_id = $1
        and state <> 'deleted'
    `,
    [row.video_asset_id, plan.hiddenReason, timestamp],
  );
}

async function fetchMuxDirectUpload(
  env: Pick<WorkerEnv, 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET'>,
  uploadId: string,
  fetchImpl: typeof fetch,
) {
  const response = await fetchImpl(
    `https://api.mux.com/video/v1/uploads/${uploadId}`,
    {
      headers: buildMuxHeaders(env),
      method: 'GET',
    },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Mux direct upload lookup failed with ${response.status}.`);
  }

  const payload = (await response.json()) as { data?: MuxDirectUpload };
  return payload.data ?? null;
}

async function fetchMuxAsset(
  env: Pick<WorkerEnv, 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET'>,
  assetId: string,
  fetchImpl: typeof fetch,
) {
  const response = await fetchImpl(
    `https://api.mux.com/video/v1/assets/${assetId}`,
    {
      headers: buildMuxHeaders(env),
      method: 'GET',
    },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Mux asset lookup failed with ${response.status}.`);
  }

  const payload = (await response.json()) as { data?: MuxAsset };
  return payload.data ?? null;
}

async function deleteMuxAssetIfPresent(
  env: Pick<WorkerEnv, 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET'>,
  assetId: string | null,
  fetchImpl: typeof fetch,
) {
  if (!assetId || !env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET) {
    return;
  }

  const response = await fetchImpl(
    `https://api.mux.com/video/v1/assets/${assetId}`,
    {
      headers: buildMuxHeaders(env),
      method: 'DELETE',
    },
  );

  if (response.status === 404) {
    return;
  }

  if (!response.ok) {
    throw new Error(`Mux asset delete failed with ${response.status}.`);
  }
}

function buildMuxHeaders(
  env: Pick<WorkerEnv, 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET'>,
) {
  return {
    Authorization: `Basic ${Buffer.from(
      `${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`,
    ).toString('base64')}`,
    'Content-Type': 'application/json',
  };
}

function isStubUpload(row: PersistedUploadRow) {
  return (
    Boolean(row.local_object_key?.startsWith('stub:')) && !row.mux_upload_id
  );
}

function isTerminalUploadStatus(status: PersistedUploadRow['upload_status']) {
  return status === 'ready' || status === 'failed' || status === 'expired';
}

function isDeletedUpload(row: PersistedUploadRow) {
  return row.asset_status === 'deleted' || row.visibility_state === 'deleted';
}

function isInsideRecoveryWindow(row: PersistedUploadRow, now: () => Date) {
  const deadlineMs = getRecoveryWindowDeadlineMs(row);

  return deadlineMs !== null && deadlineMs > now().getTime();
}

function getRecoveryWindowDeadlineMs(row: PersistedUploadRow) {
  const expiresAt = parseTimestamp(row.expires_at);
  const clientCompletedAt = parseTimestamp(row.client_completed_at);
  const baseline =
    row.upload_status === 'created' || row.upload_status === 'uploading'
      ? expiresAt
      : (clientCompletedAt ?? expiresAt);

  if (baseline === null) {
    return null;
  }

  return baseline + STALE_UPLOAD_RECOVERY_WINDOW_MS;
}

function getRecoveryWindowDelayMs(row: PersistedUploadRow, now: () => Date) {
  const deadlineMs = getRecoveryWindowDeadlineMs(row);

  if (deadlineMs === null) {
    return 5_000;
  }

  return Math.max(deadlineMs - now().getTime(), 0) + 5_000;
}

function getMuxUploadFailureMessage(status: MuxDirectUploadStatus) {
  switch (status) {
    case 'cancelled':
      return 'The direct upload was cancelled before Mux could finish ingesting it.';
    case 'timed_out':
      return 'Mux timed out before the direct upload finished.';
    default:
      return 'Mux could not finish ingesting the direct upload.';
  }
}

function getStaleCleanupFailure(status: PersistedUploadRow['upload_status']): {
  code: string;
  message: string;
} {
  if (status === 'created' || status === 'uploading') {
    return {
      code: 'upload_never_completed',
      message:
        'This upload never finished before the recovery window closed. Please try again.',
    };
  }

  return {
    code: 'upload_processing_timed_out',
    message:
      'This upload stayed in processing too long. Please retry from your draft or record again.',
  };
}

function getRetentionCleanupPlan(
  row: PersistedUploadRow,
  now: () => Date,
): RetentionCleanupPlan {
  if (isDeletedUpload(row)) {
    if (row.mux_asset_id) {
      return {
        kind: 'delete',
        failureCode: row.failure_code ?? 'upload_deleted',
        failureMessage:
          row.failure_message ?? 'This upload was removed from Circle.',
        hiddenReason: 'deleted_upload_cleanup',
        muxAssetId: row.mux_asset_id,
      };
    }

    return {
      kind: 'none',
      outcome: 'deleted',
    };
  }

  if (!isTerminalUploadStatus(row.upload_status)) {
    if (isInsideRecoveryWindow(row, now)) {
      return {
        delayMs: getRecoveryWindowDelayMs(row, now),
        kind: 'reschedule',
      };
    }

    const failure = getStaleCleanupFailure(row.upload_status);
    return {
      kind: 'delete',
      failureCode: failure.code,
      failureMessage: failure.message,
      hiddenReason: 'retention_cleanup',
      muxAssetId: row.mux_asset_id,
    };
  }

  if (row.upload_status === 'ready') {
    return getReadyUploadRetentionPlan(row, now);
  }

  return getFailedUploadRetentionPlan(row, now);
}

function getReadyUploadRetentionPlan(
  row: PersistedUploadRow,
  now: () => Date,
): RetentionCleanupPlan {
  const visibilityState = row.visibility_state ?? 'shadow';

  if (visibilityState === 'eligible') {
    return {
      kind: 'none',
      outcome: 'ready',
    };
  }

  const isModeratedAway =
    visibilityState === 'hidden' || visibilityState === 'banned';
  const baseline = parseTimestamp(
    isModeratedAway
      ? (row.visibility_updated_at ?? row.upload_updated_at)
      : (row.ready_at ?? row.upload_updated_at),
  );

  if (baseline === null) {
    return {
      delayMs: 5_000,
      kind: 'reschedule',
    };
  }

  const retentionWindowMs = isModeratedAway
    ? MODERATED_UPLOAD_RETENTION_MS
    : UNPUBLISHED_READY_RETENTION_MS;
  const delayMs = getRetentionDelayMs(baseline, retentionWindowMs, now);

  if (delayMs !== null) {
    return {
      delayMs,
      kind: 'reschedule',
    };
  }

  return {
    kind: 'delete',
    failureCode: isModeratedAway
      ? 'upload_moderation_retention_expired'
      : 'upload_unpublished_retention_expired',
    failureMessage: isModeratedAway
      ? 'This upload stayed hidden too long and was removed by retention policy.'
      : 'This upload stayed under review too long without being published and was removed by retention policy.',
    hiddenReason: isModeratedAway
      ? 'retention_moderated_cleanup'
      : 'retention_unpublished_cleanup',
    muxAssetId: row.mux_asset_id,
  };
}

function getFailedUploadRetentionPlan(
  row: PersistedUploadRow,
  now: () => Date,
): RetentionCleanupPlan {
  const baseline = parseTimestamp(row.upload_updated_at);

  if (baseline === null) {
    return {
      delayMs: 5_000,
      kind: 'reschedule',
    };
  }

  const delayMs = getRetentionDelayMs(
    baseline,
    FAILED_UPLOAD_RETENTION_MS,
    now,
  );

  if (delayMs !== null) {
    return {
      delayMs,
      kind: 'reschedule',
    };
  }

  return {
    kind: 'delete',
    failureCode: row.failure_code ?? 'upload_retention_cleanup',
    failureMessage:
      row.failure_message ??
      'This failed upload was removed by retention policy.',
    hiddenReason: 'retention_failed_cleanup',
    muxAssetId: row.mux_asset_id,
  };
}

function getRetentionDelayMs(
  baselineMs: number,
  retentionWindowMs: number,
  now: () => Date,
) {
  const deadlineMs = baselineMs + retentionWindowMs;

  if (deadlineMs <= now().getTime()) {
    return null;
  }

  return Math.max(deadlineMs - now().getTime(), 0) + 5_000;
}

function normalizeRetentionDays(value: number) {
  if (!Number.isFinite(value) || value < 0) {
    return 30;
  }

  return value;
}

function normalizeRetentionLimit(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 500;
  }

  return Math.max(1, Math.floor(value));
}

function parseTimestamp(value: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function normalizeDurationSeconds(value: number | undefined) {
  if (!Number.isFinite(value)) {
    return null;
  }

  return Math.max(0, Math.round(value!));
}

function stripFollowUpDelay(result: ReconciliationResult) {
  return {
    outcome: result.outcome,
    uploadId: result.uploadId,
  };
}

export const uploadLifecyclePolicy = {
  FAILED_UPLOAD_RETENTION_MS,
  MODERATED_UPLOAD_RETENTION_MS,
  STALE_UPLOAD_RECOVERY_WINDOW_MS,
  UNPUBLISHED_READY_RETENTION_MS,
};

export const uploadJobTestHelpers = {
  ...uploadLifecyclePolicy,
  STUB_PLAYBACK_URL,
  STUB_POSTER_URL,
};
