import type { QueryClient } from '@tanstack/react-query';
import type { SessionTokenResponse } from '@circle/contracts';

import { sessionStorage } from './session-storage';
import { uploadRecoveryStorage } from './upload-recovery-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

export async function applySessionTransition(
  queryClient: QueryClient,
  response: SessionTokenResponse,
  previousToken: string | null | undefined,
) {
  const store = useMobileShellStore.getState();

  await sessionStorage.setRecord(response);
  store.setSessionToken(response.token);
  store.setCurrentSession(response.session);
  await uploadRecoveryStorage
    .transferUploads(previousToken, response.token)
    .catch(() => undefined);
  store.setUploadRecovery(
    await uploadRecoveryStorage.getUploads(response.token),
  );

  await queryClient.invalidateQueries({ queryKey: ['uploads'] });
  await queryClient.invalidateQueries({ queryKey: ['upload-status'] });
  await queryClient.invalidateQueries({ queryKey: ['notifications'] });
}
