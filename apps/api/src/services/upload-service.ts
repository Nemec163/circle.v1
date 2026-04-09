import { randomUUID } from 'node:crypto';

import type { ApiEnv } from '@circle/config';
import type {
  UploadIntent,
  UploadList,
  UploadLifecycleStatus,
  UploadModerationStatus,
  UploadStatus,
} from '@circle/contracts';

const ACTIVE_UPLOAD_LIMIT = 3;
const DIRECT_UPLOAD_TTL_MS = 5 * 60 * 1000;
const STUB_PROCESSING_DELAY_MS = 2_000;

type StoredUpload = {
  uploadId: string;
  sessionId: string;
  provider: 'mux' | 'stub';
  providerUploadId: string;
  providerAssetId: string | null;
  status: UploadLifecycleStatus;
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

export interface UploadService {
  createUpload(sessionId: string): Promise<UploadIntent>;
  getUpload(sessionId: string, uploadId: string): Promise<UploadStatus | null>;
  listUploads(sessionId: string): Promise<UploadList>;
  markClientComplete(
    sessionId: string,
    uploadId: string,
  ): Promise<UploadStatus | null>;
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
  provider?: UploadProvider;
};

export function createUploadService(
  env: ApiEnv,
  options: UploadServiceOptions = {},
): UploadService {
  const uploadsById = new Map<string, StoredUpload>();
  const uploadsBySession = new Map<string, string[]>();
  const now = options.now ?? (() => new Date());
  const provider = options.provider ?? createUploadProvider(env, now);

  return {
    async createUpload(sessionId) {
      const sessionUploadIds = uploadsBySession.get(sessionId) ?? [];
      const activeUploads = sessionUploadIds
        .map((uploadId) => uploadsById.get(uploadId))
        .filter((upload): upload is StoredUpload => Boolean(upload))
        .map((upload) => syncUploadState(upload, now))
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
        status: storedUpload.status,
        maxDurationSeconds: env.RUNTIME_MAX_RECORDING_DURATION_SECONDS,
        expiresAt: storedUpload.expiresAt,
      };
    },
    async getUpload(sessionId, uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload || upload.sessionId !== sessionId) {
        return null;
      }

      return toUploadStatus(syncUploadState(upload, now));
    },
    async listUploads(sessionId) {
      const uploads =
        uploadsBySession
          .get(sessionId)
          ?.map((uploadId) => uploadsById.get(uploadId))
          .filter((upload): upload is StoredUpload => Boolean(upload))
          .map((upload) => toUploadStatus(syncUploadState(upload, now))) ?? [];

      return {
        items: uploads,
      };
    },
    async markClientComplete(sessionId, uploadId) {
      const upload = uploadsById.get(uploadId);

      if (!upload || upload.sessionId !== sessionId) {
        return null;
      }

      const nextUpload = syncUploadState(upload, now);

      if (nextUpload.status === 'failed' || nextUpload.status === 'ready') {
        return toUploadStatus(nextUpload);
      }

      const timestamp = now().toISOString();
      nextUpload.clientCompletedAt = timestamp;
      nextUpload.status = 'processing';
      nextUpload.updatedAt = timestamp;
      nextUpload.failureCode = null;
      nextUpload.failureMessage = null;

      return toUploadStatus(syncUploadState(nextUpload, now));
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
        return true;
      }

      if (event.type === 'video.asset.errored') {
        upload.status = 'failed';
        upload.failureCode = event.data.errors?.type ?? 'mux_asset_errored';
        upload.failureMessage =
          event.data.errors?.messages?.[0] ??
          'Mux could not finish processing the uploaded asset.';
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
        uploadUrl: `https://upload.circle.invalid/${uploadId}`,
        expiresAt: new Date(
          now().getTime() + DIRECT_UPLOAD_TTL_MS,
        ).toISOString(),
      };
    },
  };
}

function syncUploadState(upload: StoredUpload, now: () => Date): StoredUpload {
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
    upload.playbackUrl =
      'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
    upload.posterUrl =
      'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';
    upload.updatedAt = now().toISOString();
  }

  return upload;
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

function isActiveUpload(status: UploadLifecycleStatus) {
  return (
    status === 'waiting_for_upload' ||
    status === 'uploading' ||
    status === 'processing'
  );
}

function toUploadStatus(upload: StoredUpload): UploadStatus {
  return {
    uploadId: upload.uploadId,
    status: upload.status,
    moderationStatus: upload.moderationStatus,
    playbackUrl: upload.playbackUrl,
    posterUrl: upload.posterUrl,
    failureCode: upload.failureCode,
    failureMessage: upload.failureMessage,
    updatedAt: upload.updatedAt,
  };
}
