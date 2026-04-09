import type { PropsWithChildren } from 'react';
import { useEffect } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { sessionStorage } from '../lib/session-storage';
import { uploadRecoveryStorage } from '../lib/upload-recovery-storage';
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
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);
  const setSessionToken = useMobileShellStore((state) => state.setSessionToken);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      const token = await sessionStorage.getToken();
      const uploads = await uploadRecoveryStorage.getUploads(token);

      if (!mounted) {
        return;
      }

      setSessionToken(token);
      setUploadRecovery(uploads);
      setLastUploadId(uploads[0]?.uploadId ?? null);
      setHydrated(true);
    };

    void hydrate();

    return () => {
      mounted = false;
    };
  }, [setHydrated, setLastUploadId, setSessionToken, setUploadRecovery]);

  return children;
}

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <ShellBootstrap>{children}</ShellBootstrap>
    </QueryClientProvider>
  );
}
