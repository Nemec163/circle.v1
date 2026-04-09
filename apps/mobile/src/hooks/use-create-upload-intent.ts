import { useMutation, useQueryClient } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { uploadRecoveryStorage } from '../lib/upload-recovery-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useCreateUploadIntent() {
  const queryClient = useQueryClient();
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  return useMutation({
    mutationFn: () => mobileApiClient.createUploadIntent(),
    onSuccess: async (uploadIntent) => {
      const persistedUploads = await uploadRecoveryStorage.persistIntent(
        sessionToken,
        uploadIntent,
        new Date().toISOString(),
      );

      setUploadRecovery(persistedUploads);
      setLastUploadId(uploadIntent.uploadId);
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({
        queryKey: ['upload-status', uploadIntent.uploadId],
      });
    },
  });
}
