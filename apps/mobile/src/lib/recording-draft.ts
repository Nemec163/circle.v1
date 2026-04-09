export type RecordingDraft = {
  uri: string;
  linkedUploadId: string | null;
};

export function parseRecordingDraft(
  raw: string | null | undefined,
): RecordingDraft | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as { uri?: unknown }).uri !== 'string' ||
      !isNullableString((parsed as { linkedUploadId?: unknown }).linkedUploadId)
    ) {
      return null;
    }

    return {
      uri: (parsed as { uri: string }).uri,
      linkedUploadId:
        (parsed as { linkedUploadId?: string | null }).linkedUploadId ?? null,
    };
  } catch {
    return null;
  }
}

export function serializeRecordingDraft(draft: RecordingDraft): string {
  return JSON.stringify(draft);
}

export function linkRecordingDraftToUpload(
  draft: RecordingDraft,
  uploadId: string,
): RecordingDraft {
  return {
    ...draft,
    linkedUploadId: uploadId,
  };
}

function isNullableString(value: unknown) {
  return value === null || value === undefined || typeof value === 'string';
}
