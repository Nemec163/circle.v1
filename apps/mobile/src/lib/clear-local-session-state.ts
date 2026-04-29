import { sessionStorage } from './session-storage';
import { uploadRecoveryStorage } from './upload-recovery-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

export async function clearLocalSessionState() {
  const store = useMobileShellStore.getState();
  const previousToken = store.sessionToken;

  await sessionStorage.clearToken().catch(() => undefined);
  await uploadRecoveryStorage.clearLegacyUploads().catch(() => undefined);
  await uploadRecoveryStorage
    .setUploads(previousToken, [])
    .catch(() => undefined);

  store.setCurrentSession(null);
  store.setSessionToken(null);
  store.setFeedSnapshot([]);
  store.setUploadRecovery([]);
  store.setLastUploadId(null);
  store.bumpSessionResetVersion();
}
