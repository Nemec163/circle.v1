import type { PropsWithChildren } from 'react';
import { useEffect } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { sessionStorage } from '../lib/session-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

function ShellBootstrap({ children }: PropsWithChildren) {
  const setHydrated = useMobileShellStore((state) => state.setHydrated);
  const setSessionToken = useMobileShellStore((state) => state.setSessionToken);

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      const token = await sessionStorage.getToken();

      if (!mounted) {
        return;
      }

      setSessionToken(token);
      setHydrated(true);
    };

    void hydrate();

    return () => {
      mounted = false;
    };
  }, [setHydrated, setSessionToken]);

  return children;
}

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <ShellBootstrap>{children}</ShellBootstrap>
    </QueryClientProvider>
  );
}
