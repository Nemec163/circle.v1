import type { RecordingDraft } from './recording-draft';

type DirectUploadDeps = {
  createUploadTask?: (
    url: string,
    fileUri: string,
    options: DirectUploadTaskOptions,
    onProgress?: (progress: number) => void,
  ) => Promise<{ uploadAsync: () => Promise<{ status: number } | null> }>;
};

type DirectUploadTaskOptions = {
  headers?: Record<string, string>;
};

type DirectUploadParams = {
  apiBaseUrl?: string | null;
  draft: RecordingDraft;
  expiresAt: string | null;
  onProgress?: (progress: number) => void;
  sessionToken?: string | null;
  uploadUrl: string | null;
};

export async function uploadRecordingDraft(
  params: DirectUploadParams,
  deps: DirectUploadDeps = {},
) {
  if (!params.uploadUrl) {
    throw new Error('This draft needs a fresh publishing link.');
  }

  if (isExpiredUploadGrant(params.expiresAt)) {
    throw new Error(
      'This publishing link expired before the draft could be sent. Start a new upload.',
    );
  }

  const createUploadTask = deps.createUploadTask ?? createExpoUploadTask;
  const uploadTask = await createUploadTask(
    params.uploadUrl,
    params.draft.uri,
    {
      headers: buildDirectUploadHeaders({
        apiBaseUrl: params.apiBaseUrl,
        sessionToken: params.sessionToken,
        uploadUrl: params.uploadUrl,
      }),
    },
    params.onProgress,
  );
  const response = await uploadTask.uploadAsync();

  if (!response || response.status < 200 || response.status >= 300) {
    throw new Error(getDirectUploadErrorMessage(response?.status ?? null));
  }

  params.onProgress?.(1);
}

async function createExpoUploadTask(
  url: string,
  fileUri: string,
  options: DirectUploadTaskOptions,
  onProgress?: (progress: number) => void,
) {
  const FileSystem = await import('expo-file-system/legacy');

  return FileSystem.createUploadTask(
    url,
    fileUri,
    {
      ...(options.headers ? { headers: options.headers } : {}),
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

export function buildDirectUploadHeaders(params: {
  apiBaseUrl?: string | null;
  sessionToken?: string | null;
  uploadUrl: string;
}) {
  if (!isSameOrigin(params.uploadUrl, params.apiBaseUrl)) {
    return undefined;
  }

  return {
    ...(params.sessionToken
      ? { Authorization: `Bearer ${params.sessionToken}` }
      : {}),
    'Content-Type': 'application/octet-stream',
  };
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
    return 'This publishing link expired before the draft could be sent. Start a new upload.';
  }

  if (status >= 500) {
    return 'The upload target is unavailable right now. Try again in a moment.';
  }

  return `The upload target rejected the draft (${status}).`;
}

function isSameOrigin(
  uploadUrl: string,
  apiBaseUrl: string | null | undefined,
) {
  if (!apiBaseUrl) {
    return false;
  }

  try {
    return new URL(uploadUrl).origin === new URL(apiBaseUrl).origin;
  } catch {
    return false;
  }
}
