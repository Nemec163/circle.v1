import { useMutation, useQueryClient } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { removePersistedUpload } from '../lib/upload-recovery';
import { uploadRecoveryStorage } from '../lib/upload-recovery-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

type DeleteUploadOptions = {
  beforeDelete?: (uploadId: string) => Promise<void> | void;
  onDeleted?: (uploadId: string) => Promise<void> | void;
};

export function useDeleteUpload(options: DeleteUploadOptions = {}) {
  const queryClient = useQueryClient();
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  return useMutation({
    mutationFn: async (uploadId: string) => {
      await options.beforeDelete?.(uploadId);
      return mobileApiClient.deleteUpload(uploadId);
    },
    onSuccess: async (_, uploadId) => {
      const currentUploads = useMobileShellStore.getState().uploadRecovery;
      const nextUploads = removePersistedUpload(currentUploads, uploadId);

      setUploadRecovery(nextUploads);
      setLastUploadId(nextUploads[0]?.uploadId ?? null);
      await uploadRecoveryStorage.removeUpload(sessionToken, uploadId);
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      queryClient.removeQueries({ queryKey: ['upload-status', uploadId] });
      await options.onDeleted?.(uploadId);
    },
  });
}
