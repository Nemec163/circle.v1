import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';

import { loadEnv } from '../config/env.js';
import { createPostgresUploadService } from './upload-service.js';

const env = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_BASE_URL: 'http://localhost:3001',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  REDIS_URL: 'redis://localhost:6379',
  ADMIN_SESSION_SECRET:
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
});

describe('createPostgresUploadService', () => {
  it('does not hold a database transaction while creating provider uploads', async () => {
    const sequence: string[] = [];
    const query = vi.fn<PoolClient['query']>(async (queryText: unknown) => {
      sequence.push(String(queryText));

      if (String(queryText).includes('count(*)::text as count')) {
        return { rows: [{ count: '0' }] } as never;
      }

      return { rows: [] } as never;
    });
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const provider = {
      createUpload: vi.fn(async (uploadId: string) => {
        sequence.push('provider.createUpload');

        return {
          provider: 'stub' as const,
          providerUploadId: uploadId,
          uploadUrl: `http://localhost:3001/v1/uploads/${uploadId}/stub-upload`,
          expiresAt: '2026-04-09T00:05:00.000Z',
        };
      }),
    };
    const service = createPostgresUploadService(env, pool, { provider });

    await service.createUpload({
      sessionId: '7819ddf5-c407-4e25-a416-e60a7ce43567',
      userProfileId: null,
    });

    expect(provider.createUpload).toHaveBeenCalledTimes(1);

    const providerCreateIndex = sequence.indexOf('provider.createUpload');
    const firstBeginIndex = sequence.indexOf('begin');

    expect(providerCreateIndex).toBeGreaterThan(-1);
    expect(firstBeginIndex).toBeGreaterThan(providerCreateIndex);
  });

  it('cancels provider uploads when local persistence fails', async () => {
    const query = vi.fn<PoolClient['query']>(async (queryText: unknown) => {
      const sql = String(queryText);

      if (sql.includes('count(*)::text as count')) {
        return { rows: [{ count: '0' }] } as never;
      }

      if (sql.includes('insert into upload_intent')) {
        throw new Error('database insert failed');
      }

      return { rows: [] } as never;
    });
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const provider = {
      cancelUpload: vi.fn(async () => undefined),
      createUpload: vi.fn(async () => ({
        provider: 'mux' as const,
        providerUploadId: 'mux-upload-123',
        uploadUrl: 'https://storage.mux.test/upload',
        expiresAt: '2026-04-09T00:05:00.000Z',
      })),
    };
    const service = createPostgresUploadService(env, pool, { provider });

    await expect(
      service.createUpload({
        sessionId: '7819ddf5-c407-4e25-a416-e60a7ce43567',
        userProfileId: null,
      }),
    ).rejects.toThrow('database insert failed');

    expect(provider.cancelUpload).toHaveBeenCalledWith('mux-upload-123');
    expect(query).toHaveBeenCalledWith('rollback');
  });

  it('logs provider upload cancellation failures without replacing the persistence error', async () => {
    const query = vi.fn<PoolClient['query']>(async (queryText: unknown) => {
      const sql = String(queryText);

      if (sql.includes('count(*)::text as count')) {
        return { rows: [{ count: '0' }] } as never;
      }

      if (sql.includes('insert into upload_intent')) {
        throw new Error('database insert failed');
      }

      return { rows: [] } as never;
    });
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const provider = {
      cancelUpload: vi.fn(async () => {
        throw new Error('mux cancel failed');
      }),
      createUpload: vi.fn(async () => ({
        provider: 'mux' as const,
        providerUploadId: 'mux-upload-456',
        uploadUrl: 'https://storage.mux.test/upload',
        expiresAt: '2026-04-09T00:05:00.000Z',
      })),
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const service = createPostgresUploadService(env, pool, { provider });

    try {
      await expect(
        service.createUpload({
          sessionId: '7819ddf5-c407-4e25-a416-e60a7ce43567',
          userProfileId: null,
        }),
      ).rejects.toThrow('database insert failed');

      expect(provider.cancelUpload).toHaveBeenCalledWith('mux-upload-456');
      expect(warn).toHaveBeenCalledWith('[upload-cancel-provider-failed]', {
        uploadId: expect.any(String),
        message: 'mux cancel failed',
      });
    } finally {
      warn.mockRestore();
    }
  });

  it('treats client-complete as a hint while exposing processing to the client', async () => {
    const row = {
      upload_id: '5d9db5e8-1880-4c3b-bd04-4ea38dfd8c0c',
      device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
      mux_upload_id: 'mux-upload-123',
      local_object_key: null,
      upload_status: 'created',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      upload_created_at: '2026-04-09T00:00:00.000Z',
      upload_updated_at: '2026-04-09T00:00:00.000Z',
      client_completed_at: null,
      failure_code: null,
      failure_message: null,
      video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
      mux_asset_id: null,
      mux_playback_id: null,
      asset_status: 'created',
      ready_at: null,
      visibility_state: 'shadow',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({
        rows: [
          {
            ...row,
            upload_status: 'client_complete',
            client_completed_at: '2026-04-09T00:00:05.000Z',
            upload_updated_at: '2026-04-09T00:00:05.000Z',
          },
        ],
      } as never)
      .mockResolvedValueOnce({ rows: [] } as never);
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const service = createPostgresUploadService(env, pool);

    const status = await service.markClientComplete(
      {
        sessionId: '7819ddf5-c407-4e25-a416-e60a7ce43567',
        userProfileId: null,
      },
      '5d9db5e8-1880-4c3b-bd04-4ea38dfd8c0c',
    );

    expect(status).toMatchObject({
      uploadId: '5d9db5e8-1880-4c3b-bd04-4ea38dfd8c0c',
      status: 'processing',
      moderationStatus: 'under_review',
    });
    expect(query).toHaveBeenCalledWith('begin');
    expect(query).toHaveBeenCalledWith('commit');
  });

  it('locks only upload_intent and video_asset rows when accepting a stub upload', async () => {
    const row = {
      upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
      mux_upload_id: null,
      local_object_key: 'stub:6988d796-b561-4f5c-bd27-768e5f992dd4',
      upload_status: 'created',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      upload_created_at: '2026-04-09T00:00:00.000Z',
      upload_updated_at: '2026-04-09T00:00:00.000Z',
      client_completed_at: null,
      failure_code: null,
      failure_message: null,
      video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
      mux_asset_id: null,
      mux_playback_id: null,
      asset_status: 'created',
      ready_at: null,
      visibility_state: 'shadow',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const service = createPostgresUploadService(env, pool);

    const accepted = await service.acceptStubUpload(
      '6988d796-b561-4f5c-bd27-768e5f992dd4',
    );

    expect(accepted).toBe(true);
    expect(query).toHaveBeenCalledWith('begin');
    expect(query.mock.calls[1]?.[0]).toContain('for update of ui, va');
    expect(query).toHaveBeenCalledWith('commit');
  });

  it('inserts the ready notification inside the webhook transaction', async () => {
    const row = {
      upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
      mux_upload_id: 'mux-upload-123',
      local_object_key: null,
      upload_status: 'processing',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      upload_created_at: '2026-04-09T00:00:00.000Z',
      upload_updated_at: '2026-04-09T00:00:00.000Z',
      client_completed_at: '2026-04-09T00:00:05.000Z',
      failure_code: null,
      failure_message: null,
      video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
      mux_asset_id: null,
      mux_playback_id: null,
      asset_status: 'processing',
      ready_at: null,
      visibility_state: 'shadow',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const service = createPostgresUploadService(env, pool);

    const accepted = await service.processMuxWebhook({
      type: 'video.asset.ready',
      data: {
        id: 'asset-1',
        upload_id: 'mux-upload-123',
        passthrough: '6988d796-b561-4f5c-bd27-768e5f992dd4',
        playback_ids: [{ id: 'playback-1', policy: 'public' }],
      },
    });

    expect(accepted).toBe(true);
    expect(query).toHaveBeenCalledWith('begin');
    expect(query.mock.calls[4]?.[0]).toContain('insert into notification');
    expect(query.mock.calls[4]?.[0]).toContain(
      'on conflict (device_session_id, dedupe_key)',
    );
    expect(query).toHaveBeenCalledWith('commit');
  });

  it('maps reject actions to hidden visibility instead of session-banned visibility', async () => {
    const row = {
      upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
      mux_upload_id: 'mux-upload-123',
      local_object_key: null,
      upload_status: 'ready',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      upload_created_at: '2026-04-09T00:00:00.000Z',
      upload_updated_at: '2026-04-09T00:00:00.000Z',
      client_completed_at: '2026-04-09T00:00:05.000Z',
      failure_code: null,
      failure_message: null,
      video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
      mux_asset_id: 'asset-1',
      mux_playback_id: 'playback-1',
      asset_status: 'ready',
      ready_at: '2026-04-09T00:00:10.000Z',
      visibility_state: 'shadow',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ id: 'notification-1' }] } as never)
      .mockResolvedValueOnce({
        rows: [
          {
            ...row,
            visibility_state: 'hidden',
          },
        ],
      } as never)
      .mockResolvedValueOnce({ rows: [] } as never);
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const service = createPostgresUploadService(env, pool);

    const item = await service.moderateUpload(
      'moderator@circle.test',
      '6988d796-b561-4f5c-bd27-768e5f992dd4',
      'reject',
    );

    expect(item).toMatchObject({
      moderationStatus: 'rejected',
      visibilityState: 'hidden',
    });

    const visibilityUpdateCall = query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('update video_visibility'),
    );

    expect(visibilityUpdateCall?.[1]).toEqual(
      expect.arrayContaining([
        '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
        'hidden',
      ]),
    );
    expect(query).toHaveBeenCalledWith('commit');
  });

  it('resolves webhook uploads deterministically from passthrough before fallback ids', async () => {
    const row = {
      upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
      mux_upload_id: 'mux-upload-123',
      local_object_key: null,
      upload_status: 'processing',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      upload_created_at: '2026-04-09T00:00:00.000Z',
      upload_updated_at: '2026-04-09T00:00:00.000Z',
      client_completed_at: '2026-04-09T00:00:05.000Z',
      failure_code: null,
      failure_message: null,
      video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
      mux_asset_id: null,
      mux_playback_id: null,
      asset_status: 'processing',
      ready_at: null,
      visibility_state: 'shadow',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const service = createPostgresUploadService(env, pool);

    const accepted = await service.processMuxWebhook({
      type: 'video.asset.created',
      data: {
        id: 'asset-1',
        upload_id: 'mux-upload-123',
        passthrough: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      },
    });

    expect(accepted).toBe(true);
    expect(query.mock.calls[1]?.[0]).toContain('where ui.id = $1::uuid');
  });

  it('triggers moderation enrichment after a ready webhook is accepted', async () => {
    const row = {
      upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      device_session_id: null,
      user_profile_id: null,
      mux_upload_id: 'mux-upload-123',
      local_object_key: null,
      upload_status: 'processing',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      upload_created_at: '2026-04-09T00:00:00.000Z',
      upload_updated_at: '2026-04-09T00:00:00.000Z',
      client_completed_at: '2026-04-09T00:00:05.000Z',
      failure_code: null,
      failure_message: null,
      video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
      mux_asset_id: null,
      mux_playback_id: null,
      asset_status: 'processing',
      ready_at: null,
      visibility_state: 'shadow',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);
    const client = {
      query,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const onModerationTrigger = vi.fn().mockResolvedValue(undefined);
    const service = createPostgresUploadService(env, pool, {
      onModerationTrigger,
    });

    const accepted = await service.processMuxWebhook({
      type: 'video.asset.ready',
      data: {
        id: 'asset-1',
        upload_id: 'mux-upload-123',
        passthrough: '6988d796-b561-4f5c-bd27-768e5f992dd4',
        playback_ids: [{ id: 'playback-1', policy: 'public' }],
      },
    });

    expect(accepted).toBe(true);
    expect(onModerationTrigger).toHaveBeenCalledWith({
      reason: 'asset_ready',
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
    });
  });
});
