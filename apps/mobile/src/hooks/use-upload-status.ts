import { useQuery } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';

const pollableStates = new Set(['waiting_for_upload', 'processing']);

export function useUploadStatus(uploadId: string | null | undefined) {
  return useQuery({
    queryKey: ['upload-status', uploadId],
    enabled: Boolean(uploadId),
    retry: false,
    queryFn: () => mobileApiClient.getUploadStatus(uploadId!),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && pollableStates.has(status) ? 1_500 : false;
    },
  });
}
