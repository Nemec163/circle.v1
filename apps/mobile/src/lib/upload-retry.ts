type UploadGrantRefreshParams = {
  failureCode: string | null | undefined;
  hasExpiredUploadTarget: boolean;
  hasLinkedDraft: boolean;
};

const uploadGrantExpiredFailureCodes = new Set([
  'upload_expired',
  'upload_grant_expired',
]);

export function canRefreshUploadGrant(params: UploadGrantRefreshParams) {
  return (
    params.hasLinkedDraft &&
    (params.hasExpiredUploadTarget ||
      uploadGrantExpiredFailureCodes.has(params.failureCode ?? ''))
  );
}
