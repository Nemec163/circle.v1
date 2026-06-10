import { randomUUID } from 'node:crypto';

import type { ModerationEnrichmentJobData, WorkerEnv } from '@circle/config';
import type { Pool } from 'pg';

import {
  aggregateTranscriptModeration,
  aggregateVisualModeration,
  AUTO_MODERATION_ESCALATION_VENDOR,
  AUTO_MODERATION_POLICY_VERSION,
  AUTO_MODERATION_PRIMARY_VENDOR,
  buildModerationFrameTimes,
  combineModerationSummaries,
  selectDistributedFrameTimes,
} from '@circle/shared/auto-moderation';
import {
  moderateWithOpenAI,
  transcribeAudioWithOpenAI,
} from '@circle/shared/openai-safety';
import {
  type PgClient,
  withTransaction,
} from '@circle/shared/upload-persistence';

type AutoPublishCalibrationGate = {
  completedRuns: number;
  greenDecisions: number;
  greenOverturnRate: number | null;
  ready: boolean;
};

type ModerationRuntimeSettings = {
  autoPublishCalibrationGate: AutoPublishCalibrationGate;
  autoPublishGreenEnabled: boolean;
  dailySpendGuardUsd: number;
  escalationVendor: string;
  maxFramesPerUpload: number;
  moderationEnabled: boolean;
  preflightEnabled: boolean;
  primaryVendor: string;
  shadowPublishMode: string;
  transcriptEnabled: boolean;
};

type ModerationCandidateRow = {
  device_session_id: string | null;
  duration_seconds: number | null;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  upload_id: string;
  upload_status:
    | 'client_complete'
    | 'created'
    | 'expired'
    | 'failed'
    | 'processing'
    | 'ready'
    | 'uploading';
  user_profile_id: string | null;
  video_asset_id: string;
  visibility_state:
    | 'banned'
    | 'deleted'
    | 'eligible'
    | 'hidden'
    | 'shadow'
    | null;
};

type RuntimeConfigRow = {
  value: Record<string, unknown>;
};

type AutoPublishCalibrationRow = {
  green_decisions: string | null;
  green_overturns: string | null;
  total_runs: string | null;
};

type MuxPlaybackId = {
  id?: string;
  policy?: string;
};

type MuxStaticRendition = {
  name?: string;
  resolution?: string;
  status?: string;
};

type MuxAsset = {
  duration?: number;
  playback_ids?: MuxPlaybackId[];
  static_renditions?: {
    files?: MuxStaticRendition[];
    status?: string;
  };
  status?: string;
};

type PreviousModerationRunRow = {
  id: string | null;
  started_at: string | null;
  status: 'completed' | 'failed' | 'queued' | 'running' | null;
  transcript_summary_json: Record<string, unknown> | null;
  updated_at: string | null;
  visual_summary_json: Record<string, unknown> | null;
};

type StartedModerationRun = {
  previousRun: PreviousModerationRunRow | null;
  runId: string | null;
  row: ModerationCandidateRow;
  state: 'already_running' | 'playback_missing' | 'started';
};

export type ModerationTranscriptionSpendCounter = {
  expire: (key: string, seconds: number) => Promise<unknown> | unknown;
  get: (key: string) => Promise<string | null> | string | null;
  incrby: (key: string, increment: number) => Promise<number> | number;
};

const MICRO_USD_PER_USD = 1_000_000;
const TRANSCRIPTION_SPEND_TTL_SECONDS = 48 * 60 * 60;
const TRANSCRIPTION_BUDGET_EXHAUSTED_REASON =
  'transcript_daily_budget_exhausted';
const DEFAULT_MODERATION_REQUEST_TIMEOUT_MS = 60_000;
const AUTO_PUBLISH_CALIBRATION_WINDOW_DAYS = 30;
const AUTO_PUBLISH_CALIBRATION_RUN_TARGET = 100;
const AUTO_PUBLISH_GREEN_OVERTURN_RATE_MAXIMUM = 0.05;

