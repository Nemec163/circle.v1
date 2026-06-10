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
      '7819ddf5-c407-4e25-a416-e60a7ce43567',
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

  it('marks owner-deleted uploads as deleted and removes them from future session reads', async () => {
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
      visibility_state: 'eligible',
    };
    const query = vi
      .fn<PoolClient['query']>()
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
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

    await expect(
      service.deleteUpload(
        '7819ddf5-c407-4e25-a416-e60a7ce43567',
        '6988d796-b561-4f5c-bd27-768e5f992dd4',
      ),
    ).resolves.toEqual({
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      deleted: true,
    });

    const assetUpdateCall = query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' && call[0].includes('update video_asset'),
    );
    const visibilityUpdateCall = query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('update video_visibility'),
    );

    expect(assetUpdateCall?.[0]).toContain("status = 'deleted'");
    expect(visibilityUpdateCall?.[0]).toContain("state = 'deleted'");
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
});
