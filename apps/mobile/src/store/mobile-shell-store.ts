import { create } from 'zustand';
import type { Session } from '@circle/contracts';

import type { RecordingDraft } from '../lib/recording-draft';
import type { PersistedUploadRecord } from '../lib/upload-recovery';

type MobileShellState = {
  currentSession: Session | null;
  hydrated: boolean;
  lastUploadId: string | null;
  recordingDraft: RecordingDraft | null;
  uploadRecovery: PersistedUploadRecord[];
  sessionToken: string | null;
  clearRecordingDraft: () => void;
  setCurrentSession: (session: Session | null) => void;
  setHydrated: (hydrated: boolean) => void;
  setLastUploadId: (uploadId: string | null) => void;
  setRecordingDraft: (draft: RecordingDraft | null) => void;
  setSessionToken: (token: string | null) => void;
  setUploadRecovery: (uploads: PersistedUploadRecord[]) => void;
};

export const useMobileShellStore = create<MobileShellState>((set) => ({
  currentSession: null,
  hydrated: false,
  lastUploadId: null,
  recordingDraft: null,
  uploadRecovery: [],
  sessionToken: null,
  clearRecordingDraft: () => set({ recordingDraft: null }),
  setCurrentSession: (currentSession) => set({ currentSession }),
  setHydrated: (hydrated) => set({ hydrated }),
  setLastUploadId: (lastUploadId) => set({ lastUploadId }),
  setRecordingDraft: (recordingDraft) => set({ recordingDraft }),
  setSessionToken: (sessionToken) => set({ sessionToken }),
  setUploadRecovery: (uploadRecovery) => set({ uploadRecovery }),
}));
