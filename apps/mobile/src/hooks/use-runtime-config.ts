import { useQuery } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { defaultRuntimeConfig } from '../lib/default-runtime-config';

export function useRuntimeConfig(enabled: boolean) {
  return useQuery({
    queryKey: ['runtime-config'],
    enabled,
    retry: false,
    staleTime: 60_000,
    placeholderData: defaultRuntimeConfig,
    queryFn: () => mobileApiClient.getConfig(),
  });
}
