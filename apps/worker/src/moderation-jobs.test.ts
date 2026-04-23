import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';

import { loadWorkerEnv } from '@circle/config';

import { runModerationEnrichment } from './moderation-jobs.js';

const baseEnv = loadWorkerEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  REDIS_URL: 'redis://localhost:6379',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/circle',
  OPENAI_API_KEY: 'test-openai-key',
});

describe('runModerationEnrichment', () => {
  it('skips duplicate work when a moderation run is already in progress', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql === 'begin' || sql === 'commit' || sql === 'rollback') {
        return { rows: [] } as never;
      }

      if (typeof sql === 'string' && sql.includes('from runtime_config')) {
        return { rows: [] } as never;
      }

      if (
        typeof sql === 'string' &&
        sql.includes('from upload_intent ui') &&
        sql.includes('for update of ui, va')
      ) {
        return {
          rows: [
            {
              device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
              duration_seconds: 15,
              mux_asset_id: 'asset-1',
              mux_playback_id: 'playback-1',
              upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
              upload_status: 'ready',
              user_profile_id: null,
              video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
              visibility_state: 'shadow',
            },
          ],
        } as never;
      }

      if (
        typeof sql === 'string' &&
        sql.includes('from moderation_run') &&
        sql.includes('order by created_at desc')
      ) {
        return {
          rows: [
            {
              status: 'running',
              transcript_summary_json: null,
              visual_summary_json: null,
            },
          ],
        } as never;
      }

      throw new Error(`Unexpected query: ${String(sql)}`);
    });
    const client = createClient(query);
    const pool = createPool(client, query);

    const result = await runModerationEnrichment(baseEnv, pool, {
      reason: 'audio_static_rendition_ready',
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
    });

    expect(result).toMatchObject({
      outcome: 'already_running',
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
    });
    expect(
      query.mock.calls.some((call) =>
        call[0].includes('insert into moderation_run'),
      ),
    ).toBe(false);
  });

  it('records a failed run when a ready upload is missing playback metadata', async () => {
    const query = vi.fn(async (sql: string) => {
      if (
        sql === 'begin' ||
        sql === 'commit' ||
        sql === 'rollback' ||
        (typeof sql === 'string' && sql.includes('insert into moderation_run'))
      ) {
        return { rows: [] } as never;
      }

      if (typeof sql === 'string' && sql.includes('from runtime_config')) {
        return { rows: [] } as never;
      }

      if (
        typeof sql === 'string' &&
        sql.includes('from upload_intent ui') &&
        sql.includes('for update of ui, va')
      ) {
        return {
          rows: [
            {
              device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
              duration_seconds: 15,
              mux_asset_id: 'asset-1',
              mux_playback_id: null,
              upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
              upload_status: 'ready',
              user_profile_id: null,
              video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
              visibility_state: 'shadow',
            },
          ],
        } as never;
      }

      if (
        typeof sql === 'string' &&
        sql.includes('from moderation_run') &&
        sql.includes('order by created_at desc')
      ) {
        return { rows: [] } as never;
      }

      throw new Error(`Unexpected query: ${String(sql)}`);
    });
    const client = createClient(query);
    const pool = createPool(client, query);

    const result = await runModerationEnrichment(baseEnv, pool, {
      reason: 'asset_ready',
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
    });

    expect(result).toMatchObject({
      outcome: 'playback_unavailable',
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
    });

    const failedInsert = query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('insert into moderation_run'),
    );
    const failedInsertValues =
      ((failedInsert as unknown as unknown[] | undefined)?.[1] as
        | unknown[]
        | undefined) ?? [];

    expect(failedInsertValues).toEqual(
      expect.arrayContaining([
        expect.any(String),
        '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
        '6988d796-b561-4f5c-bd27-768e5f992dd4',
        '2026-04-22.phase1',
        JSON.stringify({
          hasAutomatedEvidence: false,
          reasons: ['mux_playback_unavailable'],
        }),
      ]),
    );
  });

  it('reuses the previous visual summary for transcript reruns', async () => {
    const priorVisualSummary = {
      evidenceFrames: [],
      flaggedFrameCount: 0,
      outcome: 'green',
      reasons: ['visual_clear'],
      reviewedFrameCount: 6,
      reviewedAt: '2026-04-22T00:00:00.000Z',
      status: 'completed',
      topLabels: [],
      vendor: 'openai',
    };
    const query = vi.fn(async (sql: string) => {
      if (
        sql === 'begin' ||
        sql === 'commit' ||
        sql === 'rollback' ||
        (typeof sql === 'string' &&
          (sql.includes('insert into moderation_run') ||
            sql.includes('update moderation_run') ||
            sql.includes('update video_asset')))
      ) {
        return { rows: [] } as never;
      }

      if (typeof sql === 'string' && sql.includes('from runtime_config')) {
        return { rows: [] } as never;
      }

      if (
        typeof sql === 'string' &&
        sql.includes('from upload_intent ui') &&
        sql.includes('for update of ui, va')
      ) {
        return {
          rows: [
            {
              device_session_id: '7819ddf5-c407-4e25-a416-e60a7ce43567',
              duration_seconds: 15,
              mux_asset_id: null,
              mux_playback_id: 'playback-1',
              upload_id: '6988d796-b561-4f5c-bd27-768e5f992dd4',
              upload_status: 'ready',
              user_profile_id: null,
              video_asset_id: '0cc72ba3-f845-40b8-bf32-60a7d3292be9',
              visibility_state: 'shadow',
            },
          ],
        } as never;
      }

      if (
        typeof sql === 'string' &&
        sql.includes('from moderation_run') &&
        sql.includes('order by created_at desc')
      ) {
        return {
          rows: [
            {
              transcript_summary_json: {
                reasons: ['transcript_pending'],
                status: 'pending',
              },
              visual_summary_json: priorVisualSummary,
            },
          ],
        } as never;
      }

      throw new Error(`Unexpected query: ${String(sql)}`);
    });
    const client = createClient(query);
    const pool = createPool(client, query);
    const fetchImpl = vi.fn<typeof fetch>();

    const result = await runModerationEnrichment(
      {
        ...baseEnv,
        OPENAI_API_KEY: 'test-openai-key',
        RUNTIME_MODERATION_TRANSCRIPT_ENABLED: false,
      },
      pool,
      {
        reason: 'bootstrap',
        uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      },
      {
        fetchImpl,
      },
    );

    expect(result).toMatchObject({
      moderationOutcome: 'green',
      outcome: 'completed',
      uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
    });
    expect(fetchImpl).not.toHaveBeenCalled();

    const completionUpdate = query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('update moderation_run'),
    );
    const completionUpdateValues =
      ((completionUpdate as unknown as unknown[] | undefined)?.[1] as
        | unknown[]
        | undefined) ?? [];

    expect(completionUpdateValues).toEqual(
      expect.arrayContaining([
        expect.any(String),
        'green',
        JSON.stringify(priorVisualSummary),
      ]),
    );
  });
});

function createClient(query: unknown) {
  return {
    query: query as PoolClient['query'],
    release: vi.fn(),
  } as unknown as PoolClient;
}

function createPool(client: PoolClient, query: unknown) {
  return {
    connect: vi.fn().mockResolvedValue(client),
    query: query as Pool['query'],
  } as unknown as Pool;
}
