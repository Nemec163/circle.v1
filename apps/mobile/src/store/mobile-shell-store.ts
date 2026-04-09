import { create } from 'zustand';

import type { PersistedUploadRecord } from '../lib/upload-recovery';

type MobileShellState = {
  hydrated: boolean;
  lastUploadId: string | null;
  uploadRecovery: PersistedUploadRecord[];
  sessionToken: string | null;
  setHydrated: (hydrated: boolean) => void;
  setLastUploadId: (uploadId: string | null) => void;
  setSessionToken: (token: string | null) => void;
  setUploadRecovery: (uploads: PersistedUploadRecord[]) => void;
};

export const useMobileShellStore = create<MobileShellState>((set) => ({
  hydrated: false,
  lastUploadId: null,
  uploadRecovery: [],
  sessionToken: null,
  setHydrated: (hydrated) => set({ hydrated }),
  setLastUploadId: (lastUploadId) => set({ lastUploadId }),
  setSessionToken: (sessionToken) => set({ sessionToken }),
  setUploadRecovery: (uploadRecovery) => set({ uploadRecovery }),
}));
