import type {
  UploadIntent,
  UploadLifecycleStatus,
  UploadModerationStatus,
  UploadStatus,
} from '@circle/contracts';

const MAX_PERSISTED_UPLOADS = 12;

export type PersistedUploadRecord = {
  uploadId: string;
  status: UploadLifecycleStatus;
  moderationStatus: UploadModerationStatus;
  updatedAt: string;
  expiresAt: string | null;
  uploadUrl: string | null;
  playbackUrl: string | null;
  posterUrl: string | null;
  failureCode: string | null;
  failureMessage: string | null;
};

export function persistUploadIntent(
  uploads: PersistedUploadRecord[],
  intent: UploadIntent,
  updatedAt: string,
) {
  return upsertPersistedUpload(uploads, {
    uploadId: intent.uploadId,
    status: intent.status,
    moderationStatus: 'under_review',
    updatedAt,
    expiresAt: intent.expiresAt,
    uploadUrl: intent.uploadUrl,
    playbackUrl: null,
    posterUrl: null,
    failureCode: null,
    failureMessage: null,
  });
}

export function persistUploadStatus(
  uploads: PersistedUploadRecord[],
  status: UploadStatus,
) {
  return upsertPersistedUpload(
    uploads,
    createPersistedUploadRecord(
      uploads.find((upload) => upload.uploadId === status.uploadId),
      status,
    ),
  );
}

export function persistUploadStatuses(
  uploads: PersistedUploadRecord[],
  statuses: UploadStatus[],
) {
  return statuses.reduce(
    (nextUploads, status) => persistUploadStatus(nextUploads, status),
    uploads,
  );
}

export function replacePersistedUploads(
  uploads: PersistedUploadRecord[],
  statuses: UploadStatus[],
) {
  return statuses
    .map((status) =>
      createPersistedUploadRecord(
        uploads.find((upload) => upload.uploadId === status.uploadId),
        status,
      ),
    )
    .sort(compareUploadsByFreshness)
    .slice(0, MAX_PERSISTED_UPLOADS);
}

export function removePersistedUpload(
  uploads: PersistedUploadRecord[],
  uploadId: string,
) {
  return uploads.filter((upload) => upload.uploadId !== uploadId);
}

export function persistedUploadToStatus(
  upload: PersistedUploadRecord,
): UploadStatus {
  const expiredWaitingUpload =
    upload.status === 'waiting_for_upload' && isExpiredUploadGrant(upload);

  return {
    uploadId: upload.uploadId,
    status: expiredWaitingUpload ? 'failed' : upload.status,
    moderationStatus: upload.moderationStatus,
    playbackUrl: upload.playbackUrl,
    posterUrl: upload.posterUrl,
    failureCode: expiredWaitingUpload
      ? (upload.failureCode ?? 'upload_grant_expired')
      : upload.failureCode,
    failureMessage: expiredWaitingUpload
      ? (upload.failureMessage ??
        'The upload slot expired before this device could confirm completion. Start a new upload.')
      : upload.failureMessage,
    updatedAt: upload.updatedAt,
  };
}

export function parsePersistedUploads(
  raw: string | null | undefined,
): PersistedUploadRecord[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(isPersistedUploadRecord)
      .sort(compareUploadsByFreshness)
      .slice(0, MAX_PERSISTED_UPLOADS);
  } catch {
    return [];
  }
}

export function serializePersistedUploads(uploads: PersistedUploadRecord[]) {
  return JSON.stringify(
    uploads
      .slice()
      .sort(compareUploadsByFreshness)
      .slice(0, MAX_PERSISTED_UPLOADS),
  );
}

function upsertPersistedUpload(
  uploads: PersistedUploadRecord[],
  nextUpload: PersistedUploadRecord,
) {
  return [
    nextUpload,
    ...uploads.filter((upload) => upload.uploadId !== nextUpload.uploadId),
  ]
    .sort(compareUploadsByFreshness)
    .slice(0, MAX_PERSISTED_UPLOADS);
}

function createPersistedUploadRecord(
  existing: PersistedUploadRecord | undefined,
  status: UploadStatus,
): PersistedUploadRecord {
  return {
    uploadId: status.uploadId,
    status: status.status,
    moderationStatus: status.moderationStatus,
    updatedAt: status.updatedAt,
    expiresAt: existing?.expiresAt ?? null,
    uploadUrl: existing?.uploadUrl ?? null,
    playbackUrl: status.playbackUrl,
    posterUrl: status.posterUrl,
    failureCode: status.failureCode,
    failureMessage: status.failureMessage,
  };
}

function compareUploadsByFreshness(
  left: PersistedUploadRecord,
  right: PersistedUploadRecord,
) {
  return right.updatedAt.localeCompare(left.updatedAt);
}

function isExpiredUploadGrant(upload: PersistedUploadRecord) {
  return Boolean(
    upload.expiresAt &&
    !Number.isNaN(Date.parse(upload.expiresAt)) &&
    Date.parse(upload.expiresAt) <= Date.now(),
  );
}

function isPersistedUploadRecord(
  value: unknown,
): value is PersistedUploadRecord {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const record = value as Record<string, unknown>;

  return (
    typeof record.uploadId === 'string' &&
    typeof record.status === 'string' &&
    typeof record.moderationStatus === 'string' &&
    typeof record.updatedAt === 'string' &&
    isNullableString(record.expiresAt) &&
    isNullableString(record.uploadUrl) &&
    isNullableString(record.playbackUrl) &&
    isNullableString(record.posterUrl) &&
    isNullableString(record.failureCode) &&
    isNullableString(record.failureMessage)
  );
}

function isNullableString(value: unknown) {
  return value === null || typeof value === 'string';
}
