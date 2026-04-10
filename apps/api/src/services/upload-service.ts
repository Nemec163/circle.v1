import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import type { ApiEnv } from '@circle/config';
import type {
  ModerationAction,
  ModerationQueue,
  ModerationQueueItem,
  NotificationType,
  UploadIntent,
  UploadList,
  UploadLifecycleStatus,
  UploadModerationStatus,
  UploadStatus,
} from '@circle/contracts';
import {
  insertNotificationRecord,
  type NotificationService,
} from './notification-service.js';

const ACTIVE_UPLOAD_LIMIT = 3;
const DIRECT_UPLOAD_TTL_MS = 5 * 60 * 1000;
const STUB_PROCESSING_DELAY_MS = 2_000;
const STUB_PLAYBACK_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const STUB_POSTER_URL =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';

type StoredUpload = {
  uploadId: string;
  sessionId: string;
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

type PersistedUploadRow = {
  upload_id: string;
  device_session_id: string | null;
  mux_upload_id: string | null;
  local_object_key: string | null;
  upload_status:
    | 'created'
    | 'uploading'
    | 'client_complete'
    | 'processing'
    | 'ready'
    | 'failed'
    | 'expired';
  expires_at: string | null;
  upload_created_at: string;
  upload_updated_at: string;
  client_completed_at: string | null;
  failure_code: string | null;
  failure_message: string | null;
  video_asset_id: string;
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
  ready_at: string | null;
  visibility_state:
    | 'shadow'
    | 'eligible'
    | 'hidden'
    | 'banned'
    | 'deleted'
    | null;
};

export interface UploadService {
  acceptStubUpload(uploadId: string): Promise<boolean>;
  banSession(actorId: string, sessionId: string): Promise<boolean>;
  createUpload(sessionId: string): Promise<UploadIntent>;
  getUpload(sessionId: string, uploadId: string): Promise<UploadStatus | null>;
  listUploads(sessionId: string): Promise<UploadList>;
  listModerationQueue(): Promise<ModerationQueue>;
  markClientComplete(
    sessionId: string,
    uploadId: string,
  ): Promise<UploadStatus | null>;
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
    playback_ids?: MuxPlaybackId[];
    errors?: {
      type?: string;
      messages?: string[];
    };
  };
};

type UploadServiceOptions = {
  now?: () => Date;
  notifications?: Pick<NotificationService, 'createForSession'>;
  provider?: UploadProvider;
};

