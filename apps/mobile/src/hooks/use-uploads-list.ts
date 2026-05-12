import { useEffect } from 'react';

import { useQuery } from '@tanstack/react-query';

import {
  replacePersistedUploads,
  persistedUploadToStatus,
  serializePersistedUploads,
} from '../lib/upload-recovery';
import { uploadRecoveryStorage } from '../lib/upload-recovery-storage';
import { mobileApiClient } from '../lib/circle-api-client';
import { useMobileShellStore } from '../store/mobile-shell-store';

const pollableUploadStates = new Set([
  'waiting_for_upload',
  'uploading',
  'processing',
]);

export function useUploadsList(enabled = true) {
  const persistedUploads = useMobileShellStore((state) => state.uploadRecovery);
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  const query = useQuery({
    queryKey: ['uploads', sessionToken],
    enabled: enabled && Boolean(sessionToken),
    initialData:
      persistedUploads.length > 0
        ? { items: persistedUploads.map(persistedUploadToStatus) }
        : undefined,
    queryFn: () => mobileApiClient.listUploads(),
    refetchInterval: (query) =>
      query.state.data?.items.some((item) =>
        pollableUploadStates.has(item.status),
      )
        ? 2_000
        : false,
  });

  useEffect(() => {
    if (!query.data) {
      return;
    }

    const nextUploads = replacePersistedUploads(
      persistedUploads,
      query.data.items,
    );

    if (
      serializePersistedUploads(persistedUploads) ===
      serializePersistedUploads(nextUploads)
    ) {
      return;
    }

    setUploadRecovery(nextUploads);
    setLastUploadId(nextUploads[0]?.uploadId ?? null);
    void uploadRecoveryStorage.setUploads(sessionToken, nextUploads);
  }, [
    persistedUploads,
    query.data,
    sessionToken,
    setLastUploadId,
    setUploadRecovery,
  ]);

  return query;
}
