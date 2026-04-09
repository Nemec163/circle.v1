import type { PropsWithChildren } from 'react';
import { useEffect } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { recordingDraftStorage } from '../lib/recording-draft-storage';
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
  const setRecordingDraft = useMobileShellStore(
    (state) => state.setRecordingDraft,
  );
  const setSessionToken = useMobileShellStore((state) => state.setSessionToken);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      let token: string | null = null;
      let uploads: Awaited<
        ReturnType<typeof uploadRecoveryStorage.getUploads>
      > = [];
      let recordingDraft: ReturnType<
        typeof useMobileShellStore.getState
      >['recordingDraft'] = null;

      try {
        token = await sessionStorage.getToken();
        uploads = await uploadRecoveryStorage.getUploads(token);
        recordingDraft = await recordingDraftStorage.getDraft();
      } catch (error) {
        console.warn('[shell-bootstrap]', {
          message:
            error instanceof Error
              ? error.message
              : 'Failed to restore local mobile state.',
        });
      }

      if (!mounted) {
        return;
      }

      setSessionToken(token);
      setUploadRecovery(uploads);
      setLastUploadId(uploads[0]?.uploadId ?? null);
      setRecordingDraft(recordingDraft);
      setHydrated(true);
    };

    void hydrate();

    return () => {
      mounted = false;
    };
  }, [
    setHydrated,
    setLastUploadId,
    setRecordingDraft,
    setSessionToken,
    setUploadRecovery,
  ]);

  return children;
}

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <ShellBootstrap>{children}</ShellBootstrap>
    </QueryClientProvider>
  );
}