export async function runModerationEnrichment(
  env: WorkerEnv,
  pool: Pool,
  data: ModerationEnrichmentJobData,
  options: {
    fetchImpl?: typeof fetch;
    invalidateFeedInventory?: () => Promise<void>;
    transcriptionSpendCounter?: ModerationTranscriptionSpendCounter;
  } = {},
) {
  const fetchImpl = withRequestTimeout(
    options.fetchImpl ?? fetch,
    env.WORKER_MODERATION_REQUEST_TIMEOUT_MS,
  );
  const settings = await loadModerationSettings(pool, env);
  const started = await withTransaction(pool, async (client) => {
    const row = await selectModerationCandidate(client, data.uploadId);

    if (!row || row.upload_status !== 'ready') {
      return null;
    }

    const previousRun = await selectLatestModerationRun(client, data.uploadId);
    const timestamp = new Date().toISOString();
    const staleRunningRunId =
      previousRun?.status === 'running' &&
      isStaleRunningModerationRun(
        previousRun,
        env.WORKER_MODERATION_JOB_TIMEOUT_MS,
      )
        ? previousRun.id
        : null;

    if (staleRunningRunId) {
      await markStaleModerationRunFailed(client, staleRunningRunId, timestamp);
    }

    if (previousRun?.status === 'running' && !staleRunningRunId) {
      return {
        previousRun,
        row,
        runId: null,
        state: 'already_running',
      } satisfies StartedModerationRun;
    }

    const runId = randomUUID();
    const vendorVersions = JSON.stringify({
      escalationVendor:
        settings.escalationVendor || AUTO_MODERATION_ESCALATION_VENDOR,
      imageModel: 'omni-moderation-latest',
      primaryVendor: settings.primaryVendor || AUTO_MODERATION_PRIMARY_VENDOR,
      transcriptionModel: 'gpt-4o-mini-transcribe',
    });

    if (!row.mux_playback_id) {
      await client.query(
        `
          insert into moderation_run (
            id,
            video_asset_id,
            upload_intent_id,
            policy_version,
            status,
            risk_summary_json,
            vendor_versions_json,
            started_at,
            completed_at,
            created_at,
            updated_at
          )
          values (
            $1::uuid,
            $2::uuid,
            $3::uuid,
            $4,
            'failed',
            $5::jsonb,
            $6::jsonb,
            $7::timestamptz,
            $7::timestamptz,
            $7::timestamptz,
            $7::timestamptz
          )
        `,
        [
          runId,
          row.video_asset_id,
          row.upload_id,
          AUTO_MODERATION_POLICY_VERSION,
          JSON.stringify({
            hasAutomatedEvidence: false,
            reasons: ['mux_playback_unavailable'],
          }),
          vendorVersions,
          timestamp,
        ],
      );

      return {
        previousRun,
        row,
        runId,
        state: 'playback_missing',
      } satisfies StartedModerationRun;
    }

    await client.query(
      `
        insert into moderation_run (
          id,
          video_asset_id,
          upload_intent_id,
          policy_version,
          status,
          vendor_versions_json,
          started_at,
          created_at,
          updated_at
        )
        values (
          $1::uuid,
          $2::uuid,
          $3::uuid,
          $4,
          'running',
          $5::jsonb,
          $6::timestamptz,
          $6::timestamptz,
          $6::timestamptz
        )
      `,
      [
        runId,
        row.video_asset_id,
        row.upload_id,
        AUTO_MODERATION_POLICY_VERSION,
        vendorVersions,
        timestamp,
      ],
    );

    return {
      previousRun: staleRunningRunId ? null : previousRun,
      row,
      runId,
      state: 'started',
    } satisfies StartedModerationRun;
  });

  if (!started) {
    return {
      outcome: 'missing_or_not_ready',
      uploadId: data.uploadId,
    };
  }

  if (started.state === 'already_running') {
    return {
      outcome: 'already_running',
      uploadId: data.uploadId,
    };
  }

  if (started.state === 'playback_missing') {
    return {
      outcome: 'playback_unavailable',
      uploadId: data.uploadId,
    };
  }

  try {
    const muxAsset =
      env.MUX_TOKEN_ID && env.MUX_TOKEN_SECRET && started.row.mux_asset_id
        ? await fetchMuxAsset(env, started.row.mux_asset_id, fetchImpl)
        : null;
    const durationSeconds = normalizeDurationSeconds(
      started.row.duration_seconds ?? muxAsset?.duration ?? 15,
    );
    const visualSummary = settings.moderationEnabled
      ? await buildVisualSummary({
          env,
          fetchImpl,
          maxFramesPerUpload: settings.maxFramesPerUpload,
          playbackId: started.row.mux_playback_id!,
          previousRun: started.previousRun,
          reason: data.reason,
          durationSeconds,
        })
      : aggregateVisualModeration({
          frames: [],
          reviewedAt: null,
          vendor: 'none',
        });
    const transcriptSummary = settings.moderationEnabled
      ? await buildTranscriptSummary({
          env,
          fetchImpl,
          muxAsset,
          playbackId: started.row.mux_playback_id!,
          settings,
          spendCounter: options.transcriptionSpendCounter,
        })
      : aggregateTranscriptModeration({
          disabled: true,
        });
    const riskSummary = combineModerationSummaries({
      transcript: transcriptSummary,
      visual: visualSummary,
    });

    await withTransaction(pool, async (client) => {
      const timestamp = new Date().toISOString();

      await client.query(
        `
          update moderation_run
          set
            status = 'completed',
            outcome = $2::moderation_outcome,
            visual_summary_json = $3::jsonb,
            transcript_summary_json = $4::jsonb,
            risk_summary_json = $5::jsonb,
            completed_at = $6::timestamptz,
            updated_at = $6::timestamptz
          where id = $1::uuid
        `,
        [
          started.runId,
          riskSummary.outcome,
          JSON.stringify(visualSummary),
          JSON.stringify(transcriptSummary),
          JSON.stringify(riskSummary),
          timestamp,
        ],
      );
      await client.query(
        `
          update video_asset
          set
            auto_moderation_outcome = $2::moderation_outcome,
            auto_moderation_completed_at = $3::timestamptz,
            updated_at = $3::timestamptz
          where id = $1::uuid
        `,
        [started.row.video_asset_id, riskSummary.outcome, timestamp],
      );

      if (
        shouldAutoPublish({
          riskOutcome: riskSummary.outcome,
          settings,
          transcriptStatus: transcriptSummary.status,
          visualStatus: visualSummary.status,
        })
      ) {
        await client.query(
          `
            update video_visibility
            set
              state = 'eligible',
              published_at = coalesce(published_at, $2::timestamptz),
              updated_at = $2::timestamptz
            where video_asset_id = $1::uuid
              and state = 'shadow'
          `,
          [started.row.video_asset_id, timestamp],
        );
        await client.query(
          `
            insert into moderation_audit_log (
              actor_id,
              target_entity_type,
              target_entity_id,
              action,
              metadata,
              created_at
            )
            values (
              'system:auto_moderation',
              'upload_intent',
              $1::uuid,
              'auto_publish_green',
              $2::jsonb,
              $3::timestamptz
            )
          `,
          [
            started.row.upload_id,
            JSON.stringify({
              autoPublishCalibration: {
                ...settings.autoPublishCalibrationGate,
                maxGreenOverturnRate: AUTO_PUBLISH_GREEN_OVERTURN_RATE_MAXIMUM,
                requiredRuns: AUTO_PUBLISH_CALIBRATION_RUN_TARGET,
                windowDays: AUTO_PUBLISH_CALIBRATION_WINDOW_DAYS,
              },
              outcome: riskSummary.outcome,
              policyVersion: AUTO_MODERATION_POLICY_VERSION,
            }),
            timestamp,
          ],
        );
        if (started.row.device_session_id) {
          await client.query(
            `
              insert into notification (
                device_session_id,
                user_profile_id,
                channel,
                kind,
                title,
                body,
                deep_link,
                dedupe_key,
                payload,
                created_at,
                updated_at
              )
              values (
                $1::uuid,
                $2::uuid,
                'in_app',
                'video_live',
                'Your circle is live',
                'Your upload is now visible in the feed.',
                $3,
                $4,
                $5::jsonb,
                $6::timestamptz,
                $6::timestamptz
              )
              on conflict (device_session_id, dedupe_key)
              do nothing
            `,
            [
              started.row.device_session_id,
              started.row.user_profile_id,
              `circle://upload/${started.row.upload_id}`,
              `video-live:${started.row.upload_id}`,
              JSON.stringify({
                dedupeKey: `video-live:${started.row.upload_id}`,
                uploadId: started.row.upload_id,
              }),
              timestamp,
            ],
          );
        }
      }
    });

    if (
      shouldAutoPublish({
        riskOutcome: riskSummary.outcome,
        settings,
        transcriptStatus: transcriptSummary.status,
        visualStatus: visualSummary.status,
      })
    ) {
      try {
        await options.invalidateFeedInventory?.();
      } catch (error) {
        console.warn(
          'Feed inventory invalidation failed after auto-publish.',
          error,
        );
      }
    }

    return {
      moderationOutcome: riskSummary.outcome,
      outcome: 'completed',
      uploadId: data.uploadId,
    };
  } catch (error) {
    await markModerationRunFailed(pool, started.runId, error);
    throw error;
  }
}

