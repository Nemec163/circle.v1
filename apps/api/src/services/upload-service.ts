import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { buildRuntimeConfig, type ApiEnv } from '@circle/config';
import type {
  AutoModerationOutcome,
  ModerationAction,
  ModerationCalibrationRun,
  ModerationCalibrationRunList,
  ModerationQueue,
  ModerationQueueItem,
  ModerationStats,
  ModerationTranscriptStatus,
  ModerationUploadDetail,
  NotificationType,
  UploadIntent,
  UploadIntentCreateRequest,
  UploadList,
  UploadLifecycleStatus,
  UploadModerationStatus,
  UploadPreflightRequest,
  UploadPreflightResult,
  UploadStatus,
} from '@circle/contracts';
import {
  type PgClient,
  selectUploadLifecycleRow,
  selectUploadLifecycleRowsBySession,
  type UploadViewer,
  withTransaction,
  type UploadLifecycleRow,
} from '@circle/shared/upload-persistence';
import {
  insertNotificationRecord,
  type NotificationService,
} from './notification-service.js';
import type { RuntimeConfigService } from './runtime-config-service.js';
import type { SessionViewer } from './session-store.js';

const ACTIVE_UPLOAD_LIMIT = 3;
const DEFAULT_MODERATION_CALIBRATION_LIMIT = 25;
const DEFAULT_MODERATION_STATS_DAYS = 30;
const DEFAULT_MODERATION_QUEUE_LIMIT = 25;
const DIRECT_UPLOAD_TTL_MS = 5 * 60 * 1000;
const MAX_MODERATION_CALIBRATION_LIMIT = 100;
const MAX_MODERATION_STATS_DAYS = 90;
const MAX_MODERATION_QUEUE_LIMIT = 100;
const STUB_PROCESSING_DELAY_MS = 2_000;
const STUB_PLAYBACK_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const STUB_POSTER_URL =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';

type StoredUpload = {
  uploadId: string;
  sessionId: string;
  userProfileId: string | null;
  provider: 'mux' | 'stub';
  providerUploadId: string;
  providerAssetId: string | null;
  status: StoredUploadStatus;
  moderationStatus: UploadModerationStatus;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  clientCompletedAt: string | null;
  playbackUrl: string | null;
  posterUrl: string | null;
  failureCode: string | null;
  failureMessage: string | null;
};

type StoredUploadStatus = UploadLifecycleStatus | 'client_complete';

export type InMemoryModerationRunSeed = {
  completedAt: string | null;
  createdAt?: string | undefined;
  id?: string | undefined;
  outcome: AutoModerationOutcome | null;
  policyVersion?: string | null | undefined;
  riskSummaryJson?: Record<string, unknown> | null | undefined;
  status: 'completed' | 'failed' | 'queued' | 'running';
  transcriptSummaryJson?: Record<string, unknown> | null | undefined;
  uploadId: string;
  videoAssetId?: string | null | undefined;
};

export type InMemoryModerationAuditLogSeed = {
  action: string;
  actorId?: string | undefined;
  createdAt: string;
  metadata?: Record<string, unknown> | undefined;
  targetEntityId: string;
  targetEntityType: string;
};

type PersistedUploadRow = UploadLifecycleRow;

type ModerationQueueRow = {
  created_at: string;
  device_session_id: string | null;
  last_report_at: string | null;
  latest_report_reason: string | null;
  local_object_key: string | null;
  moderation_completed_at: string | null;
  moderation_outcome: AutoModerationOutcome | null;
  moderation_run_status: 'completed' | 'failed' | 'queued' | 'running' | null;
  mux_playback_id: string | null;
  policy_version: string | null;
  ready_at: string | null;
  report_count: string;
  risk_summary_json: Record<string, unknown> | null;
  sort_activity_at: string;
  sort_outcome_rank: string | number;
  sort_report_rank: string | number;
  transcript_summary_json: Record<string, unknown> | null;
  updated_at: string;
  upload_id: string;
  upload_status: PersistedUploadRow['upload_status'];
  visibility_state: NonNullable<PersistedUploadRow['visibility_state']>;
  visual_summary_json: Record<string, unknown> | null;
};

type ModerationDetailRow = ModerationQueueRow & {
  vendor_versions_json: Record<string, unknown> | null;
};

type ModerationCalibrationRunRow = {
  completed_at: string;
  decision_action: ModerationAction | null;
  decision_actor_id: string | null;
  decision_created_at: string | null;
  outcome: AutoModerationOutcome;
  policy_version: string | null;
  risk_summary_json: Record<string, unknown> | null;
  run_id: string;
  transcript_summary_json: Record<string, unknown> | null;
  upload_id: string;
  video_asset_id: string;
};

type ModerationQueueOutcomeFilter = AutoModerationOutcome | 'unscored';

type ListModerationCalibrationRunsOptions = {
  cursor?: string | undefined;
  days?: number | undefined;
  limit?: number | undefined;
};

type ListModerationQueueOptions = {
  cursor?: string | undefined;
  hasReports?: boolean | undefined;
  limit?: number | undefined;
  outcome?: ModerationQueueOutcomeFilter | undefined;
  search?: string | undefined;
  status?: UploadLifecycleStatus | undefined;
};

type ModerationStatsOptions = {
  days?: number | undefined;
};

type InMemoryModerationQueueMetadata = {
  autoOutcome?: AutoModerationOutcome | null | undefined;
  autoOutcomeUpdatedAt?: string | null | undefined;
  hasAutomatedEvidence?: boolean | undefined;
  lastReportAt?: string | null | undefined;
  latestReportReason?: string | null | undefined;
  latestRunStatus?: ModerationQueueItem['latestRunStatus'] | undefined;
  policyVersion?: string | null | undefined;
  reportCount?: number | undefined;
  riskReasons?: ModerationQueueItem['riskReasons'] | undefined;
  transcriptStatus?: ModerationQueueItem['transcriptStatus'] | undefined;
  visualLabels?: ModerationQueueItem['visualLabels'] | undefined;
};

type ModerationQueueCursor = {
  activityAt: string;
  outcomeRank: number;
  reportRank: number;
  uploadId: string;
};

type ModerationCalibrationCursor = {
  completedAt: string;
  runId: string;
};

export interface UploadService {
  acceptStubUpload(uploadId: string): Promise<boolean>;
  banSession(actorId: string, sessionId: string): Promise<boolean>;
  createUpload(
    viewer: SessionViewer,
    input?: UploadIntentCreateRequest,
  ): Promise<UploadIntent>;
  getUpload(
    viewer: SessionViewer,
    uploadId: string,
  ): Promise<UploadStatus | null>;
  getModerationUploadDetail(
    uploadId: string,
  ): Promise<ModerationUploadDetail | null>;
  getModerationStats(
    options?: ModerationStatsOptions,
  ): Promise<ModerationStats>;
  listModerationCalibrationRuns(
    options?: ListModerationCalibrationRunsOptions,
  ): Promise<ModerationCalibrationRunList>;
  listUploads(viewer: SessionViewer): Promise<UploadList>;
  listModerationQueue(
    options?: ListModerationQueueOptions,
  ): Promise<ModerationQueue>;
  markClientComplete(
    viewer: SessionViewer,
    uploadId: string,
  ): Promise<UploadStatus | null>;
  preflightUpload(
    viewer: SessionViewer,
    input: UploadPreflightRequest,
  ): Promise<UploadPreflightResult>;
  moderateUpload(
    actorId: string,
    uploadId: string,
    action: ModerationAction,
  ): Promise<ModerationQueueItem | null>;
  processMuxWebhook(event: MuxWebhookEvent): Promise<boolean>;
}

