import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';

import { loadApiEnv } from '@circle/config';

import {
  cleanupStaleUploadLifecycle,
  hardDeleteSoftDeletedUploadLifecycle,
  reconcileUploadLifecycle,
  uploadJobTestHelpers,
} from './upload-jobs.js';

const env = loadApiEnv({
  NODE_ENV: 'development',
  LOG_LEVEL: 'silent',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  MUX_TOKEN_ID: 'mux-token-id',
  MUX_TOKEN_SECRET: 'mux-token-secret',
});

describe('upload lifecycle workers', () => {
  it('reconciles a mux upload into ready state from direct-upload recovery data', async () => {
    const db = createDbState({
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'client_complete',
    });
    const pool = createPool(db.query);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              asset_id: 'asset-1',
              id: 'mux-upload-1',
              status: 'asset_created',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              duration: 12,
              id: 'asset-1',
              playback_ids: [{ id: 'playback-1', policy: 'public' }],
              status: 'ready',
            },
          }),
          { status: 200 },
        ),
      );

    const result = await reconcileUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      { fetchImpl },
    );

    expect(result).toEqual({
      outcome: 'ready',
      uploadId: db.row.upload_id,
    });
    expect(db.row.upload_status).toBe('ready');
    expect(db.row.asset_status).toBe('ready');
    expect(db.row.mux_playback_id).toBe('playback-1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(db.query).toHaveBeenCalledWith('begin');
    expect(db.query).toHaveBeenCalledWith('commit');
  });

  it('schedules a follow-up reconciliation while a mux asset is still processing', async () => {
    const db = createDbState({
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'processing',
    });
    const pool = createPool(db.query);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              asset_id: 'asset-1',
              id: 'mux-upload-1',
              status: 'asset_created',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: 'asset-1',
              status: 'preparing',
            },
          }),
          { status: 200 },
        ),
      );
    const scheduleReconciliation = vi.fn();

    const result = await reconcileUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        fetchImpl,
        now: () => new Date('2026-04-09T13:05:30.000Z'),
        scheduleReconciliation,
      },
    );

    expect(result).toEqual({
      outcome: 'processing',
      uploadId: db.row.upload_id,
    });
    expect(scheduleReconciliation).toHaveBeenCalledWith(
      { uploadId: db.row.upload_id },
      30000,
    );
  });

  it('rounds fractional mux duration before storing a ready asset', async () => {
    const db = createDbState({
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'client_complete',
    });
    const pool = createPool(db.query);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              asset_id: 'asset-1',
              id: 'mux-upload-1',
              status: 'asset_created',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              duration: 3.333333,
              id: 'asset-1',
              playback_ids: [{ id: 'playback-1', policy: 'public' }],
              status: 'ready',
            },
          }),
          { status: 200 },
        ),
      );

    const result = await reconcileUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      { fetchImpl },
    );

    expect(result).toEqual({
      outcome: 'ready',
      uploadId: db.row.upload_id,
    });
    const readyUpdateCall = db.query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('duration_seconds = coalesce($4, duration_seconds)'),
    );
    expect(readyUpdateCall?.[1]).toEqual(
      expect.arrayContaining(['playback-1', 3]),
    );
  });

  it('schedules a follow-up reconciliation when mux has not attached an asset id yet', async () => {
    const db = createDbState({
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'client_complete',
    });
    const pool = createPool(db.query);
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: 'mux-upload-1',
            status: 'waiting',
          },
        }),
        { status: 200 },
      ),
    );
    const scheduleReconciliation = vi.fn();

    const result = await reconcileUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        fetchImpl,
        now: () => new Date('2026-04-10T01:08:30.000Z'),
        scheduleReconciliation,
      },
    );

    expect(result).toEqual({
      outcome: 'processing',
      uploadId: db.row.upload_id,
    });
    expect(scheduleReconciliation).toHaveBeenCalledWith(
      { uploadId: db.row.upload_id },
      30000,
    );
  });

  it('locks only upload_intent and video_asset rows during reconciliation queries', async () => {
    const db = createDbState({
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'client_complete',
    });
    const pool = createPool(db.query);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              asset_id: 'asset-1',
              id: 'mux-upload-1',
              status: 'asset_created',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              duration: 12,
              id: 'asset-1',
              playback_ids: [{ id: 'playback-1', policy: 'public' }],
              status: 'ready',
            },
          }),
          { status: 200 },
        ),
      );

    await reconcileUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        fetchImpl,
      },
    );

    const selectCall = db.query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('from upload_intent ui'),
    );

    expect(selectCall?.[0]).toContain('for update of ui, va');
  });

  it('deletes a stale processing upload when cleanup runs past the recovery window', async () => {
    const db = createDbState({
      client_completed_at: '2026-04-08T12:45:00.000Z',
      mux_upload_id: null,
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'processing',
      upload_updated_at: '2026-04-09T12:45:00.000Z',
    });
    const pool = createPool(db.query);
    const now = () =>
      new Date(
        new Date(db.row.client_completed_at!).getTime() +
          uploadJobTestHelpers.STALE_UPLOAD_RECOVERY_WINDOW_MS +
          60_000,
      );
    const envWithoutMux = {
      ...env,
      MUX_TOKEN_ID: '',
      MUX_TOKEN_SECRET: '',
    };

    const result = await cleanupStaleUploadLifecycle(
      envWithoutMux,
      pool,
      { uploadId: db.row.upload_id },
      { now },
    );

    expect(result).toEqual({
      outcome: 'deleted',
      uploadId: db.row.upload_id,
    });
    expect(db.row.upload_status).toBe('failed');
    expect(db.row.asset_status).toBe('deleted');
    expect(db.row.visibility_state).toBe('deleted');
    expect(db.query).toHaveBeenCalledWith('begin');
    expect(db.query).toHaveBeenCalledWith('commit');
  });

  it('reschedules cleanup when the recovery window is still open', async () => {
    const db = createDbState({
      client_completed_at: '2026-04-09T13:00:00.000Z',
      mux_upload_id: null,
      mux_asset_id: null,
      mux_playback_id: null,
      upload_status: 'processing',
      upload_updated_at: '2026-04-09T13:00:00.000Z',
    });
    const pool = createPool(db.query);
    const now = () => new Date('2026-04-09T13:10:00.000Z');
    const envWithoutMux = {
      ...env,
      MUX_TOKEN_ID: '',
      MUX_TOKEN_SECRET: '',
    };
    const scheduleCleanup = vi.fn();

    const result = await cleanupStaleUploadLifecycle(
      envWithoutMux,
      pool,
      { uploadId: db.row.upload_id },
      {
        now,
        scheduleCleanup,
      },
    );

    expect(result).toEqual({
      outcome: 'waiting',
      uploadId: db.row.upload_id,
    });
    expect(scheduleCleanup).toHaveBeenCalledWith(
      { uploadId: db.row.upload_id },
      uploadJobTestHelpers.STALE_UPLOAD_RECOVERY_WINDOW_MS -
        10 * 60 * 1_000 +
        5_000,
    );
  });

  it('reschedules cleanup for a ready shadow upload before the retention window closes', async () => {
    const db = createDbState({
      ready_at: '2026-04-09T12:10:00.000Z',
      upload_status: 'ready',
      asset_status: 'ready',
      visibility_state: 'shadow',
      visibility_updated_at: '2026-04-09T12:10:00.000Z',
    });
    const pool = createPool(db.query);
    const now = () => new Date('2026-04-09T13:10:00.000Z');
    const scheduleCleanup = vi.fn();

    const result = await cleanupStaleUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        now,
        scheduleCleanup,
      },
    );

    expect(result).toEqual({
      outcome: 'waiting',
      uploadId: db.row.upload_id,
    });
    expect(scheduleCleanup).toHaveBeenCalledWith(
      { uploadId: db.row.upload_id },
      uploadJobTestHelpers.UNPUBLISHED_READY_RETENTION_MS -
        60 * 60 * 1_000 +
        5_000,
    );
  });

  it('deletes a ready shadow upload after it ages out unpublished', async () => {
    const db = createDbState({
      ready_at: '2026-04-02T11:00:00.000Z',
      upload_status: 'ready',
      asset_status: 'ready',
      visibility_state: 'shadow',
      visibility_updated_at: '2026-04-02T11:00:00.000Z',
    });
    const pool = createPool(db.query);
    const now = () => new Date('2026-04-09T13:10:00.000Z');
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));

    const result = await cleanupStaleUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        fetchImpl,
        now,
      },
    );

    expect(result).toEqual({
      outcome: 'deleted',
      uploadId: db.row.upload_id,
    });
    expect(db.row.upload_status).toBe('failed');
    expect(db.row.failure_code).toBe('upload_unpublished_retention_expired');
    expect(db.row.asset_status).toBe('deleted');
    expect(db.row.visibility_state).toBe('deleted');
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.mux.com/video/v1/assets/asset-1',
      expect.objectContaining({
        method: 'DELETE',
      }),
    );
  });

  it('deletes provider assets for already soft-deleted uploads', async () => {
    const db = createDbState({
      upload_status: 'failed',
      asset_status: 'deleted',
      visibility_state: 'deleted',
      failure_code: 'account_deleted',
      failure_message:
        'This upload was removed because the account was deleted.',
    });
    const pool = createPool(db.query);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));

    const result = await cleanupStaleUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        fetchImpl,
        now: () => new Date('2026-04-09T13:10:00.000Z'),
      },
    );

    expect(result).toEqual({
      outcome: 'deleted',
      uploadId: db.row.upload_id,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.mux.com/video/v1/assets/asset-1',
      expect.objectContaining({
        method: 'DELETE',
      }),
    );
  });

  it('keeps feed-eligible ready uploads out of retention cleanup until view data exists', async () => {
    const db = createDbState({
      ready_at: '2026-03-01T11:00:00.000Z',
      upload_status: 'ready',
      asset_status: 'ready',
      visibility_state: 'eligible',
      visibility_updated_at: '2026-03-01T11:00:00.000Z',
    });
    const pool = createPool(db.query);
    const scheduleCleanup = vi.fn();

    const result = await cleanupStaleUploadLifecycle(
      env,
      pool,
      { uploadId: db.row.upload_id },
      {
        now: () => new Date('2026-04-09T13:10:00.000Z'),
        scheduleCleanup,
      },
    );

    expect(result).toEqual({
      outcome: 'ready',
      uploadId: db.row.upload_id,
    });
    expect(scheduleCleanup).not.toHaveBeenCalled();
    expect(db.row.asset_status).toBe('ready');
    expect(db.row.visibility_state).toBe('eligible');
  });

  it('hard-deletes only soft-deleted uploads older than the retention window', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          upload_intents_deleted: 2,
          video_assets_deleted: 2,
          video_visibilities_deleted: 2,
        },
      ],
    } as never);
    const pool = createPool(query);

    const result = await hardDeleteSoftDeletedUploadLifecycle(
      {
        WORKER_HARD_DELETE_RETENTION_DAYS: 30,
        WORKER_RETENTION_CLEANUP_LIMIT: 2,
      },
      pool,
      {
        now: () => new Date('2026-04-30T12:00:00.000Z'),
      },
    );

    expect(result).toEqual({
      uploadIntentsDeleted: 2,
      videoAssetsDeleted: 2,
      videoVisibilitiesDeleted: 2,
    });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[1]).toEqual(['2026-03-31T12:00:00.000Z', 2]);

    const sql = query.mock.calls[0]?.[0] as string;
    expect(sql).toContain("where va.status = 'deleted'");
    expect(sql).toContain("or vv.state = 'deleted'");
    expect(sql).toContain(') < $1::timestamptz');
    expect(sql).toContain('limit $2');
  });

  it('hard-delete retention preserves moderation audit logs', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          upload_intents_deleted: 1,
          video_assets_deleted: 1,
          video_visibilities_deleted: 1,
        },
      ],
    } as never);
    const pool = createPool(query);

    await hardDeleteSoftDeletedUploadLifecycle(
      {
        WORKER_HARD_DELETE_RETENTION_DAYS: 30,
        WORKER_RETENTION_CLEANUP_LIMIT: 500,
      },
      pool,
      {
        now: () => new Date('2026-04-30T12:00:00.000Z'),
      },
    );

    const sql = query.mock.calls[0]?.[0] as string;
    expect(sql).toContain('delete from video_visibility');
    expect(sql).toContain('delete from video_asset');
    expect(sql).toContain('delete from upload_intent');
    expect(sql).not.toContain('moderation_audit_log');
  });
});