async function buildVisualSummary(params: {
  durationSeconds: number;
  env: WorkerEnv;
  fetchImpl: typeof fetch;
  maxFramesPerUpload: number;
  playbackId: string;
  previousRun: PreviousModerationRunRow | null;
  reason: ModerationEnrichmentJobData['reason'];
}) {
  if (!params.env.OPENAI_API_KEY) {
    return aggregateVisualModeration({
      frames: [],
      reviewedAt: null,
      vendor: 'none',
    });
  }

  const reusableVisualSummary =
    params.reason !== 'asset_ready'
      ? normalizeStoredVisualSummary(
          params.previousRun?.visual_summary_json ?? null,
        )
      : null;

  if (reusableVisualSummary) {
    return reusableVisualSummary;
  }

  const frameTimes = await loadFrameTimes(
    params.playbackId,
    params.durationSeconds,
    params.maxFramesPerUpload,
    params.fetchImpl,
  );
  const frames = await Promise.all(
    frameTimes.map(async (requestedTimeSeconds) => {
      const thumbnailUrl = buildThumbnailUrl(
        params.playbackId,
        requestedTimeSeconds,
      );
      const [result] = await moderateWithOpenAI(
        params.env.OPENAI_API_KEY,
        [
          {
            type: 'image_url',
            url: thumbnailUrl,
          },
        ],
        params.fetchImpl,
      );

      return {
        actualTimeSeconds: null,
        categories: result?.categories ?? [],
        requestedTimeSeconds,
        thumbnailUrl,
      };
    }),
  );

  return aggregateVisualModeration({
    frames,
    reviewedAt: new Date().toISOString(),
    vendor: 'openai',
  });
}