export class UploadServiceError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly retryable: boolean;

  constructor(
    code: string,
    message: string,
    statusCode: number,
    retryable = false,
  ) {
    super(message);
    this.name = 'UploadServiceError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

type UploadProviderResult = {
  provider: 'mux' | 'stub';
  providerUploadId: string;
  uploadUrl: string;
  expiresAt: string;
};

interface UploadProvider {
  cancelUpload?(providerUploadId: string): Promise<void>;
  createUpload(uploadId: string): Promise<UploadProviderResult>;
}

type MuxPlaybackId = {
  id?: string;
  policy?: string;
};

type MuxWebhookEvent = {
  type: string;
  data: {
    id?: string;
    upload_id?: string;
    passthrough?: string;
    duration?: number;
    resolution?: string;
    playback_ids?: MuxPlaybackId[];
    errors?: {
      type?: string;
      messages?: string[];
    };
  };
};

type UploadServiceOptions = {
  moderationAuditLogs?: InMemoryModerationAuditLogSeed[] | undefined;
  moderationQueueMetadata?: (
    uploadId: string,
  ) => InMemoryModerationQueueMetadata | null | undefined;
  moderationRuns?: InMemoryModerationRunSeed[] | undefined;
  now?: () => Date;
  notifications?: Pick<NotificationService, 'createForSession'>;
  onModerationTrigger?: (params: {
    reason: 'asset_ready' | 'audio_static_rendition_ready';
    uploadId: string;
  }) => Promise<void> | void;
  preflightEvaluator?: (
    input: UploadPreflightRequest,
  ) => Promise<UploadPreflightResult>;
  provider?: UploadProvider;
  runtimeConfig?: Pick<RuntimeConfigService, 'getConfig'>;
};

export function createUploadService(
  env: ApiEnv,
  options: UploadServiceOptions = {},
): UploadService {
  const uploadsById = new Map<string, StoredUpload>();
  const uploadsBySession = new Map<string, string[]>();
  const now = options.now ?? (() => new Date());
  const notifications = options.notifications ?? createNoopNotificationSink();
  const onModerationTrigger = options.onModerationTrigger ?? (() => undefined);
  const preflightEvaluator =
    options.preflightEvaluator ?? createManualAllowPreflightEvaluator();
  const provider = options.provider ?? createUploadProvider(env, now);
  const runtimeConfig = options.runtimeConfig;
  const moderationAuditLogs = options.moderationAuditLogs ?? [];
  const moderationRuns = options.moderationRuns ?? [];
  const moderationQueueMetadata =
    options.moderationQueueMetadata ?? (() => null);

  return {
    async acceptStubUpload(uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload) {
        return false;
      }

      const syncedUpload = syncUploadState(upload, now);
      await maybeCreateReadyNotification(
        notifications,
        syncedUpload.upload,
        syncedUpload.becameReady,
      );
      const nextUpload = syncedUpload.upload;

      if (nextUpload.provider !== 'stub' || nextUpload.status === 'failed') {
        return false;
      }

      if (
        nextUpload.status === 'waiting_for_upload' ||
        nextUpload.status === 'uploading'
      ) {
        const timestamp = now().toISOString();
        nextUpload.status = 'processing';
        nextUpload.clientCompletedAt ??= timestamp;
        nextUpload.updatedAt = timestamp;
        nextUpload.failureCode = null;
        nextUpload.failureMessage = null;
      }

      return true;
    },
    async banSession(_actorId, sessionId) {
      let banned = false;

      for (const upload of uploadsById.values()) {
        if (upload.sessionId !== sessionId) {
          continue;
        }

        upload.moderationStatus = 'rejected';
        upload.updatedAt = now().toISOString();
        banned = true;
      }

      return banned;
    },
    async createUpload(viewer, input) {
      const moderationConfig = await getModerationConfig(env, runtimeConfig);
      const ownerKey = getInMemoryOwnerKey(viewer);
      const sessionUploadIds = uploadsBySession.get(ownerKey) ?? [];
      const activeUploads = sessionUploadIds
        .map((uploadId) => uploadsById.get(uploadId))
        .filter((upload): upload is StoredUpload => Boolean(upload))
        .map((upload) => syncUploadState(upload, now).upload)
        .filter((upload) => isActiveUpload(upload.status));

      if (activeUploads.length >= ACTIVE_UPLOAD_LIMIT) {
        throw new UploadServiceError(
          'UPLOAD_QUOTA_EXCEEDED',
          'You already have too many active uploads. Please finish or retry an existing upload first.',
          429,
        );
      }

      await assertPreflightAllowed({
        config: moderationConfig,
        evaluate: preflightEvaluator,
        input: input?.preflight,
      });

      const uploadId = randomUUID();
      const providerUpload = await provider.createUpload(uploadId);
      const timestamp = now().toISOString();
      const storedUpload: StoredUpload = {
        uploadId,
        sessionId: viewer.sessionId,
        userProfileId: viewer.userProfileId ?? null,
        provider: providerUpload.provider,
        providerUploadId: providerUpload.providerUploadId,
        providerAssetId: null,
        status: 'waiting_for_upload',
        moderationStatus: 'under_review',
        expiresAt: providerUpload.expiresAt,
        createdAt: timestamp,
        updatedAt: timestamp,
        clientCompletedAt: null,
        playbackUrl: null,
        posterUrl: null,
        failureCode: null,
        failureMessage: null,
      };

      uploadsById.set(uploadId, storedUpload);
      uploadsBySession.set(ownerKey, [uploadId, ...sessionUploadIds]);

      return {
        uploadId,
        uploadUrl: providerUpload.uploadUrl,
        status: 'waiting_for_upload',
        maxDurationSeconds: env.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
        expiresAt: storedUpload.expiresAt,
      };
    },
    async getUpload(viewer, uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload || !matchesViewer(upload, viewer)) {
        return null;
      }

      const syncedUpload = syncUploadState(upload, now);
      await maybeCreateReadyNotification(
        notifications,
        syncedUpload.upload,
        syncedUpload.becameReady,
      );

      return toUploadStatus(syncedUpload.upload);
    },
    async getModerationUploadDetail(uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload) {
        return null;
      }

      return toInMemoryModerationUploadDetail(
        upload,
        moderationQueueMetadata(upload.uploadId),
      );
    },
    async getModerationStats(options = {}) {
      return buildInMemoryModerationStats({
        auditLogs: moderationAuditLogs,
        days: options.days,
        now: now(),
        runs: moderationRuns,
      });
    },
    async listModerationCalibrationRuns(options = {}) {
      return buildInMemoryModerationCalibrationRunList({
        auditLogs: moderationAuditLogs,
        cursor: options.cursor,
        days: options.days,
        limit: options.limit,
        now: now(),
        runs: moderationRuns,
      });
    },
    async listUploads(viewer) {
      const uploads: UploadStatus[] = [];

      for (const uploadId of uploadsBySession.get(
        getInMemoryOwnerKey(viewer),
      ) ?? []) {
        const upload = uploadsById.get(uploadId);

        if (!upload) {
          continue;
        }

        const syncedUpload = syncUploadState(upload, now);
        await maybeCreateReadyNotification(
          notifications,
          syncedUpload.upload,
          syncedUpload.becameReady,
        );
        uploads.push(toUploadStatus(syncedUpload.upload));
      }

      return {
        items: uploads,
      };
    },
    async listModerationQueue(options = {}) {
      const cursor = parseModerationQueueCursor(options.cursor);
      const limit = normalizeModerationQueueLimit(options.limit);
      const ordered = [...uploadsById.values()]
        .map((upload) => syncUploadState(upload, now).upload)
        .map((upload) =>
          toInMemoryModerationQueueItem(
            upload,
            moderationQueueMetadata(upload.uploadId),
          ),
        )
        .filter(matchesModerationQueueBase)
        .filter((item) => matchesModerationQueueFilters(item, options))
        .sort(compareModerationQueueItems)
        .filter((item) => isBeforeModerationQueueCursor(item, cursor));
      const page = ordered.slice(0, limit);

      return {
        items: page,
        nextCursor:
          ordered.length > limit
            ? encodeModerationQueueCursorFromItem(page[page.length - 1] ?? null)
            : null,
      };
    },
    async markClientComplete(viewer, uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload || !matchesViewer(upload, viewer)) {
        return null;
      }

      const syncedUpload = syncUploadState(upload, now);
      await maybeCreateReadyNotification(
        notifications,
        syncedUpload.upload,
        syncedUpload.becameReady,
      );
      const nextUpload = syncedUpload.upload;

      if (nextUpload.status === 'failed' || nextUpload.status === 'ready') {
        return toUploadStatus(nextUpload);
      }

      const timestamp = now().toISOString();
      if (nextUpload.status === 'waiting_for_upload') {
        nextUpload.status = 'client_complete';
      }

      nextUpload.clientCompletedAt ??= timestamp;
      nextUpload.updatedAt = timestamp;
      nextUpload.failureCode = null;
      nextUpload.failureMessage = null;

      const finalUpload = syncUploadState(nextUpload, now);
      await maybeCreateReadyNotification(
        notifications,
        finalUpload.upload,
        finalUpload.becameReady,
      );

      return toUploadStatus(finalUpload.upload);
    },
    async preflightUpload(_viewer, input) {
      return preflightEvaluator(input);
    },
    async moderateUpload(actorId, uploadId, action) {
      const upload = uploadsById.get(uploadId);

      if (!upload) {
        return null;
      }

      const syncedUpload = syncUploadState(upload, now).upload;

      if (action === 'approve' && syncedUpload.status !== 'ready') {
        throw new UploadServiceError(
          'UPLOAD_NOT_READY_FOR_PUBLICATION',
          'Only ready uploads can be published to the feed.',
          409,
        );
      }

      const timestamp = now().toISOString();
      const previousVisibilityState = mapModerationStatusToVisibilityState(
        syncedUpload.moderationStatus,
      );
      const nextVisibilityState = mapModerationActionToVisibilityState(action);
      syncedUpload.moderationStatus =
        action === 'approve' ? 'published' : 'rejected';
      syncedUpload.updatedAt = timestamp;
      moderationAuditLogs.push({
        action,
        actorId,
        createdAt: timestamp,
        metadata: {
          action,
          nextVisibilityState,
          previousVisibilityState,
        },
        targetEntityId: syncedUpload.uploadId,
        targetEntityType: 'upload_intent',
      });

      await notifications.createForSession(
        buildModerationNotificationInput(
          syncedUpload.sessionId,
          syncedUpload.uploadId,
          action,
          syncedUpload.userProfileId,
        ),
      );

      return toInMemoryModerationQueueItem(
        syncedUpload,
        moderationQueueMetadata(syncedUpload.uploadId),
      );
    },
    async processMuxWebhook(event) {
      const upload = resolveMuxUpload(event, uploadsById);

      if (!upload) {
        return false;
      }

      const timestamp = now().toISOString();
      upload.updatedAt = timestamp;

      if (event.data.id) {
        upload.providerAssetId = event.data.id;
      }

      if (event.type === 'video.asset.ready') {
        const playbackId = event.data.playback_ids?.find(
          (entry) => entry.policy === 'public' && entry.id,
        )?.id;

        upload.status = 'ready';
        upload.failureCode = null;
        upload.failureMessage = null;
        upload.playbackUrl = playbackId
          ? `https://stream.mux.com/${playbackId}.m3u8`
          : null;
        upload.posterUrl = playbackId
          ? `https://image.mux.com/${playbackId}/thumbnail.jpg?time=1`
          : null;
        await notifications.createForSession(
          buildReadyNotificationInput(
            upload.sessionId,
            upload.uploadId,
            upload.userProfileId,
          ),
        );
        await triggerModerationEnrichment(onModerationTrigger, {
          reason: 'asset_ready',
          uploadId: upload.uploadId,
        });
        return true;
      }

      if (
        event.type === 'video.asset.static_rendition.ready' &&
        event.data.resolution === 'audio-only'
      ) {
        await triggerModerationEnrichment(onModerationTrigger, {
          reason: 'audio_static_rendition_ready',
          uploadId: upload.uploadId,
        });
        return true;
      }

      if (event.type === 'video.asset.errored') {
        upload.status = 'failed';
        upload.failureCode = event.data.errors?.type ?? 'mux_asset_errored';
        upload.failureMessage =
          event.data.errors?.messages?.[0] ??
          'Mux could not finish processing the uploaded asset.';
        await notifications.createForSession(
          buildFailedNotificationInput(
            upload.sessionId,
            upload.uploadId,
            upload.failureMessage,
            upload.failureCode,
            upload.userProfileId,
          ),
        );
        return true;
      }

      if (event.type === 'video.asset.created') {
        upload.status = 'processing';
        upload.failureCode = null;
        upload.failureMessage = null;
        return true;
      }

      return false;
    },
  };
}