function createDbState(overrides: Parameters<typeof createRow>[0] = {}): {
  query: ReturnType<typeof vi.fn<PoolClient['query']>>;
  row: ReturnType<typeof createRow>;
} {
  const row = createRow(overrides);
  const query = vi.fn(async (queryText: string, params?: unknown[]) => {
    if (
      queryText === 'begin' ||
      queryText === 'commit' ||
      queryText === 'rollback'
    ) {
      return { rows: [] } as never;
    }

    if (queryText.includes('from upload_intent ui')) {
      return { rows: [{ ...row }] } as never;
    }

    if (
      queryText.includes(
        "update upload_intent\n      set\n        status = 'processing'",
      )
    ) {
      row.upload_status = 'processing';
      row.upload_updated_at = params?.[1] as string;
      return { rows: [] } as never;
    }

    if (
      queryText.includes(
        "update upload_intent\n      set\n        status = 'ready'",
      )
    ) {
      row.upload_status = 'ready';
      row.failure_code = null;
      row.failure_message = null;
      row.upload_updated_at = params?.[1] as string;
      return { rows: [] } as never;
    }

    if (
      queryText.includes(
        "update upload_intent\n      set\n        status = 'failed'",
      )
    ) {
      row.upload_status = 'failed';
      row.failure_code = params?.[1] as string;
      row.failure_message = params?.[2] as string;
      row.upload_updated_at = params?.[3] as string;
      return { rows: [] } as never;
    }

    if (queryText.includes('status = $2::upload_intent_status')) {
      row.upload_status = params?.[1] as typeof row.upload_status;
      row.failure_code = params?.[2] as string | null;
      row.failure_message = params?.[3] as string | null;
      row.upload_updated_at = params?.[4] as string;
      return { rows: [] } as never;
    }

    if (
      queryText.includes(
        "update video_asset\n      set\n        status = 'processing'",
      )
    ) {
      row.asset_status = 'processing';
      row.mux_asset_id = (params?.[1] as string | null) ?? row.mux_asset_id;
      return { rows: [] } as never;
    }

    if (
      queryText.includes(
        "update video_asset\n      set\n        status = 'ready'",
      )
    ) {
      row.asset_status = 'ready';
      row.mux_asset_id = (params?.[1] as string | null) ?? row.mux_asset_id;
      row.mux_playback_id =
        (params?.[2] as string | null) ?? row.mux_playback_id;
      row.ready_at = row.ready_at ?? (params?.[4] as string);
      return { rows: [] } as never;
    }

    if (
      queryText.includes(
        "update video_asset\n      set\n        status = 'failed'",
      )
    ) {
      row.asset_status = 'failed';
      row.mux_asset_id = (params?.[1] as string | null) ?? row.mux_asset_id;
      return { rows: [] } as never;
    }

    if (
      queryText.includes(
        "update video_asset\n      set\n        status = 'deleted'",
      )
    ) {
      row.asset_status = 'deleted';
      row.mux_playback_id = null;
      return { rows: [] } as never;
    }

    if (queryText.includes('update video_visibility')) {
      row.visibility_state = 'deleted';
      row.visibility_updated_at = params?.[2] as string;
      return { rows: [] } as never;
    }

    return { rows: [] } as never;
  });

  return {
    query,
    row,
  };
}

