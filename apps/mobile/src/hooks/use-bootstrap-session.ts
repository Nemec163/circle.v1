import { useQuery } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { sessionStorage } from '../lib/session-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useBootstrapSession() {
  const hydrated = useMobileShellStore((state) => state.hydrated);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const setCurrentSession = useMobileShellStore(
    (state) => state.setCurrentSession,
  );
  const setSessionToken = useMobileShellStore((state) => state.setSessionToken);

  return useQuery({
    queryKey: ['bootstrap-session', hydrated],
    enabled: hydrated && !sessionToken,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      const response = await mobileApiClient.createAnonymousSession();
      await sessionStorage.setRecord(response);
      setCurrentSession(response.session);
      setSessionToken(response.token);
      return response.session;
    },
  });
}
