import { useQuery } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';

export function useUploadsList(enabled = true) {
  return useQuery({
    queryKey: ['uploads'],
    enabled,
    retry: false,
    queryFn: () => mobileApiClient.listUploads(),
    refetchInterval: 2_000,
  });
}
