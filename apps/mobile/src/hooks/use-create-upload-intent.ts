import { useMutation, useQueryClient } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useCreateUploadIntent() {
  const queryClient = useQueryClient();
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);

  return useMutation({
    mutationFn: () => mobileApiClient.createUploadIntent(),
    onSuccess: async (uploadIntent) => {
      setLastUploadId(uploadIntent.uploadId);
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({
        queryKey: ['upload-status', uploadIntent.uploadId],
      });
    },
  });
}
