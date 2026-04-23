import { useEffect } from 'react';

import { useQuery } from '@tanstack/react-query';

import {
  persistedUploadToStatus,
  serializePersistedUploads,
} from '../lib/upload-recovery';
import { uploadRecoveryStorage } from '../lib/upload-recovery-storage';
import { mobileApiClient } from '../lib/circle-api-client';
import { useMobileShellStore } from '../store/mobile-shell-store';

const pollableStates = new Set([
  'waiting_for_upload',
  'uploading',
  'processing',
]);

export function useUploadStatus(uploadId: string | null | undefined) {
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const uploadRecovery = useMobileShellStore((state) => state.uploadRecovery);
  const persistedUpload = useMobileShellStore((state) =>
    state.uploadRecovery.find((upload) => upload.uploadId === uploadId),
  );
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  const query = useQuery({
    queryKey: ['upload-status', sessionToken, uploadId],
    enabled: Boolean(uploadId) && Boolean(sessionToken),
    initialData: persistedUpload
      ? persistedUploadToStatus(persistedUpload)
      : undefined,
    queryFn: () => mobileApiClient.getUploadStatus(uploadId!),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && pollableStates.has(status) ? 1_500 : false;
    },
  });

  useEffect(() => {
    if (!query.data) {
      return;
    }

    setLastUploadId(query.data.uploadId);
    void uploadRecoveryStorage
      .persistStatus(sessionToken, query.data)
      .then((uploads) => {
        if (
          serializePersistedUploads(uploadRecovery) !==
          serializePersistedUploads(uploads)
        ) {
          setUploadRecovery(uploads);
        }
      });
  }, [
    query.data,
    sessionToken,
    setLastUploadId,
    setUploadRecovery,
    uploadRecovery,
  ]);

  return query;
}