async function buildTranscriptSummary(params: {
  env: WorkerEnv;
  fetchImpl: typeof fetch;
  muxAsset: MuxAsset | null;
  playbackId: string;
  settings: ModerationRuntimeSettings;
  spendCounter?: ModerationTranscriptionSpendCounter;
}) {
  if (!params.settings.transcriptEnabled) {
    return aggregateTranscriptModeration({
      disabled: true,
    });
  }

  if (!params.env.OPENAI_API_KEY) {
    return aggregateTranscriptModeration({
      failed: true,
      reviewedAt: new Date().toISOString(),
      vendor: 'none',
    });
  }

  const audioFile = params.muxAsset?.static_renditions?.files?.find(
    (file) =>
      file.name === 'audio.m4a' ||
      (file.resolution === 'audio-only' && file.status === 'ready'),
  );

  if (!audioFile) {
    return aggregateTranscriptModeration({
      pending: true,
      vendor: 'openai',
    });
  }

  const audioUrl = `https://stream.mux.com/${params.playbackId}/${audioFile.name ?? 'audio.m4a'}`;
  const audioResponse = await params.fetchImpl(audioUrl);

  if (!audioResponse.ok) {
    return aggregateTranscriptModeration({
      failed: true,
      reviewedAt: new Date().toISOString(),
      vendor: 'openai',
    });
  }

  const spendReservation = await reserveTranscriptionSpend({
    costEstimateUsd:
      params.env.WORKER_MODERATION_TRANSCRIPTION_COST_ESTIMATE_USD,
    dailySpendGuardUsd: params.settings.dailySpendGuardUsd,
    spendCounter: params.spendCounter,
  });

  if (!spendReservation.allowed) {
    return aggregateTranscriptModeration({
      reviewedAt: new Date().toISOString(),
      skippedReason: TRANSCRIPTION_BUDGET_EXHAUSTED_REASON,
      vendor: 'none',
    });
  }

  const transcript = await transcribeAudioWithOpenAI(
    params.env.OPENAI_API_KEY,
    {
      audioBytes: Buffer.from(await audioResponse.arrayBuffer()),
      fileName: 'audio.m4a',
      mimeType: 'audio/mp4',
    },
    params.fetchImpl,
  );
  const [moderationResult] = await moderateWithOpenAI(
    params.env.OPENAI_API_KEY,
    [
      {
        text: transcript,
        type: 'text',
      },
    ],
    params.fetchImpl,
  );

  return aggregateTranscriptModeration({
    categories: moderationResult?.categories ?? [],
    reviewedAt: new Date().toISOString(),
    transcript,
    vendor: 'openai',
  });
}

