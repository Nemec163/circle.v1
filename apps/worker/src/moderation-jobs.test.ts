import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';

import { loadWorkerEnv } from '@circle/config';

import {
  runModerationEnrichment,
  withRequestTimeout,
} from './moderation-jobs.js';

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

  it('recovers a stale running moderation run before starting fresh work', async () => {
    const staleRunId = '11111111-1111-4111-8111-111111111111';
    const query = createReadyModerationQuery([
      {
        id: staleRunId,
        started_at: '2000-01-01T00:00:00.000Z',
        status: 'running',
        transcript_summary_json: null,
        updated_at: '2000-01-01T00:00:00.000Z',
        visual_summary_json: {
          outcome: 'green',
          status: 'completed',
        },
      },
    ]);
    const client = createClient(query);
    const pool = createPool(client, query);
    const fetchImpl = createModerationFetch();

    const result = await runModerationEnrichment(
      createModerationEnv(),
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
    });

    const staleFailureUpdate = query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes("status = 'failed'") &&
        call[0].includes("and status = 'running'"),
    );
    const staleFailureValues =
      ((staleFailureUpdate as unknown as unknown[] | undefined)?.[1] as
        | unknown[]
        | undefined) ?? [];

    expect(staleFailureValues[0]).toBe(staleRunId);
    expect(JSON.parse(String(staleFailureValues[1]))).toEqual({
      hasAutomatedEvidence: false,
      reasons: ['stale_running_run_recovered'],
    });
    expect(
      query.mock.calls.some(
        (call) =>
          typeof call[0] === 'string' &&
          call[0].includes('insert into moderation_run'),
      ),
    ).toBe(true);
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

  it('reserves daily transcription spend before transcribing when under budget', async () => {
    const query = createReadyModerationQuery();
    const client = createClient(query);
    const pool = createPool(client, query);
    const fetchImpl = createModerationFetch();
    const spendCounter = {
      expire: vi.fn().mockResolvedValue(1),
      get: vi.fn().mockResolvedValue(null),
      incrby: vi.fn().mockResolvedValue(3_000),
    };

    const result = await runModerationEnrichment(
      createModerationEnv(),
      pool,
      {
        reason: 'asset_ready',
        uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      },
      {
        fetchImpl,
        transcriptionSpendCounter: spendCounter,
      },
    );

    const spendKey = spendCounter.incrby.mock.calls[0]?.[0];

    expect(result).toMatchObject({
      moderationOutcome: 'green',
      outcome: 'completed',
    });
    expect(spendKey).toMatch(
      /^moderation:transcription-spend:\d{4}-\d{2}-\d{2}$/,
    );
    expect(spendCounter.get).toHaveBeenCalledWith(spendKey);
    expect(spendCounter.incrby).toHaveBeenCalledWith(spendKey, 3_000);
    expect(spendCounter.expire).toHaveBeenCalledWith(spendKey, 172_800);
    expect(fetchUrlCallCount(fetchImpl, '/v1/audio/transcriptions')).toBe(1);

    const transcriptSummary = getCompletedTranscriptSummary(query);
    expect(transcriptSummary).toMatchObject({
      reasons: ['transcript_clear'],
      status: 'completed',
      transcript: 'hello circle',
    });
  });

  it('skips transcription when the daily spend guard is exhausted while visual moderation still runs', async () => {
    const query = createReadyModerationQuery();
    const client = createClient(query);
    const pool = createPool(client, query);
    const fetchImpl = createModerationFetch();
    const spendCounter = {
      expire: vi.fn().mockResolvedValue(1),
      get: vi.fn().mockResolvedValue(String(25 * 1_000_000)),
      incrby: vi.fn().mockResolvedValue(25 * 1_000_000 + 3_000),
    };

    const result = await runModerationEnrichment(
      createModerationEnv(),
      pool,
      {
        reason: 'asset_ready',
        uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      },
      {
        fetchImpl,
        transcriptionSpendCounter: spendCounter,
      },
    );

    expect(result).toMatchObject({
      moderationOutcome: 'gray',
      outcome: 'completed',
    });
    expect(spendCounter.incrby).toHaveBeenCalledWith(
      expect.stringMatching(/^moderation:transcription-spend:/),
      3_000,
    );
    expect(fetchUrlCallCount(fetchImpl, '/v1/audio/transcriptions')).toBe(0);
    expect(fetchUrlCallCount(fetchImpl, '/v1/moderations')).toBeGreaterThan(0);

    const transcriptSummary = getCompletedTranscriptSummary(query);
    expect(transcriptSummary).toMatchObject({
      reasons: ['transcript_daily_budget_exhausted'],
      status: 'skipped',
      transcript: null,
      vendor: 'none',
    });
  });

  it('runs transcription fail-open when no spend counter is injected', async () => {
    const query = createReadyModerationQuery();
    const client = createClient(query);
    const pool = createPool(client, query);
    const fetchImpl = createModerationFetch();

    const result = await runModerationEnrichment(
      createModerationEnv(),
      pool,
      {
        reason: 'asset_ready',
        uploadId: '6988d796-b561-4f5c-bd27-768e5f992dd4',
      },
      {
        fetchImpl,
      },
    );

    expect(result).toMatchObject({
      moderationOutcome: 'green',
      outcome: 'completed',
    });
    expect(fetchUrlCallCount(fetchImpl, '/v1/audio/transcriptions')).toBe(1);
  });
});

