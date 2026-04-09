import { useQuery } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { sessionStorage } from '../lib/session-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useBootstrapSession() {
  const hydrated = useMobileShellStore((state) => state.hydrated);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const setSessionToken = useMobileShellStore((state) => state.setSessionToken);

  return useQuery({
    queryKey: ['bootstrap-session', hydrated, sessionToken],
    enabled: hydrated && !sessionToken,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      const response = await mobileApiClient.createAnonymousSession();
      await sessionStorage.setToken(response.token);
      setSessionToken(response.token);
      return response.session;
    },
  });
}