export function createUploadService(
  env: ApiEnv,
  options: UploadServiceOptions = {},
): UploadService {
  const uploadsById = new Map<string, StoredUpload>();
  const uploadsBySession = new Map<string, string[]>();
  const now = options.now ?? (() => new Date());
  const notifications = options.notifications ?? createNoopNotificationSink();
  const provider = options.provider ?? createUploadProvider(env, now);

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
    async createUpload(sessionId) {
      const sessionUploadIds = uploadsBySession.get(sessionId) ?? [];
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

      const uploadId = randomUUID();
      const providerUpload = await provider.createUpload(uploadId);
      const timestamp = now().toISOString();
      const storedUpload: StoredUpload = {
        uploadId,
        sessionId,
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
      uploadsBySession.set(sessionId, [uploadId, ...sessionUploadIds]);

      return {
        uploadId,
        uploadUrl: providerUpload.uploadUrl,
        status: 'waiting_for_upload',
        maxDurationSeconds: env.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
        expiresAt: storedUpload.expiresAt,
      };
    },
    async getUpload(sessionId, uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload || upload.sessionId !== sessionId) {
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
    async listUploads(sessionId) {
      const uploads: UploadStatus[] = [];

      for (const uploadId of uploadsBySession.get(sessionId) ?? []) {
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
    async listModerationQueue() {
      return {
        items: [...uploadsById.values()]
          .map((upload) => syncUploadState(upload, now).upload)
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
          .map((upload) => toModerationQueueItem(upload)),
      };
    },
    async markClientComplete(sessionId, uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload || upload.sessionId !== sessionId) {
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
    async moderateUpload(_actorId, uploadId, action) {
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

      syncedUpload.moderationStatus =
        action === 'approve' ? 'published' : 'rejected';
      syncedUpload.updatedAt = now().toISOString();

      await notifications.createForSession(
        buildModerationNotificationInput(
          syncedUpload.sessionId,
          syncedUpload.uploadId,
          action,
        ),
      );

      return toModerationQueueItem(syncedUpload);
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
          buildReadyNotificationInput(upload.sessionId, upload.uploadId),
        );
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
  const provider = options.provider ?? createUploadProvider(env, now);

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
    async createUpload(sessionId) {
      return withTransaction(pool, async (client) => {
        const timestamp = now().toISOString();
        await expirePersistedWaitingUploads(client, now, sessionId);

        const activeResult = await client.query<{ count: string }>(
          `
            select count(*)::text as count
            from upload_intent
            where device_session_id = $1
              and status in ('created', 'uploading', 'client_complete', 'processing')
          `,
          [sessionId],
        );
        const activeCount = Number(activeResult.rows[0]?.count ?? '0');

        if (activeCount >= ACTIVE_UPLOAD_LIMIT) {
          throw new UploadServiceError(
            'UPLOAD_QUOTA_EXCEEDED',
            'You already have too many active uploads. Please finish or retry an existing upload first.',
            429,
          );
        }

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

        await client.query(
          `
            insert into upload_intent (
              id,
              device_session_id,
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
              'created',
              $5::timestamptz,
              $6::timestamptz,
              $6::timestamptz
            )
          `,
          [
            uploadId,
            sessionId,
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
              status,
              created_at,
              updated_at
            )
            values (
              $1,
              $2,
              $3,
              'created',
              $4::timestamptz,
              $4::timestamptz
            )
          `,
          [videoAssetId, uploadId, sessionId, timestamp],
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
    },
    async getUpload(sessionId, uploadId) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRow(client, uploadId, sessionId);

        if (!row) {
          return null;
        }

        return toUploadStatus(await syncPersistedUploadState(client, row, now));
      });
    },
    async listUploads(sessionId) {
      return withTransaction(pool, async (client) => {
        await expirePersistedWaitingUploads(client, now, sessionId);
        const rows = await selectUploadRowsBySession(client, sessionId);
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
    async listModerationQueue() {
      return withTransaction(pool, async (client) => {
        const rows = await client.query<{
          upload_id: string;
          device_session_id: string | null;
          upload_status: PersistedUploadRow['upload_status'];
          visibility_state: NonNullable<PersistedUploadRow['visibility_state']>;
          created_at: string;
          updated_at: string;
          last_report_at: string | null;
          report_count: string;
          latest_report_reason: string | null;
          mux_playback_id: string | null;
          local_object_key: string | null;
        }>(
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
              ui.local_object_key
            from upload_intent ui
            inner join video_asset va on va.upload_intent_id = ui.id
            left join video_visibility vv on vv.video_asset_id = va.id
            left join report_summary rs on rs.video_asset_id = va.id
            where ui.status in ('client_complete', 'processing', 'ready', 'failed')
              or coalesce(rs.report_count, '0') <> '0'
            order by coalesce(rs.last_report_at, va.ready_at, ui.updated_at, ui.created_at) desc
            limit 100
          `,
        );

        return {
          items: rows.rows.map((row) =>
            toPersistedModerationQueueItem({
              createdAt: row.created_at,
              lastReportAt: row.last_report_at,
              latestReportReason: row.latest_report_reason,
              localObjectKey: row.local_object_key,
              playbackId: row.mux_playback_id,
              reportCount: Number(row.report_count),
              sessionId: row.device_session_id,
              status: mapPersistedStatus(row.upload_status),
              updatedAt: row.updated_at,
              uploadId: row.upload_id,
              visibilityState: row.visibility_state,
            }),
          ),
        };
      });
    },
    async markClientComplete(sessionId, uploadId) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRow(client, uploadId, sessionId);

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
        const nextRow = await selectUploadRow(client, uploadId, sessionId);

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
            ),
            now,
          );
        }

        const updatedRow = await selectUploadRow(client, uploadId);

        return updatedRow
          ? toModerationQueueItem(toStoredUploadFromRow(updatedRow))
          : null;
      });
    },
    async processMuxWebhook(event) {
      return withTransaction(pool, async (client) => {
        const row = await selectUploadRowForWebhook(client, event);

        if (!row) {
          return false;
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
          return true;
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
              buildReadyNotificationInput(row.device_session_id, row.upload_id),
              now,
            );
          }
          return true;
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
              ),
              now,
            );
          }
          return true;
        }

        return false;
      });
    },
  };
}