function createPool(query: unknown) {
  const client = {
    query: query as PoolClient['query'],
    release: vi.fn(),
  } as unknown as PoolClient;

  return {
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as Pool;
}

function createRow(
  overrides: Partial<{
    client_completed_at: string | null;
    failure_code: string | null;
    failure_message: string | null;
    ready_at: string | null;
    mux_upload_id: string | null;
    mux_asset_id: string | null;
    mux_playback_id: string | null;
    asset_status:
      | 'created'
      | 'uploading'
      | 'processing'
      | 'ready'
      | 'failed'
      | 'hidden'
      | 'deleted';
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
    asset_status: 'created',
    client_completed_at: '2026-04-09T13:00:00.000Z',
    expires_at: '2026-04-09T13:05:00.000Z',
    failure_code: null,
    failure_message: null,
    local_object_key: null,
    mux_asset_id: 'asset-1',
    mux_playback_id: null,
    mux_upload_id: 'mux-upload-1',
    ready_at: null,
    upload_id: '4e4f7f15-5d91-4d9c-bdf6-49c012f033e6',
    upload_status: 'client_complete',
    upload_updated_at: '2026-04-09T13:00:00.000Z',
    video_asset_id: '9f33f99e-b1d1-4f16-ac74-c20d69f7d16c',
    visibility_state: 'shadow',
    visibility_updated_at: '2026-04-09T13:00:00.000Z',
    ...overrides,
  };
}