describe('withRequestTimeout', () => {
  it('aborts a fetch that does not settle before the timeout', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;

          if (!signal) {
            reject(new Error('Missing timeout signal.'));
            return;
          }

          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          });
        }),
    );

    await expect(
      withRequestTimeout(fetchImpl, 5)('https://example.test/slow'),
    ).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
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

function createModerationEnv() {
  return {
    ...baseEnv,
    MUX_TOKEN_ID: 'mux-token-id',
    MUX_TOKEN_SECRET: 'mux-token-secret',
    RUNTIME_MODERATION_MAX_FRAMES_PER_UPLOAD: 1,
    WORKER_MODERATION_TRANSCRIPTION_COST_ESTIMATE_USD: 0.003,
  };
}

function createReadyModerationQuery(
  previousRunRows: Array<Record<string, unknown>> = [],
) {
  return vi.fn(async (sql: string) => {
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
      return { rows: previousRunRows } as never;
    }

    throw new Error(`Unexpected query: ${String(sql)}`);
  });
}

function createModerationFetch() {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);

    if (url.includes('api.mux.com/video/v1/assets/asset-1')) {
      return Response.json({
        data: {
          duration: 15,
          static_renditions: {
            files: [
              {
                name: 'audio.m4a',
                resolution: 'audio-only',
                status: 'ready',
              },
            ],
          },
          status: 'ready',
        },
      });
    }

    if (url.includes('storyboard.vtt')) {
      return new Response('', { status: 404 });
    }

    if (url.includes('stream.mux.com/playback-1/audio.m4a')) {
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: {
          'Content-Type': 'audio/mp4',
        },
        status: 200,
      });
    }

    if (url.includes('/v1/audio/transcriptions')) {
      return Response.json({
        text: 'hello circle',
      });
    }

    if (url.includes('/v1/moderations')) {
      return Response.json({
        results: [
          {
            categories: {},
            category_scores: {},
            flagged: false,
          },
        ],
      });
    }

    throw new Error(`Unexpected fetch: ${url}`);
  });
}

function fetchUrlCallCount(
  fetchImpl: ReturnType<typeof createModerationFetch>,
  part: string,
) {
  return fetchImpl.mock.calls.filter((call) => String(call[0]).includes(part))
    .length;
}

function getCompletedTranscriptSummary(query: ReturnType<typeof vi.fn>) {
  const completionUpdate = query.mock.calls.find(
    (call) =>
      typeof call[0] === 'string' &&
      call[0].includes('update moderation_run') &&
      call[0].includes('outcome = $2::moderation_outcome'),
  );
  const completionUpdateValues =
    ((completionUpdate as unknown as unknown[] | undefined)?.[1] as
      | unknown[]
      | undefined) ?? [];

  return JSON.parse(String(completionUpdateValues[3])) as Record<
    string,
    unknown
  >;
}
