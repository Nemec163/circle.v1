import type { RecordingDraft } from './recording-draft';

type DirectUploadDeps = {
  createUploadTask?: (
    url: string,
    fileUri: string,
    onProgress?: (progress: number) => void,
  ) => Promise<DirectUploadTask>;
};

type DirectUploadParams = {
  draft: RecordingDraft;
  expiresAt: string | null;
  onTask?: (task: DirectUploadTask) => void;
  onProgress?: (progress: number) => void;
  uploadUrl: string | null;
};

export type DirectUploadTask = {
  cancelAsync?: () => Promise<void>;
  uploadAsync: () => Promise<{ status: number } | null | undefined>;
};

export async function uploadRecordingDraft(
  params: DirectUploadParams,
  deps: DirectUploadDeps = {},
) {
  if (!params.uploadUrl) {
    throw new Error('This upload slot is missing its direct upload URL.');
  }

  if (isExpiredUploadGrant(params.expiresAt)) {
    throw new Error(
      'This upload slot expired before the draft could be sent. Start a new upload.',
    );
  }

  const createUploadTask = deps.createUploadTask ?? createExpoUploadTask;
  const uploadTask = await createUploadTask(
    params.uploadUrl,
    params.draft.uri,
    params.onProgress,
  );
  params.onTask?.(uploadTask);
  const response = await uploadTask.uploadAsync();

  if (!response || response.status < 200 || response.status >= 300) {
    throw new Error(getDirectUploadErrorMessage(response?.status ?? null));
  }

  params.onProgress?.(1);
}

async function createExpoUploadTask(
  url: string,
  fileUri: string,
  onProgress?: (progress: number) => void,
) {
  const FileSystem = await import('expo-file-system/legacy');

  return FileSystem.createUploadTask(
    url,
    fileUri,
    {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    },
    (progress) => {
      const total = progress.totalBytesExpectedToSend;

      if (!total) {
        return;
      }

      onProgress?.(progress.totalBytesSent / total);
    },
  );
}

function isExpiredUploadGrant(expiresAt: string | null) {
  return Boolean(
    expiresAt &&
    !Number.isNaN(Date.parse(expiresAt)) &&
    Date.parse(expiresAt) <= Date.now(),
  );
}

function getDirectUploadErrorMessage(status: number | null) {
  if (!status) {
    return 'The upload target did not confirm the transfer. Try again.';
  }

  if (status === 403) {
    return 'This upload slot expired before the draft could be sent. Start a new upload.';
  }

  if (status >= 500) {
    return 'The upload target is unavailable right now. Try again in a moment.';
  }

  return `The upload target rejected the draft (${status}).`;
}