export function createPostgresUploadService(
  env: ApiEnv,
  pool: Pool,
  options: UploadServiceOptions = {},
): UploadService {
  const now = options.now ?? (() => new Date());
  const onModerationTrigger = options.onModerationTrigger ?? (() => undefined);
  const preflightEvaluator =
    options.preflightEvaluator ?? createManualAllowPreflightEvaluator();
  const provider = options.provider ?? createUploadProvider(env, now);
  const runtimeConfig = options.runtimeConfig;

  return {
    async acceptStubUpload(uploadId) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRow(client, uploadId);

        if (!row) {
          return false;
        }

        const upload = await syncPersistedUploadState(client, row, now);

        if (upload.provider !== 'stub' || upload.status === 'failed') {
          return false;
        }

        if (
          upload.status === 'waiting_for_upload' ||
          upload.status === 'uploading' ||
          upload.status === 'client_complete'
        ) {
          const timestamp = now().toISOString();
          await client.query(
            `
              update upload_intent
              set
                status = 'processing',
                client_completed_at = coalesce(client_completed_at, $2::timestamptz),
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
                status = 'processing',
                updated_at = $2::timestamptz
              where upload_intent_id = $1
            `,
            [uploadId, timestamp],
          );
        }

        return true;
      });
    },
    async banSession(actorId, sessionId) {
      return withTransaction(pool, async (client) => {
        const timestamp = now().toISOString();
        await client.query(
          `
            update video_visibility vv
            set
              state = 'banned',
              updated_at = $2::timestamptz
            from video_asset va
            where vv.video_asset_id = va.id
              and va.device_session_id = $1
              and vv.state <> 'deleted'
          `,
          [sessionId, timestamp],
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
            values ($1, 'device_session', $2, 'ban_session', $3::jsonb, $4::timestamptz)
          `,
          [
            actorId,
            sessionId,
            JSON.stringify({ action: 'ban_session', sessionId }),
            timestamp,
          ],
        );

        return true;
      });
    },
    async createUpload(viewer, input) {
      const moderationConfig = await getModerationConfig(env, runtimeConfig);
      await assertPreflightAllowed({
        config: moderationConfig,
        evaluate: preflightEvaluator,
        input: input?.preflight,
      });
      const uploadId = randomUUID();
      const videoAssetId = randomUUID();

      const providerUpload = await provider.createUpload(uploadId);
      const muxUploadId =
        providerUpload.provider === 'mux'
          ? providerUpload.providerUploadId
          : null;
      const localObjectKey =
        providerUpload.provider === 'stub'
          ? `stub:${providerUpload.providerUploadId}`
          : null;

      try {
        return await withTransaction(pool, async (client) => {
          await assertPersistedUploadQuotaInTransaction(client, viewer, now);
          const timestamp = now().toISOString();

          await client.query(
            `
              insert into upload_intent (
                id,
                device_session_id,
                user_profile_id,
                mux_upload_id,
                local_object_key,
                status,
                expires_at,
                created_at,
                updated_at
              )
              values (
                $1,
                $2,
                $3,
                $4,
                $5,
                'created',
                $6::timestamptz,
                $7::timestamptz,
                $7::timestamptz
              )
            `,
            [
              uploadId,
              viewer.sessionId,
              viewer.userProfileId ?? null,
              muxUploadId,
              localObjectKey,
              providerUpload.expiresAt,
              timestamp,
            ],
          );
          await client.query(
            `
              insert into video_asset (
                id,
                upload_intent_id,
                device_session_id,
                user_profile_id,
                status,
                created_at,
                updated_at
              )
              values (
                $1,
                $2,
                $3,
                $4,
                'created',
                $5::timestamptz,
                $5::timestamptz
              )
            `,
            [
              videoAssetId,
              uploadId,
              viewer.sessionId,
              viewer.userProfileId ?? null,
              timestamp,
            ],
          );
          await client.query(
            `
              insert into video_visibility (
                video_asset_id,
                state,
                created_at,
                updated_at
              )
              values (
                $1,
                'shadow',
                $2::timestamptz,
                $2::timestamptz
              )
            `,
            [videoAssetId, timestamp],
          );

          return {
            uploadId,
            uploadUrl: providerUpload.uploadUrl,
            status: 'waiting_for_upload',
            maxDurationSeconds: env.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
            expiresAt: providerUpload.expiresAt,
          };
        });
      } catch (error) {
        await cancelProviderUpload(provider, providerUpload, uploadId);
        throw error;
      }
    },
    async getUpload(viewer, uploadId) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRow(client, uploadId, viewer);

        if (!row) {
          return null;
        }

        return toUploadStatus(await syncPersistedUploadState(client, row, now));
      });
    },
    async getModerationUploadDetail(uploadId) {
      return withTransaction(pool, async (client) => {
        const row = await client.query<ModerationDetailRow>(
          `
            with report_summary as (
              select
                video_asset_id,
                count(*)::text as report_count,
                max(created_at) as last_report_at,
                (array_agg(reason order by created_at desc))[1] as latest_report_reason
              from report
              where status in ('open', 'reviewing')
              group by video_asset_id
            )
            select
              ui.id as upload_id,
              ui.device_session_id,
              ui.status as upload_status,
              coalesce(vv.state, 'shadow') as visibility_state,
              ui.created_at,
              ui.updated_at,
              rs.last_report_at,
              coalesce(rs.report_count, '0') as report_count,
              rs.latest_report_reason,
              va.mux_playback_id,
              ui.local_object_key,
              mr.status as moderation_run_status,
              mr.outcome as moderation_outcome,
              mr.policy_version,
              mr.completed_at as moderation_completed_at,
              mr.visual_summary_json,
              mr.transcript_summary_json,
              mr.risk_summary_json,
              mr.vendor_versions_json
            from upload_intent ui
            inner join video_asset va on va.upload_intent_id = ui.id
            left join video_visibility vv on vv.video_asset_id = va.id
            left join report_summary rs on rs.video_asset_id = va.id
            left join lateral (
              select
                status,
                outcome,
                policy_version,
                completed_at,
                visual_summary_json,
                transcript_summary_json,
                risk_summary_json,
                vendor_versions_json
              from moderation_run
              where upload_intent_id = ui.id
              order by created_at desc
              limit 1
            ) mr on true
            where ui.id = $1::uuid
            limit 1
          `,
          [uploadId],
        );
        const detail = row.rows[0];

        if (!detail) {
          return null;
        }

        return toPersistedModerationUploadDetail(detail);
      });
    },
    async getModerationStats(options = {}) {
      const window = buildModerationStatsWindow(now(), options.days);
      const runCounts = await pool.query<{
        outcome: AutoModerationOutcome;
        run_count: string;
      }>(
        `
          select
            outcome,
            count(*)::text as run_count
          from moderation_run
          where status = 'completed'
            and outcome is not null
            and completed_at >= $1::timestamptz
            and completed_at <= $2::timestamptz
          group by outcome
        `,
        [window.start.toISOString(), window.end.toISOString()],
      );
      const decisionCounts = await pool.query<{
        auto_published: string;
        decided_by_moderator: string;
        gray_approvals: string;
        green_decisions: string;
        green_overturns: string;
      }>(
        `
          with latest_window_runs as (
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
              from moderation_run
              where status = 'completed'
                and outcome is not null
                and completed_at >= $1::timestamptz
                and completed_at <= $2::timestamptz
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
              bool_or(ma.action in ('hide', 'reject')) as has_hide_or_reject,
              bool_or(ma.action = 'approve') as has_approve
            from latest_window_runs lwr
            left join moderator_actions ma
              on ma.target_entity_id = lwr.upload_intent_id::text
              and ma.created_at >= lwr.completed_at
            group by lwr.upload_intent_id, lwr.outcome
          )
          select
            count(*) filter (
              where has_moderator_decision
            )::text as decided_by_moderator,
            count(*) filter (
              where outcome = 'green' and has_moderator_decision
            )::text as green_decisions,
            count(*) filter (
              where outcome = 'green' and has_hide_or_reject
            )::text as green_overturns,
            count(*) filter (
              where outcome = 'gray' and has_approve
            )::text as gray_approvals,
            (
              select count(distinct target_entity_id)::text
              from moderation_audit_log
              where target_entity_type = 'upload_intent'
                and action = 'auto_publish_green'
                and created_at >= $1::timestamptz
                and created_at <= $2::timestamptz
            ) as auto_published
          from upload_decisions
        `,
        [window.start.toISOString(), window.end.toISOString()],
      );
      const runsByOutcome = createEmptyRunsByOutcome();

      for (const row of runCounts.rows) {
        runsByOutcome[row.outcome] = toNonNegativeCount(row.run_count);
      }

      const decisionRow = decisionCounts.rows[0];
      const greenDecisions = toNonNegativeCount(decisionRow?.green_decisions);
      const greenOverturns = toNonNegativeCount(decisionRow?.green_overturns);

      return {
        totalRuns: runsByOutcome.green + runsByOutcome.gray + runsByOutcome.red,
        runsByOutcome,
        decidedByModerator: toNonNegativeCount(
          decisionRow?.decided_by_moderator,
        ),
        greenDecisions,
        greenOverturns,
        greenOverturnRate:
          greenDecisions === 0 ? null : greenOverturns / greenDecisions,
        grayApprovals: toNonNegativeCount(decisionRow?.gray_approvals),
        autoPublished: toNonNegativeCount(decisionRow?.auto_published),
      };
    },
    async listModerationCalibrationRuns(options = {}) {
      return withTransaction(pool, async (client) => {
        const window = buildModerationStatsWindow(now(), options.days);
        const cursor = parseModerationCalibrationCursor(options.cursor);
        const limit = normalizeModerationCalibrationLimit(options.limit);
        const values: unknown[] = [];
        const pushValue = (value: unknown) => {
          values.push(value);

          return `$${values.length}`;
        };
        const windowStartParameter = pushValue(window.start.toISOString());
        const windowEndParameter = pushValue(window.end.toISOString());
        const cursorClause = buildModerationCalibrationCursorClause(
          cursor,
          pushValue,
        );
        const limitParameter = pushValue(limit + 1);
        const rows = await client.query<ModerationCalibrationRunRow>(
          `
            select
              mr.id as run_id,
              mr.upload_intent_id as upload_id,
              mr.video_asset_id,
              mr.completed_at,
              mr.outcome,
              mr.policy_version,
              mr.risk_summary_json,
              mr.transcript_summary_json,
              decision.action as decision_action,
              decision.actor_id as decision_actor_id,
              decision.created_at as decision_created_at
            from moderation_run mr
            left join lateral (
              select
                action,
                actor_id,
                created_at
              from moderation_audit_log
              where target_entity_type = 'upload_intent'
                and target_entity_id = mr.upload_intent_id::text
                and action in ('approve', 'hide', 'reject')
                and created_at >= mr.completed_at
                and created_at >= ${windowStartParameter}::timestamptz
                and created_at <= ${windowEndParameter}::timestamptz
              order by created_at desc, id desc
              limit 1
            ) decision on true
            where mr.status = 'completed'
              and mr.outcome is not null
              and mr.completed_at is not null
              and mr.completed_at >= ${windowStartParameter}::timestamptz
              and mr.completed_at <= ${windowEndParameter}::timestamptz
              ${cursorClause}
            order by mr.completed_at desc, mr.id desc
            limit ${limitParameter}
          `,
          values,
        );
        const page = rows.rows.slice(0, limit);

        return {
          items: page.map((row) => toPersistedModerationCalibrationRun(row)),
          nextCursor:
            rows.rows.length > limit
              ? encodeModerationCalibrationCursorFromRow(
                  page[page.length - 1] ?? null,
                )
              : null,
        };
      });
    },
    async listUploads(viewer) {
      return withTransaction(pool, async (client) => {
        await expirePersistedWaitingUploads(client, now, viewer);
        const rows = await selectUploadRowsBySession(client, viewer);
        const uploads: UploadStatus[] = [];

        for (const row of rows) {
          uploads.push(
            toUploadStatus(await syncPersistedUploadState(client, row, now)),
          );
        }

        return {
          items: uploads,
        };
      });
    },
    async listModerationQueue(options = {}) {
      return withTransaction(pool, async (client) => {
        const cursor = parseModerationQueueCursor(options.cursor);
        const limit = normalizeModerationQueueLimit(options.limit);
        const values: unknown[] = [];
        const pushValue = (value: unknown) => {
          values.push(value);

          return `$${values.length}`;
        };
        const limitParameter = pushValue(limit + 1);
        const outcomeClause = buildModerationQueueOutcomeClause(
          options.outcome,
          pushValue,
        );
        const hasReportsClause = buildModerationQueueHasReportsClause(
          options.hasReports,
        );
        const searchClause = buildModerationQueueSearchClause(
          options.search,
          pushValue,
        );
        const statusClause = buildModerationQueueStatusClause(
          options.status,
          pushValue,
        );
        const cursorClause = buildModerationQueueCursorClause(
          cursor,
          pushValue,
        );
        const rows = await client.query<ModerationQueueRow>(
          `
            with report_summary as (
              select
                video_asset_id,
                count(*)::text as report_count,
                max(created_at) as last_report_at,
                (array_agg(reason order by created_at desc))[1] as latest_report_reason
              from report
              where status in ('open', 'reviewing')
              group by video_asset_id
            ),
            queue_rows as (
              select
                ui.id as upload_id,
                ui.device_session_id,
                ui.status as upload_status,
                coalesce(vv.state, 'shadow') as visibility_state,
                ui.created_at,
                ui.updated_at,
                rs.last_report_at,
                coalesce(rs.report_count, '0') as report_count,
                rs.latest_report_reason,
                va.mux_playback_id,
                ui.local_object_key,
                va.ready_at,
                mr.outcome as moderation_outcome,
                mr.status as moderation_run_status,
                mr.policy_version,
                mr.completed_at as moderation_completed_at,
                mr.visual_summary_json,
                mr.transcript_summary_json,
                mr.risk_summary_json,
                case mr.outcome
                  when 'red' then 0
                  when 'gray' then 1
                  when 'green' then 2
                  else 3
                end as sort_outcome_rank,
                case when coalesce(rs.report_count, '0') <> '0' then 0 else 1 end as sort_report_rank,
                coalesce(rs.last_report_at, mr.completed_at, va.ready_at, ui.updated_at, ui.created_at) as sort_activity_at
              from upload_intent ui
              inner join video_asset va on va.upload_intent_id = ui.id
              left join video_visibility vv on vv.video_asset_id = va.id
              left join report_summary rs on rs.video_asset_id = va.id
              left join lateral (
                select
                  status,
                  outcome,
                  policy_version,
                  completed_at,
                  visual_summary_json,
                  transcript_summary_json,
                  risk_summary_json
                from moderation_run
                where upload_intent_id = ui.id
                order by created_at desc
                limit 1
              ) mr on true
              where (
                  ui.status in ('client_complete', 'processing', 'ready', 'failed')
                  or coalesce(rs.report_count, '0') <> '0'
                )
                ${outcomeClause}
                ${hasReportsClause}
                ${searchClause}
                ${statusClause}
            )
            select
              upload_id,
              device_session_id,
              upload_status,
              visibility_state,
              created_at,
              updated_at,
              last_report_at,
              report_count,
              latest_report_reason,
              mux_playback_id,
              local_object_key,
              ready_at,
              moderation_outcome,
              moderation_run_status,
              policy_version,
              moderation_completed_at,
              visual_summary_json,
              transcript_summary_json,
              risk_summary_json,
              sort_outcome_rank,
              sort_report_rank,
              sort_activity_at
            from queue_rows
            ${cursorClause}
            order by
              sort_outcome_rank,
              sort_report_rank,
              sort_activity_at desc,
              upload_id desc
            limit ${limitParameter}
          `,
          values,
        );
        const page = rows.rows.slice(0, limit);

        return {
          items: page.map((row) => toPersistedModerationQueueItem(row)),
          nextCursor:
            rows.rows.length > limit
              ? encodeModerationQueueCursorFromRow(
                  page[page.length - 1] ?? null,
                )
              : null,
        };
      });
    },
    async preflightUpload(_viewer, input) {
      return preflightEvaluator(input);
    },
    async markClientComplete(viewer, uploadId) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRow(client, uploadId, viewer);

        if (!row) {
          return null;
        }

        const upload = await syncPersistedUploadState(client, row, now);

        if (upload.status === 'failed' || upload.status === 'ready') {
          return toUploadStatus(upload);
        }

        const timestamp = now().toISOString();
        const nextStatus =
          upload.status === 'waiting_for_upload' ||
          upload.status === 'uploading'
            ? 'client_complete'
            : upload.status === 'client_complete'
              ? 'client_complete'
              : null;

        await client.query(
          `
            update upload_intent
            set
              client_completed_at = coalesce(client_completed_at, $2::timestamptz),
              status = coalesce($3::upload_intent_status, status),
              failure_code = null,
              failure_message = null,
              updated_at = $2::timestamptz
            where id = $1
          `,
          [uploadId, timestamp, nextStatus],
        );
        const nextRow = await selectUploadRow(client, uploadId, viewer);

        return nextRow
          ? toUploadStatus(await syncPersistedUploadState(client, nextRow, now))
          : null;
      });
    },
    async moderateUpload(actorId, uploadId, action) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRow(client, uploadId);

        if (!row) {
          return null;
        }

        if (action === 'approve' && row.upload_status !== 'ready') {
          throw new UploadServiceError(
            'UPLOAD_NOT_READY_FOR_PUBLICATION',
            'Only ready uploads can be published to the feed.',
            409,
          );
        }

        const timestamp = now().toISOString();
        const nextVisibilityState =
          mapModerationActionToVisibilityState(action);
        await client.query(
          `
            update video_visibility
            set
              state = $2::video_visibility_state,
              published_at = case when $2::video_visibility_state = 'eligible' then coalesce(published_at, $3::timestamptz) else published_at end,
              updated_at = $3::timestamptz
            where video_asset_id = $1
          `,
          [row.video_asset_id, nextVisibilityState, timestamp],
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
            values ($1, 'upload_intent', $2, $3, $4::jsonb, $5::timestamptz)
          `,
          [
            actorId,
            row.upload_id,
            action,
            JSON.stringify({
              action,
              nextVisibilityState,
              previousVisibilityState: row.visibility_state ?? 'shadow',
            }),
            timestamp,
          ],
        );

        if (row.device_session_id) {
          await insertNotificationRecord(
            client,
            buildModerationNotificationInput(
              row.device_session_id,
              row.upload_id,
              action,
              row.user_profile_id,
            ),
            now,
          );
        }

        const updatedRow = await selectUploadRow(client, uploadId);

        return updatedRow
          ? toModerationQueueItem({
              autoOutcome: null,
              autoOutcomeUpdatedAt: null,
              createdAt: updatedRow.upload_created_at,
              hasAutomatedEvidence: false,
              lastReportAt: null,
              latestRunStatus: null,
              latestReportReason: null,
              playbackUrl: updatedRow.mux_playback_id
                ? `https://stream.mux.com/${updatedRow.mux_playback_id}.m3u8`
                : updatedRow.local_object_key
                  ? STUB_PLAYBACK_URL
                  : null,
              policyVersion: null,
              posterUrl: updatedRow.mux_playback_id
                ? `https://image.mux.com/${updatedRow.mux_playback_id}/thumbnail.jpg?time=1`
                : updatedRow.local_object_key
                  ? STUB_POSTER_URL
                  : null,
              reportCount: 0,
              riskReasons: [],
              sessionId: updatedRow.device_session_id,
              status: mapPersistedStatus(updatedRow.upload_status),
              transcriptStatus: 'skipped',
              updatedAt: updatedRow.upload_updated_at,
              uploadId: updatedRow.upload_id,
              visibilityState: updatedRow.visibility_state ?? 'shadow',
              visualLabels: [],
            })
          : null;
      });
    },
    async processMuxWebhook(event) {
      const result = await withTransaction(pool, async (client) => {
        const row = await selectUploadRowForWebhook(client, event);

        if (!row) {
          return {
            accepted: false as const,
            trigger: null as null | {
              reason: 'asset_ready' | 'audio_static_rendition_ready';
              uploadId: string;
            },
          };
        }

        const timestamp = now().toISOString();

        if (event.type === 'video.asset.created') {
          await client.query(
            `
              update upload_intent
              set
                status = 'processing',
                updated_at = $2::timestamptz
              where id = $1
            `,
            [row.upload_id, timestamp],
          );
          await client.query(
            `
              update video_asset
              set
                status = 'processing',
                mux_asset_id = coalesce($2, mux_asset_id),
                updated_at = $3::timestamptz
              where upload_intent_id = $1
            `,
            [row.upload_id, event.data.id ?? null, timestamp],
          );
          return {
            accepted: true as const,
            trigger: null,
          };
        }

        if (event.type === 'video.asset.ready') {
          const playbackId = event.data.playback_ids?.find(
            (entry) => entry.policy === 'public' && entry.id,
          )?.id;
          const durationSeconds = normalizeDurationSeconds(event.data.duration);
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
                mux_asset_id = coalesce($2, mux_asset_id),
                mux_playback_id = coalesce($3, mux_playback_id),
                duration_seconds = coalesce($4, duration_seconds),
                ready_at = coalesce(ready_at, $5::timestamptz),
                updated_at = $5::timestamptz
              where upload_intent_id = $1
            `,
            [
              row.upload_id,
              event.data.id ?? null,
              playbackId ?? null,
              durationSeconds,
              timestamp,
            ],
          );
          if (row.device_session_id) {
            await insertNotificationRecord(
              client,
              buildReadyNotificationInput(
                row.device_session_id,
                row.upload_id,
                row.user_profile_id,
              ),
              now,
            );
          }
          return {
            accepted: true as const,
            trigger: {
              reason: 'asset_ready' as const,
              uploadId: row.upload_id,
            },
          };
        }

        if (
          event.type === 'video.asset.static_rendition.ready' &&
          event.data.resolution === 'audio-only'
        ) {
          return {
            accepted: true as const,
            trigger: {
              reason: 'audio_static_rendition_ready' as const,
              uploadId: row.upload_id,
            },
          };
        }

        if (event.type === 'video.asset.errored') {
          const failureCode = event.data.errors?.type ?? 'mux_asset_errored';
          const failureMessage =
            event.data.errors?.messages?.[0] ??
            'Mux could not finish processing the uploaded asset.';
          await client.query(
            `
              update upload_intent
              set
                status = 'failed',
                failure_code = $2,
                failure_message = $3,
                updated_at = $4::timestamptz
              where id = $1
            `,
            [row.upload_id, failureCode, failureMessage, timestamp],
          );
          await client.query(
            `
              update video_asset
              set
                status = 'failed',
                mux_asset_id = coalesce($2, mux_asset_id),
                updated_at = $3::timestamptz
              where upload_intent_id = $1
            `,
            [row.upload_id, event.data.id ?? null, timestamp],
          );
          if (row.device_session_id) {
            await insertNotificationRecord(
              client,
              buildFailedNotificationInput(
                row.device_session_id,
                row.upload_id,
                failureMessage,
                failureCode,
                row.user_profile_id,
              ),
              now,
            );
          }
          return {
            accepted: true as const,
            trigger: null,
          };
        }

        return {
          accepted: false as const,
          trigger: null,
        };
      });

      if (result.trigger) {
        await triggerModerationEnrichment(onModerationTrigger, result.trigger);
      }

      return result.accepted;
    },
  };
}

function createUploadProvider(env: ApiEnv, now: () => Date): UploadProvider {
  if (env.MUX_TOKEN_ID && env.MUX_TOKEN_SECRET) {
    return {
      async cancelUpload(providerUploadId) {
        await fetch(
          `https://api.mux.com/video/v1/uploads/${providerUploadId}/cancel`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Basic ${Buffer.from(
                `${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`,
              ).toString('base64')}`,
              'Content-Type': 'application/json',
            },
          },
        );
      },
      async createUpload(uploadId) {
        const response = await fetch('https://api.mux.com/video/v1/uploads', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(
              `${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`,
            ).toString('base64')}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            cors_origin: '*',
            new_asset_settings: {
              passthrough: uploadId,
              playback_policies: ['public'],
              static_renditions: [
                {
                  resolution: 'audio-only',
                },
              ],
              video_quality: 'basic',
            },
            timeout: 300,
          }),
        });

        if (!response.ok) {
          throw new UploadServiceError(
            'MUX_UPLOAD_CREATE_FAILED',
            'Could not create the direct upload grant.',
            502,
            true,
          );
        }

        const payload = (await response.json()) as {
          data?: { id?: string; url?: string; timeout?: number };
          id?: string;
          url?: string;
          timeout?: number;
        };
        const data = payload.data ?? payload;

        if (!data.id || !data.url) {
          throw new UploadServiceError(
            'MUX_UPLOAD_INVALID_RESPONSE',
            'Mux returned an incomplete direct upload response.',
            502,
            true,
          );
        }

        const timeoutSeconds = Number(data.timeout) || 300;

        return {
          provider: 'mux' as const,
          providerUploadId: data.id,
          uploadUrl: data.url,
          expiresAt: new Date(
            now().getTime() + timeoutSeconds * 1_000,
          ).toISOString(),
        };
      },
    };
  }

  if (env.NODE_ENV === 'production') {
    return {
      async createUpload() {
        throw new UploadServiceError(
          'UPLOADS_UNAVAILABLE',
          'Direct uploads are unavailable until Mux credentials are configured.',
          503,
          true,
        );
      },
    };
  }

  return {
    async cancelUpload() {},
    async createUpload(uploadId) {
      return {
        provider: 'stub',
        providerUploadId: uploadId,
        uploadUrl: `${env.API_BASE_URL.replace(/\/$/, '')}/v1/uploads/${uploadId}/stub-upload`,
        expiresAt: new Date(
          now().getTime() + DIRECT_UPLOAD_TTL_MS,
        ).toISOString(),
      };
    },
  };
}

async function assertPersistedUploadQuotaInTransaction(
  client: PgClient,
  viewer: SessionViewer,
  now: () => Date,
) {
  await expirePersistedWaitingUploads(client, now, {
    sessionId: viewer.sessionId,
    userProfileId: null,
  });

  const activeResult = await client.query<{ count: string }>(
    `
      select count(*)::text as count
      from upload_intent
      where device_session_id = $1
        and status in ('created', 'uploading', 'client_complete', 'processing')
    `,
    [viewer.sessionId],
  );
  const activeCount = Number(activeResult.rows[0]?.count ?? '0');

  if (activeCount >= ACTIVE_UPLOAD_LIMIT) {
    throw new UploadServiceError(
      'UPLOAD_QUOTA_EXCEEDED',
      'You already have too many active uploads. Please finish or retry an existing upload first.',
      429,
    );
  }
}

async function cancelProviderUpload(
  provider: UploadProvider,
  providerUpload: UploadProviderResult,
  uploadId: string,
) {
  if (!provider.cancelUpload) {
    return;
  }

  try {
    await provider.cancelUpload(providerUpload.providerUploadId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('[upload-cancel-provider-failed]', {
      uploadId,
      message,
    });
    // Persistence failure is already the primary error; reconciliation will
    // recover any provider-side upload that could not be cancelled immediately.
  }
}

function syncUploadState(
  upload: StoredUpload,
  now: () => Date,
): { becameReady: boolean; upload: StoredUpload } {
  const previousStatus = upload.status;

  if (
    upload.status === 'waiting_for_upload' &&
    new Date(upload.expiresAt).getTime() <= now().getTime()
  ) {
    upload.status = 'failed';
    upload.failureCode = 'upload_expired';
    upload.failureMessage =
      'This upload grant expired before the client finished the transfer.';
    upload.updatedAt = now().toISOString();
  }

  if (
    upload.provider === 'stub' &&
    upload.status === 'processing' &&
    upload.clientCompletedAt &&
    now().getTime() - new Date(upload.clientCompletedAt).getTime() >=
      STUB_PROCESSING_DELAY_MS
  ) {
    upload.status = 'ready';
    upload.playbackUrl = STUB_PLAYBACK_URL;
    upload.posterUrl = STUB_POSTER_URL;
    upload.updatedAt = now().toISOString();
  }

  return {
    upload,
    becameReady: previousStatus !== 'ready' && upload.status === 'ready',
  };
}

function resolveMuxUpload(
  event: MuxWebhookEvent,
  uploadsById: Map<string, StoredUpload>,
) {
  const eventUploadId = event.data.upload_id;
  const passthroughUploadId = event.data.passthrough;
  const eventAssetId = event.data.id;

  for (const upload of uploadsById.values()) {
    if (upload.provider !== 'mux') {
      continue;
    }

    if (
      (eventUploadId && upload.providerUploadId === eventUploadId) ||
      (passthroughUploadId && upload.uploadId === passthroughUploadId) ||
      (eventAssetId && upload.providerAssetId === eventAssetId)
    ) {
      return upload;
    }
  }

  return null;
}

function isActiveUpload(status: StoredUploadStatus) {
  return (
    status === 'waiting_for_upload' ||
    status === 'uploading' ||
    status === 'processing' ||
    status === 'client_complete'
  );
}

function getInMemoryOwnerKey(viewer: SessionViewer) {
  return viewer.userProfileId
    ? `user:${viewer.userProfileId}`
    : `session:${viewer.sessionId}`;
}

function matchesViewer(upload: StoredUpload, viewer: SessionViewer) {
  return viewer.userProfileId
    ? upload.userProfileId === viewer.userProfileId
    : upload.sessionId === viewer.sessionId;
}

function toUploadStatus(upload: StoredUpload): UploadStatus {
  return {
    uploadId: upload.uploadId,
    status: upload.status === 'client_complete' ? 'processing' : upload.status,
    moderationStatus: upload.moderationStatus,
    playbackUrl: upload.playbackUrl,
    posterUrl: upload.posterUrl,
    failureCode: upload.failureCode,
    failureMessage: upload.failureMessage,
    updatedAt: upload.updatedAt,
  };
}

function toInMemoryModerationQueueItem(
  upload: StoredUpload,
  metadata?: InMemoryModerationQueueMetadata | null,
) {
  return toModerationQueueItem({
    autoOutcome: metadata?.autoOutcome ?? null,
    autoOutcomeUpdatedAt: metadata?.autoOutcomeUpdatedAt ?? null,
    createdAt: upload.createdAt,
    hasAutomatedEvidence: metadata?.hasAutomatedEvidence ?? false,
    lastReportAt: metadata?.lastReportAt ?? null,
    latestRunStatus: metadata?.latestRunStatus ?? null,
    latestReportReason: metadata?.latestReportReason ?? null,
    playbackUrl: upload.playbackUrl,
    policyVersion: metadata?.policyVersion ?? null,
    posterUrl: upload.posterUrl,
    reportCount: metadata?.reportCount ?? 0,
    riskReasons: metadata?.riskReasons ?? [],
    sessionId: upload.sessionId,
    status: upload.status,
    transcriptStatus: metadata?.transcriptStatus ?? 'skipped',
    updatedAt: upload.updatedAt,
    uploadId: upload.uploadId,
    visibilityState: mapModerationStatusToVisibilityState(
      upload.moderationStatus,
    ),
    visualLabels: metadata?.visualLabels ?? [],
  });
}

function toInMemoryModerationUploadDetail(
  upload: StoredUpload,
  metadata?: InMemoryModerationQueueMetadata | null,
) {
  return toModerationUploadDetail({
    ...toInMemoryModerationQueueItem(upload, metadata),
    evidenceFrames: [],
    lastModerationCompletedAt: metadata?.autoOutcomeUpdatedAt ?? null,
    latestRunStatus: metadata?.latestRunStatus ?? null,
    primaryVendor: null,
    riskReasons: metadata?.riskReasons ?? [],
    transcriptFlags: [],
    transcriptStatus: metadata?.transcriptStatus ?? 'skipped',
    visualLabels: metadata?.visualLabels ?? [],
  });
}

function toModerationQueueItem(params: {
  autoOutcome: AutoModerationOutcome | null;
  autoOutcomeUpdatedAt: string | null;
  createdAt: string;
  hasAutomatedEvidence: boolean;
  lastReportAt: string | null;
  latestRunStatus: ModerationQueueItem['latestRunStatus'];
  latestReportReason: string | null;
  playbackUrl: string | null;
  policyVersion: string | null;
  posterUrl: string | null;
  reportCount: number;
  riskReasons: ModerationQueueItem['riskReasons'];
  sessionId: string | null;
  status: StoredUploadStatus;
  transcriptStatus: ModerationQueueItem['transcriptStatus'];
  updatedAt: string;
  uploadId: string;
  visibilityState: NonNullable<PersistedUploadRow['visibility_state']>;
  visualLabels: ModerationQueueItem['visualLabels'];
}): ModerationQueueItem {
  return {
    uploadId: params.uploadId,
    sessionId: params.sessionId,
    status: params.status === 'client_complete' ? 'processing' : params.status,
    moderationStatus: mapVisibilityToModerationStatus(params.visibilityState),
    visibilityState: params.visibilityState,
    createdAt: params.createdAt,
    updatedAt: params.updatedAt,
    lastReportAt: params.lastReportAt,
    reportCount: params.reportCount,
    latestReportReason: params.latestReportReason,
    playbackUrl: params.playbackUrl,
    posterUrl: params.posterUrl,
    autoOutcome: params.autoOutcome,
    autoOutcomeUpdatedAt: params.autoOutcomeUpdatedAt,
    hasAutomatedEvidence: params.hasAutomatedEvidence,
    policyVersion: params.policyVersion,
    latestRunStatus: params.latestRunStatus,
    riskReasons: params.riskReasons,
    transcriptStatus: params.transcriptStatus,
    visualLabels: params.visualLabels,
  };
}

function toPersistedModerationQueueItem(
  row: ModerationQueueRow,
): ModerationQueueItem {
  const riskSummary = row.risk_summary_json ?? {};
  const transcriptSummary = row.transcript_summary_json ?? {};
  const visualSummary = row.visual_summary_json ?? {};
  const playbackUrl = row.mux_playback_id
    ? `https://stream.mux.com/${row.mux_playback_id}.m3u8`
    : row.local_object_key
      ? STUB_PLAYBACK_URL
      : null;
  const posterUrl = row.mux_playback_id
    ? `https://image.mux.com/${row.mux_playback_id}/thumbnail.jpg?time=1`
    : row.local_object_key
      ? STUB_POSTER_URL
      : null;

  return toModerationQueueItem({
    autoOutcome: row.moderation_outcome,
    autoOutcomeUpdatedAt: row.moderation_completed_at,
    createdAt: row.created_at,
    hasAutomatedEvidence: hasAutomatedEvidence(riskSummary),
    lastReportAt: row.last_report_at,
    latestRunStatus: row.moderation_run_status,
    latestReportReason: row.latest_report_reason,
    playbackUrl,
    posterUrl,
    policyVersion: row.policy_version,
    reportCount: Number(row.report_count),
    riskReasons: normalizeRiskReasons(riskSummary),
    sessionId: row.device_session_id,
    status: mapPersistedStatus(row.upload_status),
    transcriptStatus: normalizeTranscriptStatus(transcriptSummary.status),
    updatedAt: row.updated_at,
    uploadId: row.upload_id,
    visibilityState: row.visibility_state,
    visualLabels: normalizeModerationLabels(visualSummary.topLabels),
  });
}

function toPersistedModerationUploadDetail(
  row: ModerationDetailRow,
): ModerationUploadDetail {
  const queueItem = toPersistedModerationQueueItem(row);
  const transcriptSummary = row.transcript_summary_json ?? {};
  const vendorVersions = row.vendor_versions_json ?? {};
  const visualSummary = row.visual_summary_json ?? {};

  return toModerationUploadDetail({
    ...queueItem,
    evidenceFrames: normalizeEvidenceFrames(visualSummary.evidenceFrames),
    lastModerationCompletedAt: row.moderation_completed_at,
    primaryVendor:
      typeof vendorVersions.primaryVendor === 'string'
        ? vendorVersions.primaryVendor
        : null,
    transcriptFlags: normalizeTranscriptFlags(transcriptSummary.flags),
  });
}

function toModerationUploadDetail(
  params: ModerationQueueItem & {
    evidenceFrames: ModerationUploadDetail['evidenceFrames'];
    lastModerationCompletedAt: string | null;
    primaryVendor: string | null;
    transcriptFlags: ModerationUploadDetail['transcriptFlags'];
  },
): ModerationUploadDetail {
  return {
    ...params,
  };
}

function toPersistedModerationCalibrationRun(
  row: ModerationCalibrationRunRow,
): ModerationCalibrationRun {
  return toModerationCalibrationRun({
    completedAt: row.completed_at,
    moderatorDecision: buildModerationCalibrationDecision({
      action: row.decision_action,
      actorId: row.decision_actor_id,
      decidedAt: row.decision_created_at,
    }),
    outcome: row.outcome,
    policyVersion: row.policy_version,
    riskSummary: row.risk_summary_json ?? {},
    runId: row.run_id,
    transcriptSummary: row.transcript_summary_json ?? {},
    uploadId: row.upload_id,
    videoAssetId: row.video_asset_id,
  });
}

function toModerationCalibrationRun(params: {
  completedAt: Date | string;
  moderatorDecision: ModerationCalibrationRun['moderatorDecision'];
  outcome: AutoModerationOutcome;
  policyVersion: string | null;
  riskSummary: Record<string, unknown>;
  runId: string;
  transcriptSummary: Record<string, unknown>;
  uploadId: string;
  videoAssetId: string | null;
}): ModerationCalibrationRun {
  const greenOverturned =
    params.outcome === 'green' && params.moderatorDecision
      ? params.moderatorDecision.action !== 'approve'
      : null;

  return {
    runId: params.runId,
    uploadId: params.uploadId,
    videoAssetId: params.videoAssetId,
    completedAt: toTimestampIsoString(params.completedAt),
    outcome: params.outcome,
    policyVersion: params.policyVersion,
    moderatorDecision: params.moderatorDecision,
    greenOverturned,
    riskReasons: normalizeRiskReasons(params.riskSummary),
    transcriptStatus: normalizeTranscriptStatus(
      params.transcriptSummary.status,
    ),
  };
}

function buildModerationCalibrationDecision(params: {
  action: ModerationAction | null;
  actorId: string | null;
  decidedAt: Date | string | null;
}): ModerationCalibrationRun['moderatorDecision'] {
  if (!params.action || !params.actorId || !params.decidedAt) {
    return null;
  }

  return {
    action: params.action,
    actorId: params.actorId,
    decidedAt: toTimestampIsoString(params.decidedAt),
  };
}

function buildInMemoryModerationCalibrationRunList(params: {
  auditLogs: InMemoryModerationAuditLogSeed[];
  cursor: string | undefined;
  days: number | undefined;
  limit: number | undefined;
  now: Date;
  runs: InMemoryModerationRunSeed[];
}): ModerationCalibrationRunList {
  const window = buildModerationStatsWindow(params.now, params.days);
  const cursor = parseModerationCalibrationCursor(params.cursor);
  const limit = normalizeModerationCalibrationLimit(params.limit);
  const moderatorActions = params.auditLogs.flatMap((log) => {
    const createdAt = parseDateOrNull(log.createdAt);

    if (
      log.targetEntityType !== 'upload_intent' ||
      !isModeratorDecisionAction(log.action) ||
      !createdAt ||
      !isWithinWindow(createdAt, window)
    ) {
      return [];
    }

    return [
      {
        action: log.action,
        actorId: log.actorId ?? 'unknown',
        createdAt,
        uploadId: log.targetEntityId,
      },
    ];
  });
  const ordered = params.runs
    .flatMap((run) => {
      const completedAt = parseDateOrNull(run.completedAt);

      if (
        run.status !== 'completed' ||
        !run.outcome ||
        !completedAt ||
        !isWithinWindow(completedAt, window)
      ) {
        return [];
      }

      const moderatorDecision = findLatestInMemoryModeratorDecision({
        actions: moderatorActions,
        completedAt,
        uploadId: run.uploadId,
      });

      return [
        toModerationCalibrationRun({
          completedAt,
          moderatorDecision,
          outcome: run.outcome,
          policyVersion: run.policyVersion ?? null,
          riskSummary: run.riskSummaryJson ?? {},
          runId: resolveInMemoryModerationRunId(run),
          transcriptSummary: run.transcriptSummaryJson ?? {},
          uploadId: run.uploadId,
          videoAssetId: run.videoAssetId ?? null,
        }),
      ];
    })
    .sort(compareModerationCalibrationRuns)
    .filter((run) => isBeforeModerationCalibrationCursor(run, cursor));
  const page = ordered.slice(0, limit);

  return {
    items: page,
    nextCursor:
      ordered.length > limit
        ? encodeModerationCalibrationCursorFromRun(
            page[page.length - 1] ?? null,
          )
        : null,
  };
}

function buildInMemoryModerationStats(params: {
  auditLogs: InMemoryModerationAuditLogSeed[];
  days: number | undefined;
  now: Date;
  runs: InMemoryModerationRunSeed[];
}): ModerationStats {
  const window = buildModerationStatsWindow(params.now, params.days);
  const runsByOutcome = createEmptyRunsByOutcome();
  const completedRuns = params.runs.flatMap((run) => {
    const completedAt = parseDateOrNull(run.completedAt);

    if (
      run.status !== 'completed' ||
      !run.outcome ||
      !completedAt ||
      !isWithinWindow(completedAt, window)
    ) {
      return [];
    }

    runsByOutcome[run.outcome] += 1;

    return [
      {
        ...run,
        completedAt,
        createdAt: parseDateOrNull(run.createdAt) ?? completedAt,
        id: run.id ?? '',
        outcome: run.outcome,
      },
    ];
  });
  const latestRunsByUpload = new Map<string, (typeof completedRuns)[number]>();

  for (const run of completedRuns) {
    const previous = latestRunsByUpload.get(run.uploadId);

    if (!previous || compareInMemoryModerationRuns(run, previous) > 0) {
      latestRunsByUpload.set(run.uploadId, run);
    }
  }

  const moderatorActions = params.auditLogs.flatMap((log) => {
    const createdAt = parseDateOrNull(log.createdAt);

    if (
      log.targetEntityType !== 'upload_intent' ||
      !isModeratorDecisionAction(log.action) ||
      !createdAt ||
      !isWithinWindow(createdAt, window)
    ) {
      return [];
    }

    return [
      {
        action: log.action as ModerationAction,
        createdAt,
        uploadId: log.targetEntityId,
      },
    ];
  });
  let decidedByModerator = 0;
  let greenDecisions = 0;
  let greenOverturns = 0;
  let grayApprovals = 0;

  for (const latestRun of latestRunsByUpload.values()) {
    const laterActions = moderatorActions.filter(
      (action) =>
        action.uploadId === latestRun.uploadId &&
        action.createdAt >= latestRun.completedAt,
    );
    const hasModeratorDecision = laterActions.length > 0;

    if (hasModeratorDecision) {
      decidedByModerator += 1;
    }

    if (latestRun.outcome === 'green' && hasModeratorDecision) {
      greenDecisions += 1;

      if (
        laterActions.some(
          (action) => action.action === 'hide' || action.action === 'reject',
        )
      ) {
        greenOverturns += 1;
      }
    }

    if (
      latestRun.outcome === 'gray' &&
      laterActions.some((action) => action.action === 'approve')
    ) {
      grayApprovals += 1;
    }
  }

  const autoPublishedUploadIds = new Set<string>();

  for (const log of params.auditLogs) {
    const createdAt = parseDateOrNull(log.createdAt);

    if (
      log.targetEntityType === 'upload_intent' &&
      log.action === 'auto_publish_green' &&
      createdAt &&
      isWithinWindow(createdAt, window)
    ) {
      autoPublishedUploadIds.add(log.targetEntityId);
    }
  }

  return {
    totalRuns: runsByOutcome.green + runsByOutcome.gray + runsByOutcome.red,
    runsByOutcome,
    decidedByModerator,
    greenDecisions,
    greenOverturns,
    greenOverturnRate:
      greenDecisions === 0 ? null : greenOverturns / greenDecisions,
    grayApprovals,
    autoPublished: autoPublishedUploadIds.size,
  };
}

function buildModerationStatsWindow(now: Date, days: number | undefined) {
  const requestedDays =
    typeof days === 'number' && Number.isFinite(days)
      ? Math.round(days)
      : DEFAULT_MODERATION_STATS_DAYS;
  const normalizedDays = Math.max(
    1,
    Math.min(MAX_MODERATION_STATS_DAYS, requestedDays),
  );
  const end = new Date(now);
  const start = new Date(end.getTime() - normalizedDays * 24 * 60 * 60 * 1000);

  return { end, start };
}

function findLatestInMemoryModeratorDecision(params: {
  actions: Array<{
    action: ModerationAction;
    actorId: string;
    createdAt: Date;
    uploadId: string;
  }>;
  completedAt: Date;
  uploadId: string;
}): ModerationCalibrationRun['moderatorDecision'] {
  let latest: {
    action: ModerationAction;
    actorId: string;
    createdAt: Date;
  } | null = null;

  for (const action of params.actions) {
    if (
      action.uploadId !== params.uploadId ||
      action.createdAt < params.completedAt
    ) {
      continue;
    }

    if (!latest || action.createdAt >= latest.createdAt) {
      latest = action;
    }
  }

  return buildModerationCalibrationDecision({
    action: latest?.action ?? null,
    actorId: latest?.actorId ?? null,
    decidedAt: latest?.createdAt ?? null,
  });
}

function resolveInMemoryModerationRunId(run: InMemoryModerationRunSeed) {
  if (isUuid(run.id)) {
    return run.id;
  }

  return run.uploadId;
}

function compareModerationCalibrationRuns(
  left: ModerationCalibrationRun,
  right: ModerationCalibrationRun,
) {
  return (
    right.completedAt.localeCompare(left.completedAt) ||
    right.runId.localeCompare(left.runId)
  );
}

function isBeforeModerationCalibrationCursor(
  item: ModerationCalibrationRun,
  cursor: ModerationCalibrationCursor | null,
) {
  if (!cursor) {
    return true;
  }

  if (item.completedAt !== cursor.completedAt) {
    return item.completedAt < cursor.completedAt;
  }

  return item.runId < cursor.runId;
}

function encodeModerationCalibrationCursorFromRun(
  run: ModerationCalibrationRun | null,
) {
  if (!run) {
    return null;
  }

  return encodeModerationCalibrationCursorValue({
    completedAt: run.completedAt,
    runId: run.runId,
  });
}

function encodeModerationCalibrationCursorFromRow(
  row: ModerationCalibrationRunRow | null,
) {
  if (!row) {
    return null;
  }

  return encodeModerationCalibrationCursorValue({
    completedAt: toTimestampIsoString(row.completed_at),
    runId: row.run_id,
  });
}

function encodeModerationCalibrationCursorValue(
  cursor: ModerationCalibrationCursor,
) {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function parseModerationCalibrationCursor(
  cursor: string | undefined,
): ModerationCalibrationCursor | null {
  if (!cursor) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as Partial<ModerationCalibrationCursor>;

    const completedAt = parsed.completedAt;
    const runId = parsed.runId;

    if (
      typeof completedAt === 'string' &&
      typeof runId === 'string' &&
      completedAt.length > 0 &&
      isUuid(runId) &&
      Number.isFinite(Date.parse(completedAt))
    ) {
      return {
        completedAt: new Date(completedAt).toISOString(),
        runId,
      };
    }
  } catch {
    // Fall through to typed API error below.
  }

  throw new UploadServiceError(
    'MODERATION_CALIBRATION_CURSOR_INVALID',
    'Moderation calibration cursor is invalid.',
    400,
  );
}

function createEmptyRunsByOutcome(): ModerationStats['runsByOutcome'] {
  return {
    green: 0,
    gray: 0,
    red: 0,
  };
}

function compareInMemoryModerationRuns(
  left: {
    completedAt: Date;
    createdAt: Date;
    id: string;
  },
  right: {
    completedAt: Date;
    createdAt: Date;
    id: string;
  },
) {
  return (
    left.completedAt.getTime() - right.completedAt.getTime() ||
    left.createdAt.getTime() - right.createdAt.getTime() ||
    left.id.localeCompare(right.id)
  );
}

function isModeratorDecisionAction(action: string): action is ModerationAction {
  return action === 'approve' || action === 'hide' || action === 'reject';
}

function isWithinWindow(
  value: Date,
  window: {
    end: Date;
    start: Date;
  },
) {
  return value >= window.start && value <= window.end;
}

function parseDateOrNull(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  return Number.isFinite(date.getTime()) ? date : null;
}

function toNonNegativeCount(value: string | number | null | undefined) {
  const count = Number(value ?? 0);

  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function normalizeModerationQueueLimit(limit: number | undefined) {
  if (!limit) {
    return DEFAULT_MODERATION_QUEUE_LIMIT;
  }

  return Math.max(1, Math.min(limit, MAX_MODERATION_QUEUE_LIMIT));
}

function normalizeModerationCalibrationLimit(limit: number | undefined) {
  if (!limit) {
    return DEFAULT_MODERATION_CALIBRATION_LIMIT;
  }

  return Math.max(1, Math.min(limit, MAX_MODERATION_CALIBRATION_LIMIT));
}

function matchesModerationQueueBase(item: ModerationQueueItem) {
  return (
    item.status === 'processing' ||
    item.status === 'ready' ||
    item.status === 'failed' ||
    item.reportCount > 0
  );
}

function matchesModerationQueueFilters(
  item: ModerationQueueItem,
  options: ListModerationQueueOptions,
) {
  if (options.outcome === 'unscored' && item.autoOutcome !== null) {
    return false;
  }

  if (
    options.outcome &&
    options.outcome !== 'unscored' &&
    item.autoOutcome !== options.outcome
  ) {
    return false;
  }

  if (
    options.hasReports !== undefined &&
    item.reportCount > 0 !== options.hasReports
  ) {
    return false;
  }

  const search = normalizeModerationQueueSearch(options.search);

  if (
    search &&
    !item.uploadId.toLowerCase().includes(search) &&
    !(item.sessionId?.toLowerCase().includes(search) ?? false)
  ) {
    return false;
  }

  if (options.status && item.status !== options.status) {
    return false;
  }

  return true;
}

function compareModerationQueueItems(
  left: ModerationQueueItem,
  right: ModerationQueueItem,
) {
  const leftKey = getModerationQueueSortKey(left);
  const rightKey = getModerationQueueSortKey(right);

  return (
    leftKey.outcomeRank - rightKey.outcomeRank ||
    leftKey.reportRank - rightKey.reportRank ||
    rightKey.activityAt.localeCompare(leftKey.activityAt) ||
    rightKey.uploadId.localeCompare(leftKey.uploadId)
  );
}

function isBeforeModerationQueueCursor(
  item: ModerationQueueItem,
  cursor: ModerationQueueCursor | null,
) {
  if (!cursor) {
    return true;
  }

  const key = getModerationQueueSortKey(item);

  if (key.outcomeRank !== cursor.outcomeRank) {
    return key.outcomeRank > cursor.outcomeRank;
  }

  if (key.reportRank !== cursor.reportRank) {
    return key.reportRank > cursor.reportRank;
  }

  if (key.activityAt !== cursor.activityAt) {
    return key.activityAt < cursor.activityAt;
  }

  return key.uploadId < cursor.uploadId;
}

function getModerationQueueSortKey(
  item: ModerationQueueItem,
): ModerationQueueCursor {
  return {
    activityAt:
      item.lastReportAt ?? item.autoOutcomeUpdatedAt ?? item.updatedAt,
    outcomeRank: getModerationOutcomeRank(item.autoOutcome),
    reportRank: item.reportCount > 0 ? 0 : 1,
    uploadId: item.uploadId,
  };
}

function getModerationOutcomeRank(outcome: AutoModerationOutcome | null) {
  switch (outcome) {
    case 'red':
      return 0;
    case 'gray':
      return 1;
    case 'green':
      return 2;
    case null:
      return 3;
  }
}

function encodeModerationQueueCursorFromItem(item: ModerationQueueItem | null) {
  if (!item) {
    return null;
  }

  return encodeModerationQueueCursorValue(getModerationQueueSortKey(item));
}

function encodeModerationQueueCursorFromRow(row: ModerationQueueRow | null) {
  if (!row) {
    return null;
  }

  return encodeModerationQueueCursorValue({
    activityAt: toTimestampIsoString(row.sort_activity_at),
    outcomeRank: Number(row.sort_outcome_rank),
    reportRank: Number(row.sort_report_rank),
    uploadId: row.upload_id,
  });
}

function encodeModerationQueueCursorValue(cursor: ModerationQueueCursor) {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function parseModerationQueueCursor(
  cursor: string | undefined,
): ModerationQueueCursor | null {
  if (!cursor) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as Partial<ModerationQueueCursor>;

    const activityAt = parsed.activityAt;
    const outcomeRank = parsed.outcomeRank;
    const reportRank = parsed.reportRank;
    const uploadId = parsed.uploadId;

    if (
      typeof activityAt === 'string' &&
      typeof outcomeRank === 'number' &&
      typeof reportRank === 'number' &&
      typeof uploadId === 'string' &&
      activityAt.length > 0 &&
      Number.isInteger(outcomeRank) &&
      Number.isInteger(reportRank) &&
      outcomeRank >= 0 &&
      outcomeRank <= 3 &&
      reportRank >= 0 &&
      reportRank <= 1 &&
      isUuid(uploadId) &&
      Number.isFinite(Date.parse(activityAt))
    ) {
      return {
        activityAt: new Date(activityAt).toISOString(),
        outcomeRank,
        reportRank,
        uploadId,
      };
    }
  } catch {
    // Fall through to typed API error below.
  }

  throw new UploadServiceError(
    'MODERATION_QUEUE_CURSOR_INVALID',
    'Moderation queue cursor is invalid.',
    400,
  );
}

function toTimestampIsoString(value: Date | string) {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

type PushSqlValue = (value: unknown) => string;

function buildModerationQueueOutcomeClause(
  outcome: ModerationQueueOutcomeFilter | undefined,
  pushValue: PushSqlValue,
) {
  if (!outcome) {
    return '';
  }

  if (outcome === 'unscored') {
    return 'and mr.outcome is null';
  }

  return `and mr.outcome = ${pushValue(outcome)}::moderation_outcome`;
}

function buildModerationQueueHasReportsClause(hasReports: boolean | undefined) {
  if (hasReports === undefined) {
    return '';
  }

  return hasReports
    ? "and coalesce(rs.report_count, '0') <> '0'"
    : "and coalesce(rs.report_count, '0') = '0'";
}

function buildModerationQueueSearchClause(
  search: string | undefined,
  pushValue: PushSqlValue,
) {
  const normalized = normalizeModerationQueueSearch(search);

  if (!normalized) {
    return '';
  }

  const searchParameter = pushValue(normalized);

  return `
    and (
      position(${searchParameter}::text in lower(ui.id::text)) > 0
      or position(${searchParameter}::text in lower(coalesce(ui.device_session_id::text, ''))) > 0
    )
  `;
}

function buildModerationQueueStatusClause(
  status: UploadLifecycleStatus | undefined,
  pushValue: PushSqlValue,
) {
  if (!status) {
    return '';
  }

  const persistedStatuses = mapModerationQueueStatusFilter(status);

  if (persistedStatuses.length === 1) {
    return `and ui.status = ${pushValue(
      persistedStatuses[0],
    )}::upload_intent_status`;
  }

  return `and ui.status = any(${pushValue(
    persistedStatuses,
  )}::upload_intent_status[])`;
}

function buildModerationQueueCursorClause(
  cursor: ModerationQueueCursor | null,
  pushValue: PushSqlValue,
) {
  if (!cursor) {
    return '';
  }

  const outcomeRankParameter = pushValue(cursor.outcomeRank);
  const reportRankParameter = pushValue(cursor.reportRank);
  const activityParameter = pushValue(cursor.activityAt);
  const uploadIdParameter = pushValue(cursor.uploadId);

  return `
    where (
      sort_outcome_rank > ${outcomeRankParameter}::int
      or (
        sort_outcome_rank = ${outcomeRankParameter}::int
        and sort_report_rank > ${reportRankParameter}::int
      )
      or (
        sort_outcome_rank = ${outcomeRankParameter}::int
        and sort_report_rank = ${reportRankParameter}::int
        and sort_activity_at < ${activityParameter}::timestamptz
      )
      or (
        sort_outcome_rank = ${outcomeRankParameter}::int
        and sort_report_rank = ${reportRankParameter}::int
        and sort_activity_at = ${activityParameter}::timestamptz
        and upload_id < ${uploadIdParameter}::uuid
      )
    )
  `;
}

function buildModerationCalibrationCursorClause(
  cursor: ModerationCalibrationCursor | null,
  pushValue: PushSqlValue,
) {
  if (!cursor) {
    return '';
  }

  const completedAtParameter = pushValue(cursor.completedAt);
  const runIdParameter = pushValue(cursor.runId);

  return `
    and (
      mr.completed_at < ${completedAtParameter}::timestamptz
      or (
        mr.completed_at = ${completedAtParameter}::timestamptz
        and mr.id < ${runIdParameter}::uuid
      )
    )
  `;
}

function mapModerationQueueStatusFilter(status: UploadLifecycleStatus) {
  switch (status) {
    case 'waiting_for_upload':
      return ['created'];
    case 'uploading':
      return ['uploading'];
    case 'processing':
      return ['client_complete', 'processing'];
    case 'ready':
      return ['ready'];
    case 'failed':
      return ['failed'];
  }
}

function normalizeModerationQueueSearch(search: string | undefined) {
  const normalized = search?.trim().toLowerCase();

  return normalized && normalized.length > 0 ? normalized : undefined;
}

async function selectUploadRow(
  client: PgClient,
  uploadId: string,
  viewer?: UploadViewer,
) {
  return await selectUploadLifecycleRow(client, uploadId, viewer);
}

async function selectUploadRowsBySession(
  client: PgClient,
  viewer: UploadViewer,
) {
  return await selectUploadLifecycleRowsBySession(client, viewer);
}

async function selectUploadRowForWebhook(
  client: PgClient,
  event: MuxWebhookEvent,
) {
  const passthroughUploadId = event.data.passthrough ?? null;
  const lookupSteps: Array<{ clause: string; value: string | null }> = [
    {
      clause: 'ui.id = $1::uuid',
      value: isUuid(passthroughUploadId) ? passthroughUploadId : null,
    },
    {
      clause: 'ui.mux_upload_id = $1::text',
      value: event.data.upload_id ?? null,
    },
    {
      clause: 'va.mux_asset_id = $1::text',
      value: event.data.id ?? null,
    },
  ];

  for (const step of lookupSteps) {
    if (!step.value) {
      continue;
    }

    const result = await client.query<PersistedUploadRow>(
      `
        select
          ui.id as upload_id,
          ui.device_session_id,
          ui.user_profile_id,
          ui.mux_upload_id,
          ui.local_object_key,
          ui.status as upload_status,
          ui.expires_at,
          ui.created_at as upload_created_at,
          ui.updated_at as upload_updated_at,
          ui.client_completed_at,
          ui.failure_code,
          ui.failure_message,
          va.id as video_asset_id,
          va.mux_asset_id,
          va.mux_playback_id,
          va.status as asset_status,
          va.ready_at,
          vv.state as visibility_state
        from upload_intent ui
        inner join video_asset va on va.upload_intent_id = ui.id
        left join video_visibility vv on vv.video_asset_id = va.id
        where ${step.clause}
        order by ui.updated_at desc
        limit 1
        for update of ui, va
      `,
      [step.value],
    );

    if (result.rows[0]) {
      return result.rows[0];
    }
  }

  return null;
}

async function expirePersistedWaitingUploads(
  client: PgClient,
  now: () => Date,
  viewer?: UploadViewer,
) {
  const timestamp = now().toISOString();

  await client.query(
    `
      update upload_intent
      set
        status = 'expired',
        failure_code = 'upload_expired',
        failure_message = 'This upload grant expired before the client finished the transfer.',
        updated_at = $1::timestamptz
      where status = 'created'
        and expires_at is not null
        and expires_at <= $1::timestamptz
        and (
          ($2::uuid is not null and user_profile_id = $2::uuid)
          or ($2::uuid is null and ($3::uuid is null or device_session_id = $3::uuid))
        )
    `,
    [timestamp, viewer?.userProfileId ?? null, viewer?.sessionId ?? null],
  );
}

async function syncPersistedUploadState(
  client: PgClient,
  row: PersistedUploadRow,
  now: () => Date,
): Promise<StoredUpload> {
  const upload = toStoredUploadFromRow(row);

  if (
    upload.provider === 'stub' &&
    upload.status === 'processing' &&
    upload.clientCompletedAt &&
    now().getTime() - new Date(upload.clientCompletedAt).getTime() >=
      STUB_PROCESSING_DELAY_MS
  ) {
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
      [upload.uploadId, timestamp],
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
      [upload.uploadId, timestamp],
    );
    if (upload.sessionId) {
      await insertNotificationRecord(
        client,
        buildReadyNotificationInput(
          upload.sessionId,
          upload.uploadId,
          upload.userProfileId,
        ),
        now,
      );
    }

    return {
      ...upload,
      status: 'ready',
      playbackUrl: STUB_PLAYBACK_URL,
      posterUrl: STUB_POSTER_URL,
      updatedAt: timestamp,
    };
  }

  return upload;
}

function toStoredUploadFromRow(row: PersistedUploadRow): StoredUpload {
  const provider = row.mux_upload_id ? 'mux' : 'stub';
  const providerUploadId =
    row.mux_upload_id ??
    row.local_object_key?.replace(/^stub:/, '') ??
    row.upload_id;
  const status = mapPersistedStatus(row.upload_status);
  const playbackId = row.mux_playback_id;
  const playbackUrl = playbackId
    ? `https://stream.mux.com/${playbackId}.m3u8`
    : provider === 'stub' && status === 'ready'
      ? STUB_PLAYBACK_URL
      : null;
  const posterUrl = playbackId
    ? `https://image.mux.com/${playbackId}/thumbnail.jpg?time=1`
    : provider === 'stub' && status === 'ready'
      ? STUB_POSTER_URL
      : null;

  return {
    uploadId: row.upload_id,
    sessionId: row.device_session_id ?? '',
    userProfileId: row.user_profile_id ?? null,
    provider,
    providerUploadId,
    providerAssetId: row.mux_asset_id,
    status,
    moderationStatus: mapVisibilityToModerationStatus(row.visibility_state),
    expiresAt: row.expires_at ?? row.upload_updated_at,
    createdAt: row.upload_created_at,
    updatedAt: row.upload_updated_at,
    clientCompletedAt: row.client_completed_at,
    playbackUrl,
    posterUrl,
    failureCode: row.failure_code,
    failureMessage: row.failure_message,
  };
}

function mapPersistedStatus(
  status: PersistedUploadRow['upload_status'],
): StoredUploadStatus {
  switch (status) {
    case 'created':
      return 'waiting_for_upload';
    case 'uploading':
      return 'uploading';
    case 'client_complete':
      return 'client_complete';
    case 'processing':
      return 'processing';
    case 'ready':
      return 'ready';
    case 'failed':
    case 'expired':
      return 'failed';
  }
}

function mapVisibilityToModerationStatus(
  state: PersistedUploadRow['visibility_state'],
): UploadModerationStatus {
  switch (state) {
    case 'eligible':
      return 'published';
    case 'hidden':
    case 'banned':
    case 'deleted':
      return 'rejected';
    default:
      return 'under_review';
  }
}

function mapModerationActionToVisibilityState(action: ModerationAction) {
  switch (action) {
    case 'approve':
      return 'eligible' as const;
    case 'hide':
    case 'reject':
      return 'hidden' as const;
  }
}

function mapModerationStatusToVisibilityState(
  moderationStatus: UploadModerationStatus,
) {
  switch (moderationStatus) {
    case 'published':
      return 'eligible' as const;
    case 'rejected':
      return 'hidden' as const;
    default:
      return 'shadow' as const;
  }
}

function buildReadyNotificationInput(
  sessionId: string,
  uploadId: string,
  userProfileId?: string | null,
) {
  const descriptor = describeReadyNotification(uploadId);

  return {
    sessionId,
    userProfileId: userProfileId ?? null,
    type: descriptor.type,
    title: descriptor.title,
    body: descriptor.body,
    deepLink: descriptor.deepLink,
    dedupeKey: descriptor.dedupeKey,
  };
}

function describeReadyNotification(uploadId: string): {
  body: string;
  deepLink: string;
  dedupeKey: string;
  title: string;
  type: NotificationType;
} {
  return {
    type: 'upload_update',
    title: 'Your circle is under review',
    body: 'Your upload finished processing and is waiting for moderation.',
    deepLink: `circle://upload/${uploadId}`,
    dedupeKey: `upload-ready:${uploadId}:under-review`,
  };
}

function buildFailedNotificationInput(
  sessionId: string,
  uploadId: string,
  failureMessage: string,
  failureCode: string | null,
  userProfileId?: string | null,
) {
  return {
    sessionId,
    userProfileId: userProfileId ?? null,
    type: 'upload_update' as const,
    title: 'Your circle needs attention',
    body: failureMessage,
    deepLink: `circle://upload/${uploadId}`,
    dedupeKey: `upload-failed:${uploadId}:${failureCode ?? 'unknown'}`,
  };
}

function buildModerationNotificationInput(
  sessionId: string,
  uploadId: string,
  action: ModerationAction,
  userProfileId?: string | null,
) {
  const descriptor = describeModerationNotification(uploadId, action);

  return {
    sessionId,
    userProfileId: userProfileId ?? null,
    type: descriptor.type,
    title: descriptor.title,
    body: descriptor.body,
    deepLink: descriptor.deepLink,
    dedupeKey: descriptor.dedupeKey,
  };
}

function describeModerationNotification(
  uploadId: string,
  action: ModerationAction,
): {
  body: string;
  deepLink: string;
  dedupeKey: string;
  title: string;
  type: NotificationType;
} {
  switch (action) {
    case 'approve':
      return {
        type: 'video_live',
        title: 'Your circle is live',
        body: 'Your upload is now visible in the feed.',
        deepLink: `circle://upload/${uploadId}`,
        dedupeKey: `video-live:${uploadId}`,
      };
    case 'hide':
      return {
        type: 'moderation_action',
        title: 'Your circle was hidden',
        body: 'A moderator hid this upload while it is being reviewed.',
        deepLink: `circle://upload/${uploadId}`,
        dedupeKey: `moderation:${uploadId}:hide`,
      };
    case 'reject':
      return {
        type: 'moderation_action',
        title: 'Your circle was rejected',
        body: 'A moderator rejected this upload and it will stay hidden.',
        deepLink: `circle://upload/${uploadId}`,
        dedupeKey: `moderation:${uploadId}:reject`,
      };
  }
}

function normalizeDurationSeconds(value: number | undefined) {
  if (!Number.isFinite(value)) {
    return null;
  }

  return Math.max(0, Math.round(value!));
}

function isUuid(value: string | null | undefined): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

async function maybeCreateReadyNotification(
  notifications: Pick<NotificationService, 'createForSession'>,
  upload: StoredUpload,
  becameReady: boolean,
) {
  if (!becameReady) {
    return;
  }

  await notifications.createForSession(
    buildReadyNotificationInput(
      upload.sessionId,
      upload.uploadId,
      upload.userProfileId,
    ),
  );
}

async function getModerationConfig(
  env: ApiEnv,
  runtimeConfig?: Pick<RuntimeConfigService, 'getConfig'>,
) {
  const config = runtimeConfig
    ? await runtimeConfig.getConfig()
    : buildRuntimeConfig(env);

  if (env.NODE_ENV === 'test' && !runtimeConfig) {
    return {
      ...config.moderation,
      preflightEnabled: false,
    };
  }

  return config.moderation;
}

async function assertPreflightAllowed(params: {
  config: Awaited<ReturnType<typeof getModerationConfig>>;
  evaluate: (input: UploadPreflightRequest) => Promise<UploadPreflightResult>;
  input: UploadIntentCreateRequest['preflight'] | undefined;
}) {
  if (!params.config.moderationEnabled || !params.config.preflightEnabled) {
    return;
  }

  if (!params.input) {
    throw new UploadServiceError(
      'UPLOAD_PREFLIGHT_REQUIRED',
      'Upload preflight preview frames are required before creating an upload slot.',
      400,
    );
  }

  const result = await params.evaluate(params.input);

  if (result.decision === 'block') {
    throw new UploadServiceError(
      'UPLOAD_PREFLIGHT_BLOCKED',
      'The preview frames triggered a safety block, so this upload slot was not created.',
      422,
    );
  }
}

function createManualAllowPreflightEvaluator() {
  return async (): Promise<UploadPreflightResult> => ({
    decision: 'manual_allow',
    flaggedFrameCount: 0,
    outcome: 'gray',
    policyVersion: 'local-fallback',
    reasonCodes: ['preflight_unconfigured'],
  });
}

async function triggerModerationEnrichment(
  trigger: (params: {
    reason: 'asset_ready' | 'audio_static_rendition_ready';
    uploadId: string;
  }) => Promise<void> | void,
  params: {
    reason: 'asset_ready' | 'audio_static_rendition_ready';
    uploadId: string;
  },
) {
  try {
    await Promise.resolve(trigger(params));
  } catch (error) {
    console.warn('Could not schedule moderation enrichment.', error);
  }
}

function hasAutomatedEvidence(value: Record<string, unknown> | null) {
  if (!value) {
    return false;
  }

  if (typeof value.hasAutomatedEvidence === 'boolean') {
    return value.hasAutomatedEvidence;
  }

  const channels = value.channels;

  if (!channels || typeof channels !== 'object') {
    return false;
  }

  return ['transcript', 'visual'].some((key) => {
    const outcome = (channels as Record<string, unknown>)[key];
    return outcome === 'green' || outcome === 'gray' || outcome === 'red';
  });
}

function normalizeModerationLabels(
  value: unknown,
): ModerationUploadDetail['visualLabels'] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }

    const item = entry as Record<string, unknown>;
    return typeof item.key === 'string'
      ? [
          {
            flagged: Boolean(item.flagged),
            key: item.key,
            score:
              typeof item.score === 'number' && Number.isFinite(item.score)
                ? item.score
                : 0,
          },
        ]
      : [];
  });
}