async function loadFrameTimes(
  playbackId: string,
  durationSeconds: number,
  maxFramesPerUpload: number,
  fetchImpl: typeof fetch,
) {
  const storyboardTimes = await fetchStoryboardTimes(playbackId, fetchImpl);

  return storyboardTimes.length > 0
    ? selectDistributedFrameTimes(
        storyboardTimes,
        durationSeconds,
        maxFramesPerUpload,
      )
    : buildModerationFrameTimes(durationSeconds, maxFramesPerUpload);
}

async function fetchStoryboardTimes(
  playbackId: string,
  fetchImpl: typeof fetch,
) {
  try {
    const response = await fetchImpl(
      `https://image.mux.com/${playbackId}/storyboard.vtt`,
    );

    if (!response.ok) {
      return [];
    }

    return parseStoryboardVtt(await response.text());
  } catch {
    return [];
  }
}

function parseStoryboardVtt(vtt: string) {
  return [
    ...vtt.matchAll(
      /(\d{2}:\d{2}:\d{2}\.\d{3})\s+-->\s+(\d{2}:\d{2}:\d{2}\.\d{3})/g,
    ),
  ]
    .map((match) => {
      const start = parseCueTime(match[1] ?? '');
      const end = parseCueTime(match[2] ?? '');
      return Number.isFinite(start) && Number.isFinite(end)
        ? (start + end) / 2
        : null;
    })
    .filter((value): value is number => value !== null);
}

function parseCueTime(value: string) {
  const [hours, minutes, seconds] = value.split(':');

  return (
    Number(hours ?? 0) * 60 * 60 +
    Number(minutes ?? 0) * 60 +
    Number(seconds ?? 0)
  );
}

function buildThumbnailUrl(playbackId: string, requestedTimeSeconds: number) {
  return `https://image.mux.com/${playbackId}/thumbnail.jpg?width=640&time=${encodeURIComponent(requestedTimeSeconds.toFixed(3))}`;
}

export function withRequestTimeout(
  fetchImpl: typeof fetch,
  timeoutMs: number,
): typeof fetch {
  const normalizedTimeoutMs = normalizeTimeoutMs(
    timeoutMs,
    DEFAULT_MODERATION_REQUEST_TIMEOUT_MS,
  );

  return ((input, init) => {
    const timeoutSignal = AbortSignal.timeout(normalizedTimeoutMs);
    const signal = init?.signal
      ? AbortSignal.any([init.signal, timeoutSignal])
      : timeoutSignal;

    return fetchImpl(input, {
      ...init,
      signal,
    });
  }) satisfies typeof fetch;
}

async function reserveTranscriptionSpend(params: {
  costEstimateUsd: number;
  dailySpendGuardUsd: number;
  spendCounter?: ModerationTranscriptionSpendCounter;
}) {
  if (!params.spendCounter) {
    return { allowed: true } as const;
  }

  const estimateMicroUsd = toMicroUsdCeil(params.costEstimateUsd);

  if (estimateMicroUsd <= 0) {
    return { allowed: true } as const;
  }

  const guardMicroUsd = toMicroUsdFloor(params.dailySpendGuardUsd);
  const key = buildTranscriptionSpendKey();

  try {
    const priorValue = await params.spendCounter.get(key);
    const runningTotalMicroUsd = await params.spendCounter.incrby(
      key,
      estimateMicroUsd,
    );

    if (priorValue === null) {
      await params.spendCounter.expire(key, TRANSCRIPTION_SPEND_TTL_SECONDS);
    }

    if (guardMicroUsd <= 0 || runningTotalMicroUsd > guardMicroUsd) {
      return {
        allowed: false,
        key,
        runningTotalMicroUsd,
      } as const;
    }

    return {
      allowed: true,
      key,
      runningTotalMicroUsd,
    } as const;
  } catch (error) {
    console.warn(
      'Moderation transcription spend guard unavailable; proceeding fail-open.',
      error,
    );
    return { allowed: true } as const;
  }
}