function createUploadProvider(env: ApiEnv, now: () => Date): UploadProvider {
  if (env.MUX_TOKEN_ID && env.MUX_TOKEN_SECRET) {
    return {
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

function toModerationQueueItem(upload: StoredUpload): ModerationQueueItem {
  return {
    uploadId: upload.uploadId,
    sessionId: upload.sessionId,
    status: upload.status === 'client_complete' ? 'processing' : upload.status,
    moderationStatus: upload.moderationStatus,
    visibilityState:
      upload.moderationStatus === 'published'
        ? 'eligible'
        : upload.moderationStatus === 'rejected'
          ? 'hidden'
          : 'shadow',
    createdAt: upload.createdAt,
    updatedAt: upload.updatedAt,
    lastReportAt: null,
    reportCount: 0,
    latestReportReason: null,
    playbackUrl: upload.playbackUrl,
    posterUrl: upload.posterUrl,
  };
}

function toPersistedModerationQueueItem(params: {
  createdAt: string;
  lastReportAt: string | null;
  latestReportReason: string | null;
  localObjectKey: string | null;
  playbackId: string | null;
  reportCount: number;
  sessionId: string | null;
  status: StoredUploadStatus;
  updatedAt: string;
  uploadId: string;
  visibilityState: NonNullable<PersistedUploadRow['visibility_state']>;
}): ModerationQueueItem {
  const playbackUrl = params.playbackId
    ? `https://stream.mux.com/${params.playbackId}.m3u8`
    : params.localObjectKey
      ? STUB_PLAYBACK_URL
      : null;
  const posterUrl = params.playbackId
    ? `https://image.mux.com/${params.playbackId}/thumbnail.jpg?time=1`
    : params.localObjectKey
      ? STUB_POSTER_URL
      : null;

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
    playbackUrl,
    posterUrl,
  };
}

async function withTransaction<T>(
  pool: Pool,
  callback: (client: PoolClient) => Promise<T>,
) {
  const client = await pool.connect();

  try {
    await client.query('begin');
    const result = await callback(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function selectUploadRow(
  client: PoolClient,
  uploadId: string,
  sessionId?: string,
) {
  const result = await client.query<PersistedUploadRow>(
    `
      select
        ui.id as upload_id,
        ui.device_session_id,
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
      where ui.id = $1
        and ($2::uuid is null or ui.device_session_id = $2::uuid)
      limit 1
      for update of ui, va
    `,
    [uploadId, sessionId ?? null],
  );

  return result.rows[0] ?? null;
}

async function selectUploadRowsBySession(
  client: PoolClient,
  sessionId: string,
) {
  const result = await client.query<PersistedUploadRow>(
    `
      select
        ui.id as upload_id,
        ui.device_session_id,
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
      where ui.device_session_id = $1
      order by ui.updated_at desc
      for update of ui, va
    `,
    [sessionId],
  );

  return result.rows;
}

async function selectUploadRowForWebhook(
  client: PoolClient,
  event: MuxWebhookEvent,
) {
  const result = await client.query<PersistedUploadRow>(
    `
      select
        ui.id as upload_id,
        ui.device_session_id,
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
      where ($1::text is not null and ui.mux_upload_id = $1)
         or ($2::uuid is not null and ui.id = $2::uuid)
         or ($3::text is not null and va.mux_asset_id = $3)
      limit 1
      for update of ui, va
    `,
    [
      event.data.upload_id ?? null,
      event.data.passthrough ?? null,
      event.data.id ?? null,
    ],
  );

  return result.rows[0] ?? null;
}

async function expirePersistedWaitingUploads(
  client: PoolClient,
  now: () => Date,
  sessionId?: string,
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
        and ($2::uuid is null or device_session_id = $2::uuid)
    `,
    [timestamp, sessionId ?? null],
  );
}

async function syncPersistedUploadState(
  client: PoolClient,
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
        buildReadyNotificationInput(upload.sessionId, upload.uploadId),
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

function buildReadyNotificationInput(sessionId: string, uploadId: string) {
  const descriptor = describeReadyNotification(uploadId);

  return {
    sessionId,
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
) {
  return {
    sessionId,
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
) {
  const descriptor = describeModerationNotification(uploadId, action);

  return {
    sessionId,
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

async function maybeCreateReadyNotification(
  notifications: Pick<NotificationService, 'createForSession'>,
  upload: StoredUpload,
  becameReady: boolean,
) {
  if (!becameReady) {
    return;
  }

  await notifications.createForSession(
    buildReadyNotificationInput(upload.sessionId, upload.uploadId),
  );
}

function createNoopNotificationSink(): Pick<
  NotificationService,
  'createForSession'
> {
  return {
    async createForSession() {},
  };
}