function normalizeEvidenceFrames(
  value: unknown,
): ModerationUploadDetail['evidenceFrames'] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }

    const item = entry as Record<string, unknown>;

    if (typeof item.thumbnailUrl !== 'string') {
      return [];
    }

    return [
      {
        actualTimeSeconds:
          typeof item.actualTimeSeconds === 'number' &&
          Number.isFinite(item.actualTimeSeconds)
            ? item.actualTimeSeconds
            : null,
        labels: normalizeModerationLabels(item.labels),
        requestedTimeSeconds:
          typeof item.requestedTimeSeconds === 'number' &&
          Number.isFinite(item.requestedTimeSeconds)
            ? item.requestedTimeSeconds
            : 0,
        thumbnailUrl: item.thumbnailUrl,
      },
    ];
  });
}

function normalizeTranscriptFlags(
  value: unknown,
): ModerationUploadDetail['transcriptFlags'] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }

    const item = entry as Record<string, unknown>;

    if (typeof item.key !== 'string') {
      return [];
    }

    return [
      {
        excerpt:
          item.excerpt === null || typeof item.excerpt === 'string'
            ? item.excerpt
            : null,
        flagged: Boolean(item.flagged),
        key: item.key,
        score:
          typeof item.score === 'number' && Number.isFinite(item.score)
            ? item.score
            : 0,
      },
    ];
  });
}

function normalizeRiskReasons(value: Record<string, unknown> | null) {
  if (!value || !Array.isArray(value.reasons)) {
    return [];
  }

  return value.reasons.filter(
    (reason): reason is string =>
      typeof reason === 'string' && reason.trim().length > 0,
  );
}

function normalizeTranscriptStatus(value: unknown): ModerationTranscriptStatus {
  switch (value) {
    case 'completed':
    case 'disabled':
    case 'failed':
    case 'pending':
    case 'skipped':
      return value;
    default:
      return 'skipped';
  }
}

function createNoopNotificationSink(): Pick<
  NotificationService,
  'createForSession'
> {
  return {
    async createForSession() {},
  };
}