function buildTranscriptionSpendKey(now: Date = new Date()) {
  return `moderation:transcription-spend:${now.toISOString().slice(0, 10)}`;
}

function toMicroUsdCeil(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  return Math.ceil(value * MICRO_USD_PER_USD);
}

function toMicroUsdFloor(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  return Math.floor(value * MICRO_USD_PER_USD);
}

function normalizeTimeoutMs(value: number, fallback: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }

  return Math.max(1, Math.round(value));
}

function isStaleRunningModerationRun(
  run: PreviousModerationRunRow,
  jobTimeoutMs: number,
) {
  if (!run.id) {
    return false;
  }

  const baseline = parseModerationRunTimestamp(
    run.started_at ?? run.updated_at,
  );

  if (baseline === null) {
    return false;
  }

  const staleAfterMs = normalizeTimeoutMs(jobTimeoutMs, 300_000) * 2;

  return Date.now() - baseline >= staleAfterMs;
}

function parseModerationRunTimestamp(value: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();

  return Number.isFinite(timestamp) ? timestamp : null;
}

async function loadModerationSettings(pool: Pool, env: WorkerEnv) {
  const base: Omit<ModerationRuntimeSettings, 'autoPublishCalibrationGate'> = {
    autoPublishGreenEnabled: env.RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED,
    dailySpendGuardUsd: env.RUNTIME_MODERATION_DAILY_SPEND_GUARD_USD,
    escalationVendor: env.RUNTIME_MODERATION_ESCALATION_VENDOR,
    maxFramesPerUpload: Math.max(
      1,
      Math.min(env.RUNTIME_MODERATION_MAX_FRAMES_PER_UPLOAD, 16),
    ),
    moderationEnabled: env.RUNTIME_MODERATION_ENABLED,
    preflightEnabled: env.RUNTIME_MODERATION_PREFLIGHT_ENABLED,
    primaryVendor: env.RUNTIME_MODERATION_PRIMARY_VENDOR,
    shadowPublishMode: 'manual',
    transcriptEnabled: env.RUNTIME_MODERATION_TRANSCRIPT_ENABLED,
  };
  const result = await pool.query<RuntimeConfigRow>(
    `
      select value
      from runtime_config
      where key = 'app.runtime'
      limit 1
    `,
  );
  const value = result.rows[0]?.value ?? {};

  const settings = {
    ...base,
    autoPublishGreenEnabled:
      typeof value.moderationAutoPublishGreenEnabled === 'boolean'
        ? value.moderationAutoPublishGreenEnabled
        : base.autoPublishGreenEnabled,
    dailySpendGuardUsd:
      typeof value.moderationDailySpendGuardUsd === 'number'
        ? value.moderationDailySpendGuardUsd
        : base.dailySpendGuardUsd,
    escalationVendor:
      typeof value.moderationEscalationVendor === 'string'
        ? value.moderationEscalationVendor
        : base.escalationVendor,
    maxFramesPerUpload:
      typeof value.moderationMaxFramesPerUpload === 'number'
        ? value.moderationMaxFramesPerUpload
        : base.maxFramesPerUpload,
    moderationEnabled:
      typeof value.moderationEnabled === 'boolean'
        ? value.moderationEnabled
        : base.moderationEnabled,
    preflightEnabled:
      typeof value.moderationPreflightEnabled === 'boolean'
        ? value.moderationPreflightEnabled
        : base.preflightEnabled,
    primaryVendor:
      typeof value.moderationPrimaryVendor === 'string'
        ? value.moderationPrimaryVendor
        : base.primaryVendor,
    transcriptEnabled:
      typeof value.moderationTranscriptEnabled === 'boolean'
        ? value.moderationTranscriptEnabled
        : base.transcriptEnabled,
  } satisfies Omit<ModerationRuntimeSettings, 'autoPublishCalibrationGate'>;

  return {
    ...settings,
    autoPublishCalibrationGate: settings.autoPublishGreenEnabled
      ? await loadAutoPublishCalibrationGate(pool)
      : buildAutoPublishCalibrationGate({
          completedRuns: 0,
          greenDecisions: 0,
          greenOverturns: 0,
        }),
  } satisfies ModerationRuntimeSettings;
}

