import { useQuery } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useNotificationsList(enabled = true) {
  const sessionToken = useMobileShellStore((state) => state.sessionToken);

  return useQuery({
    queryKey: ['notifications', sessionToken],
    enabled: enabled && Boolean(sessionToken),
    retry: false,
    staleTime: 15_000,
    queryFn: () => mobileApiClient.listNotifications(),
  });
}