async function loadAutoPublishCalibrationGate(pool: Pool) {
  const end = new Date();
  const start = new Date(
    end.getTime() - AUTO_PUBLISH_CALIBRATION_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  );
  const result = await pool.query<AutoPublishCalibrationRow>(
    `
      /* auto_publish_calibration_gate */
      with completed_window_runs as (
        select
          id,
          upload_intent_id,
          outcome,
          completed_at,
          created_at
        from moderation_run
        where status = 'completed'
          and outcome is not null
          and completed_at >= $1::timestamptz
          and completed_at <= $2::timestamptz
      ),
      latest_window_runs as (
        select
          upload_intent_id,
          outcome,
          completed_at
        from (
          select
            id,
            upload_intent_id,
            outcome,
            completed_at,
            row_number() over (
              partition by upload_intent_id
              order by completed_at desc, created_at desc, id desc
            ) as run_rank
          from completed_window_runs
        ) ranked_runs
        where run_rank = 1
      ),
      moderator_actions as (
        select
          target_entity_id,
          action,
          created_at
        from moderation_audit_log
        where target_entity_type = 'upload_intent'
          and action in ('approve', 'hide', 'reject')
          and created_at >= $1::timestamptz
          and created_at <= $2::timestamptz
      ),
      upload_decisions as (
        select
          lwr.upload_intent_id,
          lwr.outcome,
          bool_or(ma.action in ('approve', 'hide', 'reject')) as has_moderator_decision,
          bool_or(ma.action in ('hide', 'reject')) as has_hide_or_reject
        from latest_window_runs lwr
        left join moderator_actions ma
          on ma.target_entity_id = lwr.upload_intent_id::text
          and ma.created_at >= lwr.completed_at
        group by lwr.upload_intent_id, lwr.outcome
      )
      select
        (
          select count(*)::text
          from completed_window_runs
        ) as total_runs,
        count(*) filter (
          where outcome = 'green' and has_moderator_decision
        )::text as green_decisions,
        count(*) filter (
          where outcome = 'green' and has_hide_or_reject
        )::text as green_overturns
      from upload_decisions
    `,
    [start.toISOString(), end.toISOString()],
  );
  const row = result.rows[0];

  return buildAutoPublishCalibrationGate({
    completedRuns: normalizePostgresCount(row?.total_runs),
    greenDecisions: normalizePostgresCount(row?.green_decisions),
    greenOverturns: normalizePostgresCount(row?.green_overturns),
  });
}

function buildAutoPublishCalibrationGate(params: {
  completedRuns: number;
  greenDecisions: number;
  greenOverturns: number;
}): AutoPublishCalibrationGate {
  const greenOverturnRate =
    params.greenDecisions === 0
      ? null
      : params.greenOverturns / params.greenDecisions;

  return {
    completedRuns: params.completedRuns,
    greenDecisions: params.greenDecisions,
    greenOverturnRate,
    ready:
      params.completedRuns >= AUTO_PUBLISH_CALIBRATION_RUN_TARGET &&
      greenOverturnRate !== null &&
      greenOverturnRate <= AUTO_PUBLISH_GREEN_OVERTURN_RATE_MAXIMUM,
  };
}

function normalizePostgresCount(value: unknown) {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number.parseInt(value, 10)
        : 0;

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }

  return Math.floor(parsed);
}

async function selectModerationCandidate(client: PgClient, uploadId: string) {
  const result = await client.query<ModerationCandidateRow>(
    `
      select
        ui.id as upload_id,
        ui.device_session_id,
        ui.user_profile_id,
        ui.status as upload_status,
        va.id as video_asset_id,
        va.mux_asset_id,
        va.mux_playback_id,
        va.duration_seconds,
        vv.state as visibility_state
      from upload_intent ui
      inner join video_asset va on va.upload_intent_id = ui.id
      left join video_visibility vv on vv.video_asset_id = va.id
      where ui.id = $1::uuid
      limit 1
      for update of ui, va
    `,
    [uploadId],
  );

  return result.rows[0] ?? null;
}

async function selectLatestModerationRun(client: PgClient, uploadId: string) {
  const result = await client.query<PreviousModerationRunRow>(
    `
      select
        id,
        started_at,
        status,
        updated_at,
        visual_summary_json,
        transcript_summary_json
      from moderation_run
      where upload_intent_id = $1::uuid
      order by created_at desc
      limit 1
    `,
    [uploadId],
  );

  return result.rows[0] ?? null;
}

async function markStaleModerationRunFailed(
  client: PgClient,
  runId: string,
  timestamp: string,
) {
  await client.query(
    `
      update moderation_run
      set
        status = 'failed',
        risk_summary_json = $2::jsonb,
        completed_at = $3::timestamptz,
        updated_at = $3::timestamptz
      where id = $1::uuid
        and status = 'running'
    `,
    [
      runId,
      JSON.stringify({
        hasAutomatedEvidence: false,
        reasons: ['stale_running_run_recovered'],
      }),
      timestamp,
    ],
  );
}

async function markModerationRunFailed(
  pool: Pool,
  runId: string,
  error: unknown,
) {
  const errorMessage =
    error instanceof Error ? error.message : 'Moderation enrichment failed.';

  await pool.query(
    `
      update moderation_run
      set
        status = 'failed',
        risk_summary_json = $2::jsonb,
        completed_at = now(),
        updated_at = now()
      where id = $1::uuid
    `,
    [
      runId,
      JSON.stringify({
        hasAutomatedEvidence: false,
        reasons: ['worker_failed', errorMessage],
      }),
    ],
  );
}

function shouldAutoPublish(params: {
  riskOutcome: 'gray' | 'green' | 'red';
  settings: ModerationRuntimeSettings;
  transcriptStatus: 'completed' | 'disabled' | 'failed' | 'pending' | 'skipped';
  visualStatus: 'completed' | 'failed' | 'skipped';
}) {
  return (
    params.settings.autoPublishGreenEnabled &&
    params.settings.autoPublishCalibrationGate.ready &&
    params.riskOutcome === 'green' &&
    params.visualStatus === 'completed' &&
    params.settings.transcriptEnabled &&
    params.transcriptStatus === 'completed'
  );
}

function normalizeDurationSeconds(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 15;
  }

  return Math.max(value, 1);
}

function normalizeStoredVisualSummary(value: Record<string, unknown> | null) {
  if (!value || value.status !== 'completed') {
    return null;
  }

  const outcome = value.outcome;

  if (outcome !== 'green' && outcome !== 'gray' && outcome !== 'red') {
    return null;
  }

  const vendor = value.vendor === 'openai' ? 'openai' : 'none';

  return {
    evidenceFrames: normalizeStoredEvidenceFrames(value.evidenceFrames),
    flaggedFrameCount: normalizeNonNegativeInteger(value.flaggedFrameCount),
    outcome,
    reasons: normalizeStringArray(value.reasons),
    reviewedFrameCount: normalizeNonNegativeInteger(value.reviewedFrameCount),
    reviewedAt: typeof value.reviewedAt === 'string' ? value.reviewedAt : null,
    status: 'completed' as const,
    topLabels: normalizeStoredLabels(value.topLabels),
    vendor,
  } satisfies ReturnType<typeof aggregateVisualModeration>;
}

function normalizeStoredEvidenceFrames(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }

    const frame = entry as Record<string, unknown>;
    const thumbnailUrl =
      typeof frame.thumbnailUrl === 'string' ? frame.thumbnailUrl : null;

    if (!thumbnailUrl) {
      return [];
    }

    return [
      {
        actualTimeSeconds:
          typeof frame.actualTimeSeconds === 'number' &&
          Number.isFinite(frame.actualTimeSeconds)
            ? frame.actualTimeSeconds
            : null,
        labels: normalizeStoredLabels(frame.labels),
        requestedTimeSeconds:
          typeof frame.requestedTimeSeconds === 'number' &&
          Number.isFinite(frame.requestedTimeSeconds)
            ? frame.requestedTimeSeconds
            : 0,
        thumbnailUrl,
      },
    ];
  });
}

function normalizeStoredLabels(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }

    const label = entry as Record<string, unknown>;

    if (typeof label.key !== 'string') {
      return [];
    }

    return [
      {
        flagged: Boolean(label.flagged),
        key: label.key,
        score:
          typeof label.score === 'number' && Number.isFinite(label.score)
            ? Math.max(0, Math.min(label.score, 1))
            : 0,
      },
    ];
  });
}

function normalizeNonNegativeInteger(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.round(value));
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(
    (entry): entry is string =>
      typeof entry === 'string' && entry.trim().length > 0,
  );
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
